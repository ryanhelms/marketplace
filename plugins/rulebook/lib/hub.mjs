// Centralized rulebook hub repository engine (v3):
// - 1-to-many ordered hub subscriptions (project & global scopes)
// - Hub-to-hub inheritance (`extends`) with transitive remote auto-resolution & diamond deduplication
// - Cross-hub pack composition (`<parent-hub>:<pack>`) with cycle detection
// - Strict policy locks (`locked: true` + hub `requiredPacks`)
// - SHA-256 lockfile v2 (`resolvedOrder`, per-hub commits, file provenance)
// - Effective-rule provenance & per-hub budget inspection (`explainRules`)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  parseFrontmatter,
  serializeFrontmatter,
  validateRuleFrontmatter,
} from './frontmatter.mjs';
import { analyzeClaudePaths } from './globs.mjs';
import { applySync, planProjections, removeEmptyParentDirs } from './compiler.mjs';
import { planGlobalProjections, syncGlobal } from './global.mjs';
import { detectActiveHarnesses } from './spi-port.mjs';
import { readLastNotice } from './adopt.mjs';
import {
  CONFIG_VERSION,
  HUB_LOCK_VERSION,
  HUB_SUBDIR_NAME,
  PLUGIN_VERSION,
  RULES_DIR_NAME,
  configPath,
  extractHubNameFromRelPath,
  globalCacheDir,
  globalConfigPath,
  globalHubLockPath,
  globalRulesDir,
  hubLockPath,
  isHubRuleRelPath,
  loadCanonicalRules,
  loadCanonicalRulesFromDir,
  loadConfig,
  loadGlobalConfig,
  loadProjectLocalConfig,
  normalizeHubSubscription,
  normalizeRuleRelPath,
  readHubLockAt,
  resolveGlobalHome,
  resolveInside,
  rulesDir,
  saveGlobalConfig,
  saveProjectConfig,
  saveProjectLocalConfig,
  toPosix,
} from './config.mjs';

export const HUB_MANIFEST_FILE = 'rulebook-hub.json';
export const HUB_MANIFEST_VERSION = 2;

const PLUGIN_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

function sha256(content) {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function isAbsoluteOrHomePath(p) {
  if (typeof p !== 'string' || !p.trim()) return false;
  return path.isAbsolute(p) || p.startsWith('~/') || /^[A-Za-z]:[\\/]/.test(p);
}

function sanitizeHubName(name) {
  const cleaned = String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned) throw new Error('Hub name must contain at least one alphanumeric character');
  return cleaned;
}

function isGitRepo(dir) {
  return fs.existsSync(path.join(dir, '.git'));
}

function git(dir, args, env = process.env) {
  return execFileSync('git', args, {
    cwd: dir,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function tryGit(dir, args, env = process.env) {
  try {
    return git(dir, args, env);
  } catch {
    return null;
  }
}

function gitAutoCommit(hubDir, relFiles, message, env = process.env) {
  if (!isGitRepo(hubDir)) {
    return { committed: false, reason: 'hub is not a git repository' };
  }
  const existingOrTracked = relFiles.filter((rel) => {
    const abs = resolveInside(hubDir, rel);
    return fs.existsSync(abs) || tryGit(hubDir, ['ls-files', '--error-unmatch', rel], env) !== null;
  });
  if (existingOrTracked.length === 0) {
    return { committed: false, reason: 'no files to stage' };
  }
  try {
    git(hubDir, ['add', '--', ...existingOrTracked], env);
  } catch (err) {
    return { committed: false, warning: `git add failed: ${err.stderr?.toString().trim() || err.message}` };
  }

  try {
    execFileSync('git', ['diff', '--cached', '--quiet'], { cwd: hubDir, env, stdio: 'ignore' });
    return { committed: false, reason: 'no changes to commit' };
  } catch {
    // Staged changes exist — proceed to commit
  }

  try {
    git(hubDir, ['commit', '-m', message], env);
    const sha = tryGit(hubDir, ['rev-parse', '--short', 'HEAD'], env);
    return { committed: true, commit: sha, message };
  } catch (err) {
    return {
      committed: false,
      warning: `git commit failed (configure git user.name/user.email if needed): ${err.stderr?.toString().trim() || err.message}`,
    };
  }
}

export function normalizeHubExtendEntry(raw) {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const colon = trimmed.indexOf(':');
    if (colon > 0) {
      const name = sanitizeHubName(trimmed.slice(0, colon));
      const packs = trimmed
        .slice(colon + 1)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return { name, packs, include: [], exclude: [], hasExplicitSelection: true };
    }
    return { name: sanitizeHubName(trimmed), include: [], exclude: [], hasExplicitSelection: false };
  }
  if (!raw || typeof raw !== 'object') return null;
  const name = raw.name ? sanitizeHubName(raw.name) : null;
  if (!name) return null;
  const hasExplicitPacks = Array.isArray(raw.packs);
  const hasExplicitInclude = Array.isArray(raw.include) && raw.include.length > 0;
  const entry = {
    name,
    ...(raw.remote ? { remote: String(raw.remote) } : {}),
    ...(raw.path ? { path: String(raw.path) } : {}),
    ...(raw.ref ? { ref: String(raw.ref) } : {}),
    ...(hasExplicitPacks ? { packs: [...new Set(raw.packs.map(String))] } : {}),
    include: Array.isArray(raw.include)
      ? [...new Set(raw.include.map((p) => toPosix(String(p)).replace(/^rules\//, '')))]
      : [],
    exclude: Array.isArray(raw.exclude)
      ? [...new Set(raw.exclude.map((p) => toPosix(String(p)).replace(/^rules\//, '')))]
      : [],
    hasExplicitSelection: hasExplicitPacks || hasExplicitInclude,
  };
  return entry;
}

function serializeExtendEntry(entry) {
  const out = { name: entry.name };
  if (entry.remote) out.remote = entry.remote;
  if (entry.path) out.path = entry.path;
  if (entry.ref) out.ref = entry.ref;
  if (Array.isArray(entry.packs)) out.packs = entry.packs;
  if (Array.isArray(entry.include) && entry.include.length > 0) out.include = entry.include;
  if (Array.isArray(entry.exclude) && entry.exclude.length > 0) out.exclude = entry.exclude;
  return out;
}

export function loadHubManifest(hubDir) {
  const file = path.join(path.resolve(hubDir), HUB_MANIFEST_FILE);
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const rawExtends = Array.isArray(parsed.extends) ? parsed.extends : [];
    return {
      ...parsed,
      version: parsed.version ?? 1,
      defaultPacks: Array.isArray(parsed.defaultPacks) ? parsed.defaultPacks.map(String) : ['base'],
      requiredPacks: Array.isArray(parsed.requiredPacks) ? [...new Set(parsed.requiredPacks.map(String))] : [],
      extends: rawExtends.map(normalizeHubExtendEntry).filter(Boolean),
    };
  } catch {
    return null;
  }
}

function writeHubManifest(hubDir, manifest) {
  const clean = {
    version: HUB_MANIFEST_VERSION,
    name: manifest.name,
    description: manifest.description || '',
    initialized: true,
    initializedAt: manifest.initializedAt || new Date().toISOString(),
    pluginVersion: PLUGIN_VERSION,
    defaultPacks: Array.isArray(manifest.defaultPacks) ? manifest.defaultPacks : ['base'],
    requiredPacks: Array.isArray(manifest.requiredPacks) ? [...new Set(manifest.requiredPacks)] : [],
    extends: (manifest.extends || []).map(serializeExtendEntry),
  };
  fs.writeFileSync(path.join(path.resolve(hubDir), HUB_MANIFEST_FILE), `${JSON.stringify(clean, null, 2)}\n`, 'utf8');
  return clean;
}

function loadRawPacks(hubDir) {
  const packsDir = path.join(path.resolve(hubDir), 'packs');
  const packs = new Map();
  if (!fs.existsSync(packsDir)) return packs;
  const entries = fs.readdirSync(packsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
    const abs = path.join(packsDir, entry.name);
    const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const name = parsed.name || entry.name.replace(/\.json$/i, '');
    packs.set(name, {
      name,
      file: `packs/${entry.name}`,
      description: String(parsed.description || ''),
      extends: Array.isArray(parsed.extends) ? parsed.extends.map(String) : [],
      rules: Array.isArray(parsed.rules) ? parsed.rules.map((r) => toPosix(String(r)).replace(/^rules\//, '')) : [],
    });
  }
  return packs;
}

// Intra-hub pack resolver (supports single-hub catalog inspection when no cross-hub refs exist).
export function resolvePackRules(packsMap, packName, stack = []) {
  if (stack.includes(packName)) {
    throw new Error(`Circular pack inheritance detected: ${[...stack, packName].join(' -> ')}`);
  }
  const pack = packsMap.get(packName);
  if (!pack) {
    throw new Error(`Unknown hub pack "${packName}"`);
  }
  const resolved = [];
  const seen = new Set();
  for (const parent of pack.extends) {
    if (parent.includes(':')) {
      // Cross-hub pack reference; handled by resolvePackRulesAcrossGraph during full graph resolution
      continue;
    }
    for (const r of resolvePackRules(packsMap, parent, [...stack, packName])) {
      if (!seen.has(r)) {
        seen.add(r);
        resolved.push(r);
      }
    }
  }
  for (const r of pack.rules) {
    const clean = toPosix(r).replace(/^rules\//, '');
    if (!seen.has(clean)) {
      seen.add(clean);
      resolved.push(clean);
    }
  }
  return resolved;
}

// Cross-hub pack resolver: resolves local packs ("base") and cross-hub packs ("org-base:security")
// returning ordered `{ hubName, relPath }` entries with full cycle detection.
export function resolvePackRulesAcrossGraph(nodesMap, hubName, packName, stack = []) {
  const key = `${hubName}:${packName}`;
  if (stack.includes(key)) {
    throw new Error(`Circular pack inheritance detected: ${[...stack, key].join(' -> ')}`);
  }
  const node = nodesMap.get(hubName);
  if (!node) {
    throw new Error(`Unknown hub "${hubName}" referenced by pack "${packName}"`);
  }
  const pack = node.packsMap.get(packName);
  if (!pack) {
    throw new Error(`Unknown hub pack "${packName}" in hub "${hubName}"`);
  }

  const resolved = [];
  const seen = new Set();
  const pushRule = (originHub, relPath) => {
    const k = `${originHub}::${relPath}`;
    if (!seen.has(k)) {
      seen.add(k);
      resolved.push({ hubName: originHub, relPath });
    }
  };

  for (const parentRef of pack.extends) {
    const colon = parentRef.indexOf(':');
    if (colon > 0) {
      const targetHub = sanitizeHubName(parentRef.slice(0, colon));
      const targetPack = parentRef.slice(colon + 1).trim();
      if (!nodesMap.has(targetHub)) {
        throw new Error(
          `Pack "${packName}" in hub "${hubName}" extends "${parentRef}", but hub "${targetHub}" is not declared in "${hubName}"'s extends (or subscribed hubs)`,
        );
      }
      for (const item of resolvePackRulesAcrossGraph(nodesMap, targetHub, targetPack, [...stack, key])) {
        pushRule(item.hubName, item.relPath);
      }
    } else {
      for (const item of resolvePackRulesAcrossGraph(nodesMap, hubName, parentRef, [...stack, key])) {
        pushRule(item.hubName, item.relPath);
      }
    }
  }

  for (const r of pack.rules) {
    pushRule(hubName, toPosix(r).replace(/^rules\//, ''));
  }

  return resolved;
}

function renderHubReadme(manifest, packsMap, rules) {
  const extendsList = manifest.extends || [];
  const requiredPacks = manifest.requiredPacks || [];

  const packLines = [...packsMap.values()].map((p) => {
    let count = p.rules.length;
    try {
      count = resolvePackRules(packsMap, p.name).length;
    } catch {
      // Keep direct count on cycle
    }
    const ext = p.extends.length > 0 ? ` (extends: ${p.extends.join(', ')})` : '';
    const req = requiredPacks.includes(p.name) ? ' **[required]**' : '';
    return `- **\`${p.name}\`**${req} — ${p.description || 'Rule pack'}${ext} (${count} local rules)`;
  });

  const parentLines = extendsList.map((e) => {
    const packsText = Array.isArray(e.packs) ? ` packs: [${e.packs.join(', ')}]` : ' (default packs)';
    const refText = e.ref ? `@${e.ref}` : '';
    const remoteText = e.remote ? ` — \`${e.remote}\`` : '';
    return `- **\`${e.name}${refText}\`**${packsText}${remoteText}`;
  });

  const ruleRows = rules.map((r) => {
    const mode = r.frontmatter.mode || 'unknown';
    const flags = [
      r.frontmatter.locked ? 'locked' : null,
      r.frontmatter.overrides ? `overrides \`${r.frontmatter.overrides}\`` : null,
    ]
      .filter(Boolean)
      .join(', ') || '—';
    const desc = String(r.frontmatter.description || '').replace(/\|/g, '\\|');
    const paths = Array.isArray(r.frontmatter.paths) && r.frontmatter.paths.length > 0
      ? r.frontmatter.paths.map((p) => `\`${p}\``).join(', ')
      : '—';
    return `| \`rules/${r.relPath}\` | \`${mode}\` | ${paths} | ${flags} | ${desc} |`;
  });

  const lines = [
    `# ${manifest.name} (Rulebook Hub)`,
    '',
    manifest.description || 'Centralized canonical rulebook repository for Claude Code, OpenAI Codex, and Google Antigravity.',
    '',
  ];

  if (parentLines.length > 0) {
    lines.push('## Inherits From (Parent Hubs)', '', ...parentLines, '');
  }

  if (requiredPacks.length > 0) {
    lines.push('## Required Packs', '', `Always applied whenever this hub is used: ${requiredPacks.map((p) => `\`${p}\``).join(', ')}`, '');
  }

  lines.push(
    '## Packs',
    '',
    ...(packLines.length > 0 ? packLines : ['_No packs defined yet._']),
    '',
    '## Rules Catalog',
    '',
    ...(ruleRows.length > 0
      ? [
          '| Rule | Mode | Paths | Policy | Description |',
          '| :--- | :--- | :--- | :--- | :--- |',
          ...ruleRows,
        ]
      : ['_No rules stored yet._']),
    '',
    '## Subscribe from a Project',
    '',
    '```bash',
    `rulebook hub subscribe --hub ${manifest.name} --packs base`,
    '```',
    '',
  );

  return lines.join('\n');
}

// Initialize a centralized rulebook hub repository in a user-selected directory (rulebook-hub.json v2).
export function initHub(
  hubDir,
  {
    name,
    description = 'Centralized canonical rulebook repository for Claude Code, OpenAI Codex, and Google Antigravity.',
    remote,
    defaultBranch = 'main',
    extendsHubs = [],
    requiredPacks = [],
    gitInit = true,
    commit = true,
    register = true,
    setDefault = false,
    env = process.env,
  } = {},
) {
  const absHub = path.resolve(hubDir);
  const hubName = sanitizeHubName(name || path.basename(absHub));
  fs.mkdirSync(absHub, { recursive: true });

  let didGitInit = false;
  if (gitInit && !isGitRepo(absHub)) {
    try {
      git(absHub, ['init', '-b', defaultBranch], env);
    } catch {
      git(absHub, ['init'], env);
    }
    didGitInit = true;
  }

  const existingManifest = loadHubManifest(absHub);
  const now = new Date().toISOString();
  const normalizedExtends = (extendsHubs || []).map(normalizeHubExtendEntry).filter(Boolean);
  const mergedExtends = existingManifest?.extends?.length && normalizedExtends.length === 0
    ? existingManifest.extends
    : normalizedExtends;
  const mergedRequiredPacks = [...new Set([...(existingManifest?.requiredPacks || []), ...(requiredPacks || []).map(String)])];

  const manifest = writeHubManifest(absHub, {
    name: hubName,
    description: existingManifest?.description || description,
    initializedAt: existingManifest?.initializedAt || now,
    defaultPacks: existingManifest?.defaultPacks || ['base'],
    requiredPacks: mergedRequiredPacks,
    extends: mergedExtends,
  });

  const rulesRoot = path.join(absHub, 'rules');
  const packsRoot = path.join(absHub, 'packs');
  fs.mkdirSync(path.join(rulesRoot, 'global'), { recursive: true });
  fs.mkdirSync(path.join(rulesRoot, 'stacks'), { recursive: true });
  fs.mkdirSync(path.join(rulesRoot, 'workflows'), { recursive: true });
  fs.mkdirSync(packsRoot, { recursive: true });

  const touched = [HUB_MANIFEST_FILE, 'README.md'];

  const existingRules = loadCanonicalRulesFromDir(rulesRoot, 'rules');
  const starterRel = 'global/core.md';
  const starterAbs = path.join(rulesRoot, starterRel);
  let createdStarter = false;
  if (existingRules.length === 0 && !fs.existsSync(starterAbs)) {
    const starter = [
      '---',
      'description: "Shared baseline engineering invariants across repositories"',
      'mode: always',
      'priority: 20',
      '---',
      '',
      '# Shared Baseline Rules',
      '',
      'Add organization- or personal-wide invariants here. Subscribe projects via `packs: ["base"]`.',
      '',
    ].join('\n');
    fs.writeFileSync(starterAbs, starter, 'utf8');
    touched.push(`rules/${starterRel}`);
    createdStarter = true;
  }

  const basePackAbs = path.join(packsRoot, 'base.json');
  if (!fs.existsSync(basePackAbs)) {
    const basePack = {
      name: 'base',
      description: 'Baseline shared rules for any repository',
      extends: [],
      rules: createdStarter ? [starterRel] : [],
    };
    fs.writeFileSync(basePackAbs, `${JSON.stringify(basePack, null, 2)}\n`, 'utf8');
    touched.push('packs/base.json');
  }

  const rules = loadCanonicalRulesFromDir(rulesRoot, 'rules');
  const packsMap = loadRawPacks(absHub);
  fs.writeFileSync(path.join(absHub, 'README.md'), renderHubReadme(manifest, packsMap, rules), 'utf8');

  const commitResult = commit
    ? gitAutoCommit(absHub, touched, `feat(hub): initialize rulebook hub ${hubName}`, env)
    : { committed: false, reason: 'commit disabled' };

  const detectedRemote = remote || tryGit(absHub, ['remote', 'get-url', 'origin'], env) || undefined;
  const detectedBranch = tryGit(absHub, ['symbolic-ref', '--short', 'HEAD'], env) || defaultBranch;

  let registration = null;
  if (register) {
    registration = registerHub({
      name: hubName,
      hubPath: absHub,
      remote: detectedRemote,
      defaultBranch: detectedBranch,
      setDefault,
      env,
    });
  }

  return {
    ok: true,
    hubName,
    hubDir: absHub,
    manifest,
    didGitInit,
    createdStarter,
    commit: commitResult,
    registered: Boolean(registration?.ok),
    isDefaultHub: registration?.defaultHub === hubName,
  };
}

// Configure a hub's parent `extends` entries and/or `requiredPacks` in rulebook-hub.json.
export function configureHubInheritance(
  hubDir,
  {
    action = 'add', // 'add' | 'remove' | 'set-required-packs'
    parentName = null,
    remote = null,
    parentPath = null,
    ref = null,
    packs = undefined,
    include = undefined,
    exclude = undefined,
    requiredPacks = undefined,
    commit = true,
    commitMessage = null,
    env = process.env,
  } = {},
) {
  const absHub = path.resolve(hubDir);
  const manifest = loadHubManifest(absHub);
  if (!manifest) {
    return { ok: false, error: `${absHub} is not an initialized rulebook hub (${HUB_MANIFEST_FILE} missing)` };
  }

  let nextExtends = [...(manifest.extends || [])];
  let nextRequiredPacks = [...(manifest.requiredPacks || [])];
  let defaultCommitMsg = `chore(hub): update inheritance in ${manifest.name}`;

  if (action === 'add' || action === 'upsert') {
    if (!parentName) {
      return { ok: false, error: 'parentName is required when adding/updating a hub extends entry' };
    }
    const cleanParent = sanitizeHubName(parentName);
    if (cleanParent === manifest.name) {
      return { ok: false, error: `Hub "${manifest.name}" cannot extend itself` };
    }
    const entry = normalizeHubExtendEntry({
      name: cleanParent,
      ...(remote ? { remote } : {}),
      ...(parentPath ? { path: parentPath } : {}),
      ...(ref ? { ref } : {}),
      ...(Array.isArray(packs) ? { packs } : {}),
      ...(Array.isArray(include) ? { include } : {}),
      ...(Array.isArray(exclude) ? { exclude } : {}),
    });
    const idx = nextExtends.findIndex((e) => e.name === cleanParent);
    if (idx >= 0) nextExtends[idx] = entry;
    else nextExtends.push(entry);
    defaultCommitMsg = `feat(hub): extend parent hub ${cleanParent}`;
  } else if (action === 'remove') {
    if (!parentName) {
      return { ok: false, error: 'parentName is required when removing a hub extends entry' };
    }
    const cleanParent = sanitizeHubName(parentName);
    const before = nextExtends.length;
    nextExtends = nextExtends.filter((e) => e.name !== cleanParent);
    if (nextExtends.length === before) {
      return { ok: false, error: `Hub "${manifest.name}" does not extend "${cleanParent}"` };
    }
    defaultCommitMsg = `chore(hub): remove parent hub ${cleanParent}`;
  } else if (action !== 'set-required-packs') {
    return { ok: false, error: `Unknown inheritance action "${action}" (expected "add", "remove", or "set-required-packs")` };
  }

  if (Array.isArray(requiredPacks)) {
    nextRequiredPacks = [...new Set(requiredPacks.map(String))];
    if (action === 'set-required-packs') {
      defaultCommitMsg = `feat(hub): set requiredPacks [${nextRequiredPacks.join(', ')}]`;
    }
  }

  const saved = writeHubManifest(absHub, {
    ...manifest,
    extends: nextExtends,
    requiredPacks: nextRequiredPacks,
  });

  const rules = loadCanonicalRulesFromDir(path.join(absHub, 'rules'), 'rules');
  const packsMap = loadRawPacks(absHub);
  fs.writeFileSync(path.join(absHub, 'README.md'), renderHubReadme(saved, packsMap, rules), 'utf8');

  const commitResult = commit
    ? gitAutoCommit(absHub, [HUB_MANIFEST_FILE, 'README.md'], commitMessage || defaultCommitMsg, env)
    : { committed: false, reason: 'commit disabled' };

  return {
    ok: true,
    hubName: saved.name,
    hubDir: absHub,
    manifest: saved,
    commit: commitResult,
  };
}

export function registerHub({
  name,
  hubPath,
  remote,
  defaultBranch = 'main',
  setDefault = false,
  env = process.env,
}) {
  if (!hubPath && !remote) {
    throw new Error('registerHub requires at least one of "hubPath" or "remote"');
  }
  const absPath = hubPath ? path.resolve(hubPath) : undefined;
  const manifest = absPath ? loadHubManifest(absPath) : null;
  const hubName = sanitizeHubName(name || manifest?.name || (absPath ? path.basename(absPath) : 'hub'));

  const loaded = loadGlobalConfig(env);
  const cfg = loaded.config;
  const now = new Date().toISOString();

  cfg.version = CONFIG_VERSION;
  cfg.initialized = true;
  cfg.initializedAt = cfg.initializedAt || now;
  cfg.pluginVersion = PLUGIN_VERSION;
  cfg.hubs[hubName] = {
    ...(cfg.hubs[hubName] || {}),
    ...(absPath ? { path: absPath } : {}),
    ...(remote ? { remote: String(remote) } : {}),
    defaultBranch: String(defaultBranch || 'main'),
    registeredAt: cfg.hubs[hubName]?.registeredAt || now,
  };
  if (setDefault || !cfg.defaultHub) {
    cfg.defaultHub = hubName;
  }

  const savedPath = saveGlobalConfig(cfg, env);
  return {
    ok: true,
    name: hubName,
    entry: cfg.hubs[hubName],
    defaultHub: cfg.defaultHub,
    configPath: savedPath,
  };
}

export function unregisterHub(name, { env = process.env } = {}) {
  const hubName = sanitizeHubName(name);
  const loaded = loadGlobalConfig(env);
  const cfg = loaded.config;
  if (!cfg.hubs[hubName]) {
    return { ok: false, error: `Hub "${hubName}" is not registered` };
  }
  delete cfg.hubs[hubName];
  if (cfg.defaultHub === hubName) {
    cfg.defaultHub = Object.keys(cfg.hubs).sort()[0] ?? null;
  }
  saveGlobalConfig(cfg, env);
  return { ok: true, removed: hubName, defaultHub: cfg.defaultHub };
}

export function listHubs(env = process.env) {
  const loaded = loadGlobalConfig(env);
  const hubs = Object.entries(loaded.config.hubs)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, info]) => {
      const existsLocally = Boolean(info.path && fs.existsSync(info.path));
      const manifest = existsLocally ? loadHubManifest(info.path) : null;
      return {
        name,
        isDefault: loaded.config.defaultHub === name,
        path: info.path ?? null,
        remote: info.remote ?? null,
        defaultBranch: info.defaultBranch ?? 'main',
        existsLocally,
        initialized: Boolean(manifest?.initialized),
        extends: manifest?.extends?.map((e) => e.name) ?? [],
        requiredPacks: manifest?.requiredPacks ?? [],
        commit: existsLocally ? tryGit(info.path, ['rev-parse', '--short', 'HEAD'], env) : null,
      };
    });
  return {
    ok: true,
    configPath: globalConfigPath(env),
    defaultHub: loaded.config.defaultHub,
    hubs,
  };
}

function ensureRemoteHubCache(hubName, remote, ref, { fetch = false, env = process.env } = {}) {
  const cacheDir = resolveInside(globalCacheDir(env), sanitizeHubName(hubName));
  fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
  if (!fs.existsSync(path.join(cacheDir, '.git'))) {
    const cloneArgs = ['clone', '--depth', '1'];
    if (ref) cloneArgs.push('--branch', ref);
    cloneArgs.push(remote, cacheDir);
    try {
      execFileSync('git', cloneArgs, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      // Fallback when ref is a commit SHA rather than a branch/tag
      execFileSync('git', ['clone', remote, cacheDir], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      if (ref) git(cacheDir, ['checkout', ref], env);
    }
  } else if (fetch || ref) {
    if (fetch) {
      git(cacheDir, ['fetch', '--all', '--tags', '--prune'], env);
    }
    if (ref) {
      const target = tryGit(cacheDir, ['rev-parse', '--verify', `origin/${ref}`], env)
        ? `origin/${ref}`
        : tryGit(cacheDir, ['rev-parse', '--verify', ref], env)
          ? ref
          : null;
      if (target) {
        git(cacheDir, ['checkout', '--detach', target], env);
      } else {
        git(cacheDir, ['fetch', '--all', '--tags', '--prune'], env);
        const retryTarget = tryGit(cacheDir, ['rev-parse', '--verify', `origin/${ref}`], env) ? `origin/${ref}` : ref;
        git(cacheDir, ['checkout', '--detach', retryTarget], env);
      }
    } else if (fetch) {
      tryGit(cacheDir, ['pull', '--ff-only'], env);
    }
  }
  return cacheDir;
}

// Resolve one hub directory from explicit path, .rules/local.json, global registry, relative path, or git remote cache.
export function resolveHub({
  repoRoot = null,
  relativeBaseDir = null,
  hubName = null,
  hubPath = null,
  hubRemote = null,
  ref = null,
  fetch = false,
  env = process.env,
} = {}) {
  const globalCfg = loadGlobalConfig(env).config;
  const projectCfg = repoRoot ? loadConfig(repoRoot).config : null;
  const projectLocal = repoRoot ? loadProjectLocalConfig(repoRoot).data : { hubLocalPaths: {} };

  const projectSub = hubName
    ? (projectCfg?.hubs || []).find((h) => h.name === hubName)
    : (projectCfg?.hubs || []).find((h) => h.enabled !== false) || null;

  const chosenName = hubName || projectSub?.name || globalCfg.defaultHub || null;
  const registryEntry = chosenName ? globalCfg.hubs[chosenName] : null;
  const effectiveRef = ref || projectSub?.ref || registryEntry?.defaultBranch || null;

  // 1. Explicit path
  if (hubPath) {
    const abs = isAbsoluteOrHomePath(hubPath)
      ? path.resolve(hubPath)
      : path.resolve(relativeBaseDir || repoRoot || process.cwd(), hubPath);
    if (!fs.existsSync(abs)) return { ok: false, error: `Hub directory "${abs}" does not exist` };
    const manifest = loadHubManifest(abs);
    const name = chosenName || manifest?.name || sanitizeHubName(path.basename(abs));
    return {
      ok: true,
      name,
      dir: abs,
      sourceType: 'local',
      remote: tryGit(abs, ['remote', 'get-url', 'origin'], env) || registryEntry?.remote || null,
      commit: tryGit(abs, ['rev-parse', 'HEAD'], env),
      manifest,
    };
  }

  // 2. Machine-local project override (.rules/local.json hubLocalPaths[chosenName])
  const localOverridePath = chosenName ? projectLocal.hubLocalPaths?.[chosenName] : null;
  if (localOverridePath && fs.existsSync(localOverridePath)) {
    const abs = path.resolve(localOverridePath);
    const manifest = loadHubManifest(abs);
    return {
      ok: true,
      name: chosenName || manifest?.name || sanitizeHubName(path.basename(abs)),
      dir: abs,
      sourceType: 'local',
      remote: projectSub?.remote || registryEntry?.remote || null,
      commit: tryGit(abs, ['rev-parse', 'HEAD'], env),
      manifest,
    };
  }

  // 3. Global hub registry local path
  if (registryEntry?.path && fs.existsSync(registryEntry.path)) {
    const abs = path.resolve(registryEntry.path);
    const manifest = loadHubManifest(abs);
    return {
      ok: true,
      name: chosenName,
      dir: abs,
      sourceType: 'local',
      remote: registryEntry.remote || tryGit(abs, ['remote', 'get-url', 'origin'], env) || null,
      commit: tryGit(abs, ['rev-parse', 'HEAD'], env),
      manifest,
    };
  }

  // 4. Relative path inside project .rules/config.json subscription
  if (repoRoot && projectSub?.path && !isAbsoluteOrHomePath(projectSub.path)) {
    const abs = path.resolve(repoRoot, projectSub.path);
    if (fs.existsSync(abs)) {
      const manifest = loadHubManifest(abs);
      return {
        ok: true,
        name: chosenName || manifest?.name || sanitizeHubName(path.basename(abs)),
        dir: abs,
        sourceType: 'local',
        remote: projectSub.remote || tryGit(abs, ['remote', 'get-url', 'origin'], env) || null,
        commit: tryGit(abs, ['rev-parse', 'HEAD'], env),
        manifest,
      };
    }
  }

  // 5. Remote git clone/fetch cache
  const effectiveRemote = hubRemote || projectSub?.remote || registryEntry?.remote || null;
  if (effectiveRemote) {
    const name = chosenName || sanitizeHubName(path.basename(effectiveRemote, '.git'));
    const cacheDir = ensureRemoteHubCache(name, effectiveRemote, effectiveRef, { fetch, env });
    const manifest = loadHubManifest(cacheDir);
    return {
      ok: true,
      name,
      dir: cacheDir,
      sourceType: 'cache',
      remote: effectiveRemote,
      commit: tryGit(cacheDir, ['rev-parse', 'HEAD'], env),
      manifest,
    };
  }

  return {
    ok: false,
    error: chosenName
      ? `Hub "${chosenName}" could not be resolved (not registered locally and no remote URL configured). Register it via hub_register or declare its remote URL.`
      : 'No centralized rulebook hub configured or registered. Run hub_init or hub_register first.',
  };
}

// Resolve a full ordered list of subscriptions plus all transitive `rulebook-hub.json` `extends` hubs.
// Performs cycle detection, diamond deduplication, ref-conflict checks, cross-hub pack expansion,
// `requiredPacks` inclusion, and strict `locked: true` exclusion guards.
export function resolveHubGraph({
  subscriptions = [],
  repoRoot = null,
  fetch = false,
  env = process.env,
} = {}) {
  const enabledSubs = (subscriptions || []).filter((s) => s && s.enabled !== false);
  const nodes = new Map(); // hubName -> node metadata
  const errors = [];
  const warnings = [];

  // Record explicit direct refs so a consumer's direct subscription can pin a transitive diamond ref
  const directPins = new Map();
  for (const sub of enabledSubs) {
    if (sub.name && sub.ref) {
      directPins.set(sanitizeHubName(sub.name), String(sub.ref));
    }
  }

  // Edge requests accumulated during traversal so diamond dependencies union packs/includes cleanly
  // Each request: { hubName, viaHub, packs, include, exclude, isDirect }
  const edgeRequests = [];
  const postOrder = [];
  const finished = new Set();

  function visit(spec, stack = [], viaHub = null, relativeBaseDir = repoRoot) {
    const rawName = spec.name ? sanitizeHubName(spec.name) : null;
    const pinnedRef = rawName && directPins.has(rawName) ? directPins.get(rawName) : spec.ref || null;

    const resolved = resolveHub({
      repoRoot,
      relativeBaseDir,
      hubName: rawName,
      hubPath: spec._absPath || (spec.path && !isAbsoluteOrHomePath(spec.path) ? spec.path : null),
      hubRemote: spec.remote || null,
      ref: pinnedRef,
      fetch,
      env,
    });
    if (!resolved.ok) {
      errors.push(viaHub ? `Parent hub "${rawName || spec.remote}" extended by "${viaHub}": ${resolved.error}` : resolved.error);
      return null;
    }

    const name = resolved.name;
    if (stack.includes(name)) {
      errors.push(`Circular hub inheritance detected: ${[...stack, name].join(' -> ')}`);
      return null;
    }

    if (!resolved.manifest) {
      errors.push(`Hub "${name}" at "${resolved.dir}" is not initialized (${HUB_MANIFEST_FILE} missing)`);
      return null;
    }

    // Diamond ref-conflict check (when no direct pin overrides)
    if (nodes.has(name)) {
      const existing = nodes.get(name);
      if (viaHub) existing.via.add(viaHub);
      if (!viaHub) existing.direct = true;

      if (!directPins.has(name) && spec.ref && existing.requestedRef && spec.ref !== existing.requestedRef) {
        errors.push(
          `Hub "${name}" has conflicting transitive ref pins: "${existing.requestedRef}" (via ${existing.requestedRefBy}) vs "${spec.ref}" (via ${viaHub || 'direct subscription'}). Pin "${name}" explicitly with a ref in config.json "hubs[]".`,
        );
      } else if (spec.ref && !existing.requestedRef) {
        existing.requestedRef = spec.ref;
        existing.requestedRefBy = viaHub || 'direct subscription';
      }
    } else {
      const rulesRoot = path.join(resolved.dir, 'rules');
      const allRules = loadCanonicalRulesFromDir(rulesRoot, 'rules');
      const rulesByRel = new Map(allRules.map((r) => [r.relPath, r]));
      const packsMap = loadRawPacks(resolved.dir);

      nodes.set(name, {
        name,
        dir: resolved.dir,
        remote: resolved.remote || spec.remote || null,
        ref: pinnedRef,
        requestedRef: spec.ref || null,
        requestedRefBy: viaHub || 'direct subscription',
        commit: resolved.commit ?? null,
        sourceType: resolved.sourceType,
        manifest: resolved.manifest,
        direct: !viaHub,
        via: new Set(viaHub ? [viaHub] : []),
        parents: resolved.manifest.extends.map((e) => e.name),
        packsMap,
        rulesByRel,
        requestedPacks: new Set(),
        requiredPacks: new Set(resolved.manifest.requiredPacks || []),
        requestedInclude: new Set(),
        requestedExclude: new Set(),
      });
    }

    const node = nodes.get(name);

    // Traverse parent hubs FIRST so post-order always puts parents strictly before children
    if (!finished.has(name)) {
      const nextStack = [...stack, name];
      for (const ext of node.manifest.extends) {
        visit(ext, nextStack, name, node.dir);
      }
      if (!finished.has(name)) {
        finished.add(name);
        postOrder.push(name);
      }
    }

    // Determine effective packs for this edge
    const hasExplicitSelection = spec.hasExplicitSelection !== undefined
      ? spec.hasExplicitSelection
      : (Array.isArray(spec.packs) && spec.packs.length > 0) || (Array.isArray(spec.include) && spec.include.length > 0);
    const edgePacks = hasExplicitSelection
      ? [...(spec.packs || [])]
      : [...(node.manifest.defaultPacks || ['base'])];

    for (const p of edgePacks) node.requestedPacks.add(p);
    for (const inc of spec.include || []) node.requestedInclude.add(toPosix(inc).replace(/^rules\//, ''));
    for (const exc of spec.exclude || []) node.requestedExclude.add(toPosix(exc).replace(/^rules\//, ''));

    edgeRequests.push({
      hubName: name,
      viaHub,
      isDirect: !viaHub,
      packs: edgePacks,
      include: (spec.include || []).map((p) => toPosix(p).replace(/^rules\//, '')),
      exclude: (spec.exclude || []).map((p) => toPosix(p).replace(/^rules\//, '')),
    });

    return name;
  }

  const directOrder = [];
  for (const sub of enabledSubs) {
    const resolvedName = visit(
      {
        ...sub,
        hasExplicitSelection: sub.hasExplicitSelection !== undefined
          ? sub.hasExplicitSelection
          : (sub.packs?.length > 0) || (sub.include?.length > 0),
      },
      [],
      null,
      repoRoot,
    );
    if (resolvedName) directOrder.push(resolvedName);
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings, resolvedOrder: postOrder, nodes, desiredFiles: new Map() };
  }

  // Warn if direct subscription order had a child listed before its parent (topological order took precedence)
  const postIdx = new Map(postOrder.map((n, i) => [n, i]));
  for (let i = 0; i < directOrder.length; i += 1) {
    for (let j = i + 1; j < directOrder.length; j += 1) {
      if (postIdx.get(directOrder[i]) > postIdx.get(directOrder[j])) {
        warnings.push(
          `Subscription order adjusted so parent hub "${directOrder[j]}" precedes child hub "${directOrder[i]}"`,
        );
      }
    }
  }

  // Collect desired rules per originating hub across all edges + each hub's `requiredPacks`
  // Map: materialized relPath ("hub/<originHub>/<relPath>") -> { originHub, hubRel, content, sha, locked, viaHubs: Set() }
  const desiredFiles = new Map();
  const addRuleToDesired = (originHub, hubRel, viaHub) => {
    const originNode = nodes.get(originHub);
    if (!originNode) {
      errors.push(`Origin hub "${originHub}" could not be resolved for rule "${hubRel}"`);
      return;
    }
    const ruleObj = originNode.rulesByRel.get(hubRel);
    if (!ruleObj) {
      errors.push(`Subscribed hub rule "rules/${hubRel}" does not exist in hub "${originHub}"`);
      return;
    }
    const content = ruleObj.raw.replace(/\r\n/g, '\n');
    const matRel = `${HUB_SUBDIR_NAME}/${originHub}/${hubRel}`;
    if (!desiredFiles.has(matRel)) {
      desiredFiles.set(matRel, {
        originHub,
        hubRel,
        content,
        sha: sha256(content),
        locked: ruleObj.locked === true,
        viaHubs: new Set(viaHub ? [viaHub] : []),
      });
    } else if (viaHub) {
      desiredFiles.get(matRel).viaHubs.add(viaHub);
    }
  };

  // First: every hub in the resolved graph ALWAYS contributes its own `requiredPacks`
  for (const hubName of postOrder) {
    const node = nodes.get(hubName);
    for (const reqPack of node.requiredPacks) {
      try {
        for (const item of resolvePackRulesAcrossGraph(nodes, hubName, reqPack)) {
          addRuleToDesired(item.hubName, item.relPath, item.hubName === hubName ? null : hubName);
        }
      } catch (err) {
        errors.push(err.message);
      }
    }
  }

  // Second: expand each edge's packs & includes, honoring edge-level excludes while blocking locked-rule excludes
  const directExcludesByHub = new Map(); // hubName -> Set<relPath>
  for (const req of edgeRequests) {
    const node = nodes.get(req.hubName);
    if (!node) continue;
    const edgeExcludeSet = new Set(req.exclude);
    if (req.isDirect) {
      if (!directExcludesByHub.has(req.hubName)) directExcludesByHub.set(req.hubName, new Set());
      for (const e of edgeExcludeSet) directExcludesByHub.get(req.hubName).add(e);
    }

    // Strict locked-rule exclusion guard: no edge (child hub or direct repo) may exclude a `locked: true` rule
    for (const excRel of edgeExcludeSet) {
      const targetRule = node.rulesByRel.get(excRel);
      if (targetRule?.locked) {
        errors.push(
          `locked_rule_excluded: Cannot exclude locked rule "rules/${excRel}" from hub "${req.hubName}" (requested by ${req.viaHub ? `child hub "${req.viaHub}"` : 'repository subscription'})`,
        );
      }
    }

    for (const packName of req.packs) {
      try {
        for (const item of resolvePackRulesAcrossGraph(nodes, req.hubName, packName)) {
          const isExcludedByEdge = item.hubName === req.hubName && edgeExcludeSet.has(item.relPath);
          if (isExcludedByEdge) continue;
          const via = req.viaHub || (item.hubName !== req.hubName ? req.hubName : null);
          addRuleToDesired(item.hubName, item.relPath, via);
        }
      } catch (err) {
        errors.push(err.message);
      }
    }

    for (const incRel of req.include) {
      if (edgeExcludeSet.has(incRel)) continue;
      addRuleToDesired(req.hubName, incRel, req.viaHub);
    }
  }

  // Direct consumer exclude on an unlocked rule (even if another pack brought it in)
  // Still strictly blocks excluding any `locked: true` rule (already checked above, double-checked here).
  for (const [hubName, excSet] of directExcludesByHub.entries()) {
    for (const excRel of excSet) {
      const matRel = `${HUB_SUBDIR_NAME}/${hubName}/${excRel}`;
      const existing = desiredFiles.get(matRel);
      if (existing) {
        if (existing.locked) {
          const msg = `locked_rule_excluded: Cannot exclude locked rule "rules/${excRel}" from hub "${hubName}"`;
          if (!errors.includes(msg)) errors.push(msg);
        } else {
          desiredFiles.delete(matRel);
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings, resolvedOrder: postOrder, nodes, desiredFiles };
  }

  return {
    ok: true,
    errors: [],
    warnings,
    resolvedOrder: postOrder,
    nodes,
    desiredFiles,
  };
}

export function listHubCatalog(hubDir, { includeInherited = true, repoRoot = null, fetch = false, env = process.env } = {}) {
  const absHub = path.resolve(hubDir);
  const manifest = loadHubManifest(absHub);
  if (!manifest) {
    return { ok: false, error: `${absHub} is not an initialized rulebook hub (${HUB_MANIFEST_FILE} missing)` };
  }
  const rulesRoot = path.join(absHub, 'rules');
  const rules = loadCanonicalRulesFromDir(rulesRoot, 'rules');
  const packsMap = loadRawPacks(absHub);
  const packs = [];
  const packErrors = [];

  // Optionally resolve full inheritance graph so cross-hub pack extends and parent hubs are visible
  let graph = null;
  if (includeInherited && manifest.extends.length > 0) {
    graph = resolveHubGraph({
      subscriptions: [{ enabled: true, name: manifest.name, _absPath: absHub, packs: [], hasExplicitSelection: true }],
      repoRoot: absHub,
      fetch,
      env,
    });
  }

  for (const p of packsMap.values()) {
    try {
      let resolvedRules;
      if (graph?.ok) {
        resolvedRules = resolvePackRulesAcrossGraph(graph.nodes, manifest.name, p.name).map((item) =>
          item.hubName === manifest.name ? item.relPath : `${item.hubName}:${item.relPath}`,
        );
      } else {
        resolvedRules = resolvePackRules(packsMap, p.name);
      }
      packs.push({
        name: p.name,
        description: p.description,
        required: manifest.requiredPacks.includes(p.name),
        extends: p.extends,
        directRules: p.rules,
        resolvedRules,
      });
    } catch (err) {
      packErrors.push(err.message);
    }
  }

  return {
    ok: packErrors.length === 0 && (!graph || graph.ok),
    hubDir: absHub,
    manifest,
    commit: tryGit(absHub, ['rev-parse', 'HEAD'], env),
    extends: manifest.extends.map(serializeExtendEntry),
    requiredPacks: manifest.requiredPacks,
    resolvedOrder: graph?.resolvedOrder ?? [manifest.name],
    inheritanceErrors: graph && !graph.ok ? graph.errors : [],
    packs,
    packErrors,
    rules: rules.map((r) => ({
      relPath: r.relPath,
      sourcePath: r.sourcePath,
      slug: r.slug,
      explicitId: r.explicitId,
      mode: r.frontmatter.mode ?? null,
      locked: r.locked,
      overrides: r.frontmatter.overrides ?? null,
      description: r.frontmatter.description ?? '',
      paths: r.frontmatter.paths ?? [],
      priority: r.frontmatter.priority ?? 50,
      bytes: r.bytes,
      lines: r.lines,
    })),
  };
}

export function readHubRule(hubDir, rulePath) {
  const absHub = path.resolve(hubDir);
  const cleaned = toPosix(String(rulePath || '')).replace(/^rules\//, '');
  const relPath = normalizeRuleRelPath(cleaned);
  const abs = resolveInside(path.join(absHub, 'rules'), relPath);
  if (!fs.existsSync(abs)) {
    return { ok: false, error: `Hub rule "rules/${relPath}" not found in ${absHub}` };
  }
  const raw = fs.readFileSync(abs, 'utf8');
  const parsed = parseFrontmatter(raw);
  return {
    ok: true,
    relPath,
    sourcePath: `rules/${relPath}`,
    frontmatter: parsed.data,
    locked: parsed.data.locked === true,
    body: parsed.body.trim(),
    sha256: sha256(raw),
    bytes: Buffer.byteLength(raw, 'utf8'),
  };
}

export function searchHubRules(hubDir, query, { includeInherited = false, env = process.env } = {}) {
  const catalog = listHubCatalog(hubDir, { includeInherited, env });
  if (!catalog.ok) return catalog;
  const q = String(query ?? '').trim().toLowerCase();
  const terms = [...new Set(q.split(/[^a-z0-9._-]+/).filter((t) => t.length >= 2))];
  const rulesRoot = path.join(path.resolve(hubDir), 'rules');
  const all = loadCanonicalRulesFromDir(rulesRoot, 'rules');

  const matches = [];
  for (const r of all) {
    const hay = `${r.relPath} ${r.slug} ${r.frontmatter.description ?? ''} ${(r.frontmatter.paths ?? []).join(' ')} ${r.body}`.toLowerCase();
    let score = 0;
    if (q && hay.includes(q)) score += 10;
    for (const t of terms) {
      if (r.relPath.toLowerCase().includes(t)) score += 6;
      if (String(r.frontmatter.description ?? '').toLowerCase().includes(t)) score += 5;
      if (hay.includes(t)) score += 2;
    }
    if (score > 0) {
      matches.push({
        relPath: r.relPath,
        sourcePath: r.sourcePath,
        mode: r.frontmatter.mode ?? null,
        locked: r.locked,
        overrides: r.frontmatter.overrides ?? null,
        description: r.frontmatter.description ?? '',
        paths: r.frontmatter.paths ?? [],
        score,
      });
    }
  }

  return {
    ok: true,
    hubDir: catalog.hubDir,
    query,
    results: matches.sort((a, b) => b.score - a.score || a.relPath.localeCompare(b.relPath)),
  };
}

// Store a rule directly into a centralized hub (or promote an existing project rule)
// with auto-commit enabled by default (commit: true).
export function storeHubRule(
  hubDir,
  {
    name,
    mode,
    description,
    paths,
    harnesses,
    priority,
    id,
    overrides,
    locked,
    body,
    pack = null,
    packDescription = '',
    packExtends = null,
    fromRepoRoot = null,
    fromRepoRule = null,
    linkLocal = false,
    commit = true,
    commitMessage = null,
    dryRun = false,
    env = process.env,
  } = {},
) {
  const absHub = path.resolve(hubDir);
  const manifest = loadHubManifest(absHub);
  if (!manifest) {
    return { ok: false, error: `${absHub} is not an initialized rulebook hub (${HUB_MANIFEST_FILE} missing)` };
  }

  let ruleRel;
  let fmData = {};
  let cleanBody = '';

  if (fromRepoRoot && fromRepoRule) {
    const srcRel = normalizeRuleRelPath(fromRepoRule);
    const srcAbs = resolveInside(rulesDir(fromRepoRoot), srcRel);
    if (!fs.existsSync(srcAbs)) {
      return { ok: false, error: `Source project rule ".rules/${srcRel}" does not exist` };
    }
    const parsed = parseFrontmatter(fs.readFileSync(srcAbs, 'utf8'));
    fmData = { ...parsed.data };
    delete fmData.overrides; // Strip project-specific override metadata unless explicitly provided
    if (mode) fmData.mode = mode;
    if (description !== undefined) fmData.description = description;
    if (paths !== undefined) fmData.paths = paths;
    if (harnesses !== undefined) fmData.harnesses = harnesses;
    if (priority !== undefined) fmData.priority = priority;
    if (id !== undefined) fmData.id = id;
    if (overrides !== undefined && overrides !== '') fmData.overrides = overrides;
    if (locked !== undefined) fmData.locked = Boolean(locked);
    cleanBody = body !== undefined ? String(body).replace(/\r\n/g, '\n').trim() : parsed.body.trim();
    ruleRel = normalizeRuleRelPath(toPosix(name || srcRel).replace(/^rules\//, ''));
  } else {
    if (!name || !mode) {
      return { ok: false, error: 'storeHubRule requires "name" and "mode" (or "fromRepoRoot" + "fromRepoRule")' };
    }
    ruleRel = normalizeRuleRelPath(toPosix(name).replace(/^rules\//, ''));
    if (id !== undefined && id !== '') fmData.id = id;
    if (description !== undefined && description !== '') fmData.description = description;
    fmData.mode = mode;
    if (Array.isArray(paths) && paths.length > 0) fmData.paths = paths;
    if (Array.isArray(harnesses) && harnesses.length > 0) fmData.harnesses = harnesses;
    if (priority !== undefined && priority !== null) fmData.priority = priority;
    if (overrides !== undefined && overrides !== '') fmData.overrides = overrides;
    if (locked !== undefined) fmData.locked = Boolean(locked);
    cleanBody = String(body ?? '').replace(/\r\n/g, '\n').trim();
  }

  const validation = validateRuleFrontmatter(fmData, `rules/${ruleRel}`);
  const globErrors = fmData.mode === 'glob' && Array.isArray(fmData.paths)
    ? analyzeClaudePaths(fmData.paths).errors
    : [];
  if (validation.errors.length > 0 || globErrors.length > 0) {
    return {
      ok: false,
      errors: [...validation.errors, ...globErrors],
      warnings: validation.warnings,
    };
  }

  const destAbs = resolveInside(path.join(absHub, 'rules'), ruleRel);
  const existed = fs.existsSync(destAbs);

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      action: existed ? 'update' : 'create',
      hubName: manifest.name,
      targetPath: `rules/${ruleRel}`,
      pack,
      locked: Boolean(fmData.locked),
      overrides: fmData.overrides ?? null,
      wouldCommit: Boolean(commit),
      wouldLinkLocal: Boolean(linkLocal && fromRepoRoot && fromRepoRule),
    };
  }

  const fm = serializeFrontmatter(fmData, {
    keyOrder: ['id', 'description', 'mode', 'paths', 'harnesses', 'priority', 'overrides', 'locked'],
    alwaysQuoteKeys: new Set(['description', 'paths', 'overrides']),
  });
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  fs.writeFileSync(destAbs, `${fm}\n${cleanBody}\n`, 'utf8');

  const touched = [`rules/${ruleRel}`, 'README.md'];

  let updatedPack = null;
  if (pack) {
    const packSlug = sanitizeHubName(pack);
    const packRel = `packs/${packSlug}.json`;
    const packAbs = resolveInside(absHub, packRel);
    let packObj;
    if (fs.existsSync(packAbs)) {
      packObj = JSON.parse(fs.readFileSync(packAbs, 'utf8'));
    } else {
      packObj = {
        name: packSlug,
        description: packDescription || `Rules pack: ${packSlug}`,
        extends: [],
        rules: [],
      };
    }
    if (Array.isArray(packExtends)) {
      packObj.extends = [...new Set(packExtends.map(String))];
    }
    const rulesList = Array.isArray(packObj.rules) ? packObj.rules.map(toPosix) : [];
    if (!rulesList.includes(ruleRel)) {
      rulesList.push(ruleRel);
      rulesList.sort();
    }
    packObj.rules = rulesList;
    fs.mkdirSync(path.dirname(packAbs), { recursive: true });
    fs.writeFileSync(packAbs, `${JSON.stringify(packObj, null, 2)}\n`, 'utf8');
    touched.push(packRel);
    updatedPack = packSlug;
  }

  const allRules = loadCanonicalRulesFromDir(path.join(absHub, 'rules'), 'rules');
  const packsMap = loadRawPacks(absHub);
  fs.writeFileSync(path.join(absHub, 'README.md'), renderHubReadme(manifest, packsMap, allRules), 'utf8');

  const defaultMsg = existed ? `fix(rules): update ${ruleRel}` : `feat(rules): add ${ruleRel}`;
  const commitResult = commit
    ? gitAutoCommit(absHub, touched, commitMessage || defaultMsg, env)
    : { committed: false, reason: 'commit disabled' };

  // Optionally link the promoted project rule into that hub's subscription in config.hubs[]
  let linkedResult = null;
  if (linkLocal && fromRepoRoot && fromRepoRule) {
    const srcRel = normalizeRuleRelPath(fromRepoRule);
    const srcAbs = resolveInside(rulesDir(fromRepoRoot), srcRel);
    if (fs.existsSync(srcAbs)) fs.unlinkSync(srcAbs);

    const projLoaded = loadConfig(fromRepoRoot);
    const existingSub = (projLoaded.config.hubs || []).find((h) => h.name === manifest.name) || {};
    const nextInclude = [...new Set([...(existingSub.include || []), ruleRel])].sort();
    linkedResult = subscribeToHub({
      repoRoot: fromRepoRoot,
      scope: 'project',
      hubName: manifest.name,
      hubPath: absHub,
      packs: existingSub.packs || [],
      include: nextInclude,
      exclude: (existingSub.exclude || []).filter((e) => e !== ruleRel),
      pull: true,
      env,
    });
  }

  return {
    ok: true,
    action: existed ? 'updated' : 'created',
    hubName: manifest.name,
    hubDir: absHub,
    targetPath: `rules/${ruleRel}`,
    relPath: ruleRel,
    pack: updatedPack,
    locked: Boolean(fmData.locked),
    overrides: fmData.overrides ?? null,
    commit: commitResult,
    linkedLocal: linkedResult,
  };
}

function upsertHubListEntry(currentList, sub, { replace = false, before = null, after = null, position = null } = {}) {
  if (replace) return [sub];
  const list = [...(currentList || [])];
  const existingIdx = list.findIndex((h) => h.name === sub.name);
  if (existingIdx >= 0) {
    list.splice(existingIdx, 1);
  }

  if (before) {
    const idx = list.findIndex((h) => h.name === sanitizeHubName(before));
    if (idx >= 0) {
      list.splice(idx, 0, sub);
      return list;
    }
  }
  if (after) {
    const idx = list.findIndex((h) => h.name === sanitizeHubName(after));
    if (idx >= 0) {
      list.splice(idx + 1, 0, sub);
      return list;
    }
  }
  if (typeof position === 'number' && Number.isInteger(position) && position >= 0) {
    const clamped = Math.min(position, list.length);
    list.splice(clamped, 0, sub);
    return list;
  }
  if (existingIdx >= 0) {
    list.splice(existingIdx, 0, sub);
    return list;
  }
  list.push(sub);
  return list;
}

// Upsert (or replace/position) a hub subscription in project `.rules/config.json` or global `~/.config/rulebook/config.json`.
export function subscribeToHub({
  repoRoot = null,
  scope = 'project',
  hubName = null,
  hubPath = null,
  hubRemote = null,
  ref = null,
  packs = [],
  include = [],
  exclude = [],
  replace = false,
  before = null,
  after = null,
  position = null,
  pull = true,
  force = false,
  fetch = false,
  env = process.env,
} = {}) {
  const resolved = resolveHub({ repoRoot, hubName, hubPath, hubRemote, ref, fetch, env });
  if (!resolved.ok) return resolved;

  if (hubPath) {
    registerHub({
      name: resolved.name,
      hubPath: resolved.dir,
      remote: resolved.remote || undefined,
      env,
    });
  }

  const sub = normalizeHubSubscription({
    enabled: true,
    name: resolved.name,
    ...(resolved.remote ? { remote: resolved.remote } : {}),
    ...(ref ? { ref } : {}),
    packs,
    include: include.map((p) => toPosix(p).replace(/^rules\//, '')),
    exclude: exclude.map((p) => toPosix(p).replace(/^rules\//, '')),
  });

  let nextHubs;
  if (scope === 'global') {
    const loaded = loadGlobalConfig(env);
    if (loaded.needsMigration) {
      return {
        ok: false,
        scope: 'global',
        error: 'Global config uses legacy v1/v2 format. Run "rulebook config migrate --global --apply" first.',
      };
    }
    nextHubs = upsertHubListEntry(loaded.config.global.hubs, sub, { replace, before, after, position });
    loaded.config.global.hubs = nextHubs;
    saveGlobalConfig(loaded.config, env);
  } else {
    if (!repoRoot) return { ok: false, error: 'repoRoot is required for project scope' };
    const loaded = loadConfig(repoRoot);
    if (!loaded.exists) {
      return { ok: false, error: 'Project is not initialized (.rules/config.json missing). Run rulebook init first.' };
    }
    if (loaded.needsMigration) {
      return {
        ok: false,
        scope: 'project',
        error: 'Project config uses legacy v1/v2 format. Run "rulebook config migrate --apply" first.',
      };
    }
    nextHubs = upsertHubListEntry(loaded.config.hubs, sub, { replace, before, after, position });
    saveProjectConfig(repoRoot, { ...loaded.config, hubs: nextHubs });

    if (hubPath && isAbsoluteOrHomePath(hubPath)) {
      const local = loadProjectLocalConfig(repoRoot).data;
      const nextLocalPaths = { ...(local.hubLocalPaths || {}), [resolved.name]: resolved.dir };
      saveProjectLocalConfig(repoRoot, { ...local, hubLocalPaths: nextLocalPaths });
    }
  }

  const pullResult = pull
    ? pullHubRules({ repoRoot, scope, check: false, force, fetch: false, env })
    : null;

  return {
    ok: pullResult ? pullResult.ok : true,
    scope,
    subscription: sub,
    hubs: nextHubs,
    hubDir: resolved.dir,
    pull: pullResult,
  };
}

// Remove a hub subscription by name and prune its materialized files via pullHubRules.
export function unsubscribeFromHub({
  repoRoot = null,
  scope = 'project',
  hubName,
  pull = true,
  force = false,
  env = process.env,
} = {}) {
  if (!hubName) return { ok: false, error: 'hubName is required to unsubscribe' };
  const cleanName = sanitizeHubName(hubName);

  let nextHubs;
  if (scope === 'global') {
    const loaded = loadGlobalConfig(env);
    if (loaded.needsMigration) {
      return { ok: false, scope: 'global', error: 'Global config requires v3 migration first.' };
    }
    const beforeLen = loaded.config.global.hubs.length;
    nextHubs = loaded.config.global.hubs.filter((h) => h.name !== cleanName);
    if (nextHubs.length === beforeLen) {
      return { ok: false, scope: 'global', error: `Global scope is not subscribed to hub "${cleanName}"` };
    }
    loaded.config.global.hubs = nextHubs;
    saveGlobalConfig(loaded.config, env);
  } else {
    if (!repoRoot) return { ok: false, error: 'repoRoot is required for project scope' };
    const loaded = loadConfig(repoRoot);
    if (!loaded.exists) return { ok: false, error: 'Project is not initialized (.rules/config.json missing).' };
    if (loaded.needsMigration) {
      return { ok: false, scope: 'project', error: 'Project config requires v3 migration first.' };
    }
    const beforeLen = loaded.config.hubs.length;
    nextHubs = loaded.config.hubs.filter((h) => h.name !== cleanName);
    if (nextHubs.length === beforeLen) {
      return { ok: false, scope: 'project', error: `Project is not subscribed to hub "${cleanName}"` };
    }
    saveProjectConfig(repoRoot, { ...loaded.config, hubs: nextHubs });
    const local = loadProjectLocalConfig(repoRoot);
    if (local.exists && local.data.hubLocalPaths?.[cleanName]) {
      const nextLocalPaths = { ...local.data.hubLocalPaths };
      delete nextLocalPaths[cleanName];
      saveProjectLocalConfig(repoRoot, { ...local.data, hubLocalPaths: nextLocalPaths });
    }
  }

  const pullResult = pull ? pullHubRules({ repoRoot, scope, check: false, force, fetch: false, env }) : null;
  return {
    ok: pullResult ? pullResult.ok : true,
    scope,
    removed: cleanName,
    hubs: nextHubs,
    pull: pullResult,
  };
}

// Reorder subscribed hubs cleanly to control sibling layer precedence (later overrides earlier).
export function reorderHubSubscriptions({
  repoRoot = null,
  scope = 'project',
  order = [],
  pull = true,
  force = false,
  env = process.env,
} = {}) {
  const cleanOrder = (order || []).map(sanitizeHubName);
  const isGlobal = scope === 'global';
  const loaded = isGlobal ? loadGlobalConfig(env) : loadConfig(repoRoot);
  if (!isGlobal && !loaded.exists) return { ok: false, error: 'Project is not initialized.' };
  if (loaded.needsMigration) return { ok: false, error: 'Config requires v3 migration first.' };

  const current = isGlobal ? loaded.config.global.hubs : loaded.config.hubs;
  const byName = new Map(current.map((h) => [h.name, h]));
  if (cleanOrder.length !== current.length || cleanOrder.some((n) => !byName.has(n)) || new Set(cleanOrder).size !== cleanOrder.length) {
    return {
      ok: false,
      error: `Reorder list [${cleanOrder.join(', ')}] must contain each currently subscribed hub exactly once: [${current.map((h) => h.name).join(', ')}]`,
    };
  }

  const reordered = cleanOrder.map((n) => byName.get(n));
  if (isGlobal) {
    loaded.config.global.hubs = reordered;
    saveGlobalConfig(loaded.config, env);
  } else {
    saveProjectConfig(repoRoot, { ...loaded.config, hubs: reordered });
  }

  const pullResult = pull ? pullHubRules({ repoRoot, scope, check: false, force, fetch: false, env }) : null;
  return {
    ok: pullResult ? pullResult.ok : true,
    scope,
    hubs: reordered,
    pull: pullResult,
  };
}

// Resolve all subscribed + inherited hubs, verify SHA-256 lockfile v2 & policy locks,
// materialize into `<rulesRoot>/hub/<originHub>/...`, prune obsolete files, and re-sync projections.
export function pullHubRules({
  repoRoot = null,
  scope = 'project',
  check = false,
  force = false,
  fetch = false,
  env = process.env,
} = {}) {
  const isGlobal = scope === 'global';
  let subs = [];
  let targetRulesRoot;
  let lockFile;

  if (isGlobal) {
    const loaded = loadGlobalConfig(env);
    if (loaded.needsMigration) {
      return {
        ok: false,
        scope: 'global',
        hubEnabled: true,
        inSync: false,
        errors: ['Global config requires v3 migration. Run "rulebook config migrate --global --apply".'],
      };
    }
    subs = loaded.config.global.hubs || [];
    targetRulesRoot = globalRulesDir(env);
    lockFile = globalHubLockPath(env);
  } else {
    if (!repoRoot) return { ok: false, error: 'repoRoot is required for project scope' };
    const loaded = loadConfig(repoRoot);
    if (!loaded.exists) {
      return { ok: false, error: 'Project is not initialized (.rules/config.json missing).' };
    }
    if (loaded.needsMigration) {
      return {
        ok: false,
        scope: 'project',
        hubEnabled: true,
        inSync: false,
        errors: ['Project config requires v3 migration. Run "rulebook config migrate --apply".'],
      };
    }
    subs = loaded.config.hubs || [];
    targetRulesRoot = rulesDir(repoRoot);
    lockFile = hubLockPath(repoRoot);
  }

  const enabledSubs = subs.filter((s) => s && s.enabled !== false);
  const prevLock = readHubLockAt(lockFile);
  const prevFilesMap = prevLock?.files && typeof prevLock.files === 'object' ? prevLock.files : {};

  // If no hubs are enabled now, still prune any previously locked hub files cleanly!
  let graph;
  if (enabledSubs.length === 0) {
    if (Object.keys(prevFilesMap).length === 0 && !prevLock) {
      return {
        ok: true,
        scope,
        hubEnabled: false,
        inSync: true,
        resolvedOrder: [],
        hubs: {},
        message: 'No centralized hub subscriptions configured.',
        added: [],
        updated: [],
        unchanged: [],
        pruned: [],
        conflicts: [],
        warnings: [],
      };
    }
    graph = { ok: true, errors: [], warnings: [], resolvedOrder: [], nodes: new Map(), desiredFiles: new Map() };
  } else {
    graph = resolveHubGraph({
      subscriptions: enabledSubs,
      repoRoot: isGlobal ? null : repoRoot,
      fetch,
      env,
    });
  }

  if (!graph.ok) {
    return {
      ok: false,
      scope,
      hubEnabled: true,
      inSync: false,
      resolvedOrder: graph.resolvedOrder,
      errors: graph.errors,
      warnings: graph.warnings,
      added: [],
      updated: [],
      unchanged: [],
      pruned: [],
      conflicts: [],
    };
  }

  const desiredFiles = graph.desiredFiles;
  const added = [];
  const updated = [];
  const unchanged = [];
  const pruned = [];
  const conflicts = [];
  const lockedTampered = [];

  for (const [matRel, item] of desiredFiles.entries()) {
    const abs = resolveInside(targetRulesRoot, matRel);
    if (!fs.existsSync(abs)) {
      added.push(matRel);
      continue;
    }
    const existing = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
    const existingSha = sha256(existing);
    if (existingSha === item.sha) {
      unchanged.push(matRel);
      continue;
    }
    const prevEntry = prevFilesMap[matRel];
    const lockedSha = prevEntry?.sha256;
    if (lockedSha && existingSha !== lockedSha) {
      if (item.locked || prevEntry?.locked) {
        const msg = `${matRel}: locked hub rule was modified locally (marked locked: true in hub "${item.originHub}"; pass --force to restore from hub)`;
        lockedTampered.push(msg);
        if (!force) {
          conflicts.push(msg);
          continue;
        }
      } else if (!force) {
        conflicts.push(
          `${matRel}: pulled hub rule was edited locally (push upstream via hub_store or move customization into a local override rule with "overrides: ${matRel}", or pass --force)`,
        );
        continue;
      }
    }
    updated.push(matRel);
  }

  // Prune previously locked files that are no longer subscribed/inherited
  for (const oldMatRel of Object.keys(prevFilesMap)) {
    if (desiredFiles.has(oldMatRel)) continue;
    const abs = resolveInside(targetRulesRoot, oldMatRel);
    if (!fs.existsSync(abs)) continue;
    const existingSha = sha256(fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n'));
    const lockedSha = prevFilesMap[oldMatRel]?.sha256;
    if (lockedSha && existingSha !== lockedSha && !force) {
      conflicts.push(
        `${oldMatRel}: unsubscribed hub rule has local edits (refusing to delete without --force)`,
      );
      continue;
    }
    pruned.push(oldMatRel);
  }

  if (conflicts.length > 0) {
    return {
      ok: false,
      scope,
      hubEnabled: enabledSubs.length > 0,
      resolvedOrder: graph.resolvedOrder,
      inSync: false,
      errors: conflicts,
      warnings: graph.warnings,
      lockedTampered,
      added,
      updated,
      unchanged,
      pruned,
      conflicts,
    };
  }

  const nextFilesRecord = {};
  for (const matRel of [...desiredFiles.keys()].sort()) {
    const item = desiredFiles.get(matRel);
    nextFilesRecord[matRel] = {
      hub: item.originHub,
      source: `rules/${item.hubRel}`,
      sha256: item.sha,
      locked: Boolean(item.locked),
      viaHubs: [...item.viaHubs].sort(),
    };
  }

  const nextHubsRecord = {};
  const nextHubsReport = {};
  for (const name of graph.resolvedOrder) {
    const node = graph.nodes.get(name);
    const portableEntry = {
      direct: Boolean(node.direct),
      via: [...node.via].sort(),
      parents: [...node.parents],
      ...(node.remote ? { remote: node.remote } : {}),
      ...(node.ref ? { ref: node.ref } : {}),
      commit: node.commit ?? null,
      packs: [...node.requestedPacks].sort(),
      requiredPacks: [...node.requiredPacks].sort(),
      include: [...node.requestedInclude].sort(),
      exclude: [...node.requestedExclude].sort(),
    };
    nextHubsRecord[name] = portableEntry;
    nextHubsReport[name] = {
      ...portableEntry,
      sourceType: node.sourceType,
    };
  }

  const filesChanged = added.length > 0 || updated.length > 0 || pruned.length > 0;
  const lockShapeChanged =
    !prevLock ||
    prevLock.version !== HUB_LOCK_VERSION ||
    JSON.stringify(prevLock.resolvedOrder || []) !== JSON.stringify(graph.resolvedOrder) ||
    JSON.stringify(prevLock.hubs || {}) !== JSON.stringify(nextHubsRecord) ||
    JSON.stringify(prevFilesMap) !== JSON.stringify(nextFilesRecord);
  const lockChanged = filesChanged || lockShapeChanged;

  const nextLock = {
    version: HUB_LOCK_VERSION,
    resolvedOrder: graph.resolvedOrder,
    pulledAt: lockChanged ? new Date().toISOString() : prevLock.pulledAt,
    hubs: nextHubsRecord,
    files: nextFilesRecord,
  };

  let syncResult = null;
  if (!check) {
    for (const matRel of [...added, ...updated]) {
      const abs = resolveInside(targetRulesRoot, matRel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, desiredFiles.get(matRel).content, 'utf8');
    }
    for (const oldMatRel of pruned) {
      const abs = resolveInside(targetRulesRoot, oldMatRel);
      if (fs.existsSync(abs)) {
        fs.unlinkSync(abs);
        removeEmptyParentDirs(path.dirname(abs), [targetRulesRoot]);
      }
    }
    if (enabledSubs.length === 0 && Object.keys(nextFilesRecord).length === 0) {
      if (fs.existsSync(lockFile)) fs.unlinkSync(lockFile);
    } else if (lockChanged) {
      fs.mkdirSync(path.dirname(lockFile), { recursive: true });
      fs.writeFileSync(lockFile, `${JSON.stringify(nextLock, null, 2)}\n`, 'utf8');
    }
    syncResult = isGlobal
      ? syncGlobal({ check: false, force, env })
      : applySync(repoRoot, { check: false, force });
  }

  return {
    ok: check ? !filesChanged && !lockChanged : Boolean(syncResult?.ok ?? true),
    scope,
    hubEnabled: enabledSubs.length > 0,
    hubName: graph.resolvedOrder.at(-1) ?? null,
    resolvedOrder: graph.resolvedOrder,
    hubs: nextHubsReport,
    inSync: !filesChanged && !lockChanged,
    check,
    added,
    updated,
    unchanged,
    pruned,
    conflicts: [],
    warnings: [...graph.warnings, ...(syncResult?.warnings ?? [])],
    errors: syncResult && !syncResult.ok ? syncResult.errors : [],
    sync: syncResult,
  };
}

// Effective-rule provenance, hub DAG, override chain, and per-origin budget inspection.
export function explainRules({
  repoRoot = null,
  scope = 'project',
  ruleFilter = null,
  env = process.env,
} = {}) {
  const isGlobal = scope === 'global';
  const plan = isGlobal ? planGlobalProjections(env) : planProjections(path.resolve(repoRoot));
  const lock = plan.lock;
  const budgets = isGlobal ? plan.config.global.budgets : plan.config.budgets;
  const filterNorm = ruleFilter ? String(ruleFilter).trim().toLowerCase() : null;

  const matchesFilter = (rule) => {
    if (!filterNorm) return true;
    return (
      rule.relPath.toLowerCase().includes(filterNorm) ||
      rule.sourcePath.toLowerCase().includes(filterNorm) ||
      rule.slug.toLowerCase().includes(filterNorm) ||
      (rule.explicitId && rule.explicitId.toLowerCase().includes(filterNorm)) ||
      (rule.originHub && rule.originHub.toLowerCase().includes(filterNorm))
    );
  };

  const effectiveRules = plan.validRules
    .filter(matchesFilter)
    .map((r) => ({
      relPath: r.relPath,
      sourcePath: r.sourcePath,
      slug: r.slug,
      explicitId: r.explicitId,
      originHub: r.originHub,
      layerRank: Number.isFinite(r.layerRank) ? r.layerRank : 'local',
      viaHubs: r.viaHubs,
      locked: r.locked,
      mode: r.frontmatter.mode,
      description: r.frontmatter.description ?? '',
      paths: r.frontmatter.paths ?? [],
      priority: r.frontmatter.priority ?? 50,
      bytes: r.bytes,
      lines: r.lines,
      projections: plan.ruleProjections.get(r.relPath) ?? [],
      overriddenRules: r.overriddenRules,
    }));

  const agentsMdContent = isGlobal
    ? (plan.projections.get(path.join(plan.harnessHomes.antigravity, 'AGENTS.md'))?.content ?? '')
    : (plan.projections.get('AGENTS.md')?.content ?? '');
  const agentsMdBytes = Buffer.byteLength(agentsMdContent, 'utf8');
  const agentsMdLines = agentsMdContent ? agentsMdContent.split(/\r?\n/).length : 0;

  return {
    ok: plan.errors.length === 0,
    scope,
    ...(isGlobal ? { globalHome: plan.globalHome } : { repoRoot: path.resolve(repoRoot) }),
    configVersion: plan.config.version,
    needsMigration: Boolean(plan.needsMigration),
    resolvedHubOrder: plan.resolvedHubOrder,
    subscribedHubs: isGlobal ? plan.config.global.hubs : plan.config.hubs,
    hubGraph: lock?.hubs ?? {},
    effectiveRuleCount: effectiveRules.length,
    effectiveRules,
    overrides: plan.overrides,
    lockedViolations: plan.lockedViolations,
    budgetByOrigin: plan.budgetByOrigin,
    budgetSummary: {
      agentsMdBytes,
      agentsMdLines,
      agentsMdEstimatedTokens: Math.ceil(agentsMdBytes / 4),
      caps: {
        antigravityPerFileBytes: budgets.agentsMdMaxBytes,
        codexCombinedBytes: budgets.codexCombinedMaxBytes,
        claudeRecommendedLines: budgets.claudeRecommendedLines,
        antigravityAlwaysTokens: budgets.antigravityAlwaysMaxTokens,
      },
    },
    errors: plan.errors,
    warnings: plan.warnings,
  };
}

// Unified status snapshot across global installation, active project, and registered hubs.
export function getRulebookStatus(repoRoot = null, env = process.env) {
  const globalHome = resolveGlobalHome(env);
  const globalLoaded = loadGlobalConfig(env);
  const globalInstalled = Boolean(globalLoaded.config.global.installed);
  const globalRules = loadCanonicalRulesFromDir(globalRulesDir(env), globalRulesDir(env));
  const globalSync = globalInstalled && !globalLoaded.needsMigration ? syncGlobal({ check: true, env }) : null;
  const globalEnabledHubs = (globalLoaded.config.global.hubs || []).filter((h) => h.enabled !== false);
  const globalHubCheck = globalInstalled && !globalLoaded.needsMigration && globalEnabledHubs.length > 0
    ? pullHubRules({ scope: 'global', check: true, env })
    : null;
  const globalLock = readHubLockAt(globalHubLockPath(env));

  let project = null;
  if (repoRoot) {
    const absRepo = path.resolve(repoRoot);
    const projLoaded = loadConfig(absRepo);
    const projRules = loadCanonicalRules(absRepo);
    const projSync = projLoaded.exists && !projLoaded.needsMigration ? applySync(absRepo, { check: true }) : null;
    const projEnabledHubs = (projLoaded.config.hubs || []).filter((h) => h.enabled !== false);
    const projHubCheck = projLoaded.exists && !projLoaded.needsMigration && projEnabledHubs.length > 0
      ? pullHubRules({ repoRoot: absRepo, scope: 'project', check: true, env })
      : null;
    const projLock = readHubLockAt(hubLockPath(absRepo));

    project = {
      repoRoot: absRepo,
      configPath: configPath(absRepo),
      configVersion: projLoaded.config.version,
      needsMigration: projLoaded.needsMigration,
      initialized: projLoaded.exists && projLoaded.config.initialized !== false,
      initializedAt: projLoaded.config.initializedAt ?? null,
      pluginVersion: projLoaded.config.pluginVersion ?? null,
      harnesses: projLoaded.config.harnesses,
      agentsMdMode: projLoaded.config.agentsMdMode,
      ruleCount: projRules.length,
      localRuleCount: projRules.filter((r) => !isHubRuleRelPath(r.relPath)).length,
      hubRuleCount: projRules.filter((r) => isHubRuleRelPath(r.relPath)).length,
      inSync: projSync ? projSync.inSync : false,
      hubs: projLoaded.config.hubs ?? [],
      resolvedHubOrder: projHubCheck?.resolvedOrder ?? projLock?.resolvedOrder ?? [],
      hubInSync: projHubCheck ? projHubCheck.inSync : null,
      hubError: projHubCheck && !projHubCheck.ok && projHubCheck.errors ? projHubCheck.errors[0] : null,
    };
  }

  const spiGlobal = detectActiveHarnesses({ scope: 'global', env });
  const spiProject = repoRoot ? detectActiveHarnesses({ scope: 'project', repoRoot, env }) : null;

  return {
    ok: true,
    pluginVersion: PLUGIN_VERSION,
    pluginRoot: PLUGIN_ROOT,
    spi: {
      harnessDiscovery: {
        contract: spiGlobal.contract,
        provider: spiGlobal.provider,
        tier: spiGlobal.tier,
        transport: spiGlobal.transport,
        providerAvailable: spiGlobal.providerAvailable,
        updatedAt: spiGlobal.updatedAt,
        globalDetected: spiGlobal.harnesses,
        projectDetected: spiProject ? spiProject.harnesses : null,
        candidates: spiGlobal.candidates,
      },
    },
    global: {
      home: globalHome,
      configPath: globalConfigPath(env),
      configVersion: globalLoaded.config.version,
      needsMigration: globalLoaded.needsMigration,
      initialized: globalLoaded.config.initialized,
      installed: globalInstalled,
      initializedAt: globalLoaded.config.global.initializedAt ?? null,
      harnesses: globalLoaded.config.global.harnesses,
      rootFileMode: globalLoaded.config.global.rootFileMode,
      ruleCount: globalRules.length,
      inSync: globalSync ? globalSync.inSync : false,
      hubs: globalLoaded.config.global.hubs ?? [],
      resolvedHubOrder: globalHubCheck?.resolvedOrder ?? globalLock?.resolvedOrder ?? [],
      hubInSync: globalHubCheck ? globalHubCheck.inSync : null,
      hubError: globalHubCheck && !globalHubCheck.ok && globalHubCheck.errors ? globalHubCheck.errors[0] : null,
      lastNotice: readLastNotice({ scope: 'global', env }),
    },
    project: project
      ? {
          ...project,
          lastNotice: readLastNotice({ scope: 'project', repoRoot, env }),
        }
      : null,
    hubs: listHubs(env),
  };
}
