// Centralized rulebook hub repository engine:
// init, register, browse/search, store/promote (auto-commit by default),
// subscribe, SHA-256 locked materialization/pull, and unified status.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  parseFrontmatter,
  serializeFrontmatter,
  validateRuleFrontmatter,
} from './frontmatter.mjs';
import { analyzeClaudePaths } from './globs.mjs';
import { applySync, removeEmptyParentDirs } from './compiler.mjs';
import { syncGlobal } from './global.mjs';
import {
  HUB_LOCK_FILE_NAME,
  HUB_SUBDIR_NAME,
  PLUGIN_VERSION,
  RULES_DIR_NAME,
  configPath,
  ensureRulesGitignore,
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

  // Check if anything is actually staged
  try {
    execFileSync('git', ['diff', '--cached', '--quiet'], { cwd: hubDir, env, stdio: 'ignore' });
    return { committed: false, reason: 'no changes to commit' };
  } catch {
    // Non-zero means staged changes exist — proceed to commit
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

export function loadHubManifest(hubDir) {
  const file = path.join(path.resolve(hubDir), HUB_MANIFEST_FILE);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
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
      rules: Array.isArray(parsed.rules) ? parsed.rules.map(toPosix) : [],
    });
  }
  return packs;
}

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

function renderHubReadme(manifest, packsMap, rules) {
  const packLines = [...packsMap.values()].map((p) => {
    let count = p.rules.length;
    try {
      count = resolvePackRules(packsMap, p.name).length;
    } catch {
      // Keep direct count on cycle
    }
    const ext = p.extends.length > 0 ? ` (extends: ${p.extends.join(', ')})` : '';
    return `- **\`${p.name}\`** — ${p.description || 'Rule pack'}${ext} (${count} rules)`;
  });

  const ruleRows = rules.map((r) => {
    const mode = r.frontmatter.mode || 'unknown';
    const desc = String(r.frontmatter.description || '').replace(/\|/g, '\\|');
    const paths = Array.isArray(r.frontmatter.paths) && r.frontmatter.paths.length > 0
      ? r.frontmatter.paths.map((p) => `\`${p}\``).join(', ')
      : '—';
    return `| \`rules/${r.relPath}\` | \`${mode}\` | ${paths} | ${desc} |`;
  });

  return [
    `# ${manifest.name} (Rulebook Hub)`,
    '',
    manifest.description || 'Centralized canonical rulebook repository for Claude Code, OpenAI Codex, and Google Antigravity.',
    '',
    '## Packs',
    '',
    ...(packLines.length > 0 ? packLines : ['_No packs defined yet._']),
    '',
    '## Rules Catalog',
    '',
    ...(ruleRows.length > 0
      ? [
          '| Rule | Mode | Paths | Description |',
          '| :--- | :--- | :--- | :--- |',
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
  ].join('\n');
}

// Initialize a centralized rulebook hub repository in a user-selected directory.
export function initHub(
  hubDir,
  {
    name,
    description = 'Centralized canonical rulebook repository for Claude Code, OpenAI Codex, and Google Antigravity.',
    remote,
    defaultBranch = 'main',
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
  const manifest = {
    version: 1,
    name: hubName,
    description: existingManifest?.description || description,
    initialized: true,
    initializedAt: existingManifest?.initializedAt || now,
    pluginVersion: PLUGIN_VERSION,
    defaultPacks: existingManifest?.defaultPacks || ['base'],
  };

  const rulesRoot = path.join(absHub, 'rules');
  const packsRoot = path.join(absHub, 'packs');
  fs.mkdirSync(path.join(rulesRoot, 'global'), { recursive: true });
  fs.mkdirSync(path.join(rulesRoot, 'stacks'), { recursive: true });
  fs.mkdirSync(path.join(rulesRoot, 'workflows'), { recursive: true });
  fs.mkdirSync(packsRoot, { recursive: true });

  const touched = [HUB_MANIFEST_FILE, 'README.md'];
  fs.writeFileSync(path.join(absHub, HUB_MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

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
        commit: existsLocally ? tryGit(info.path, ['rev-parse', '--short', 'HEAD']) : null,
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
  } else if (fetch) {
    git(cacheDir, ['fetch', '--all', '--tags', '--prune'], env);
    if (ref) {
      const target = tryGit(cacheDir, ['rev-parse', '--verify', `origin/${ref}`], env) ? `origin/${ref}` : ref;
      git(cacheDir, ['checkout', '--detach', target], env);
    } else {
      tryGit(cacheDir, ['pull', '--ff-only'], env);
    }
  }
  return cacheDir;
}

// Resolve a hub directory from explicit args, project local.json, global registry, relative path, or git remote cache.
export function resolveHub({
  repoRoot = null,
  hubName = null,
  hubPath = null,
  hubRemote = null,
  ref = null,
  fetch = false,
  env = process.env,
} = {}) {
  const globalCfg = loadGlobalConfig(env).config;
  const projectCfg = repoRoot ? loadConfig(repoRoot).config : null;
  const projectLocal = repoRoot ? loadProjectLocalConfig(repoRoot).data : {};
  const projectSub = projectCfg?.hub;

  const chosenName = hubName || projectSub?.name || globalCfg.defaultHub || null;
  const registryEntry = chosenName ? globalCfg.hubs[chosenName] : null;
  const effectiveRef = ref || projectSub?.ref || registryEntry?.defaultBranch || null;

  // 1. Explicit path
  if (hubPath) {
    const abs = path.resolve(hubPath);
    if (!fs.existsSync(abs)) return { ok: false, error: `Hub directory "${abs}" does not exist` };
    const manifest = loadHubManifest(abs);
    const name = chosenName || manifest?.name || sanitizeHubName(path.basename(abs));
    return {
      ok: true,
      name,
      dir: abs,
      sourceType: 'local',
      remote: tryGit(abs, ['remote', 'get-url', 'origin']) || registryEntry?.remote || null,
      commit: tryGit(abs, ['rev-parse', 'HEAD']),
      manifest,
    };
  }

  // 2. Machine-local project override (.rules/local.json)
  if (projectLocal.hubLocalPath && fs.existsSync(projectLocal.hubLocalPath)) {
    const abs = path.resolve(projectLocal.hubLocalPath);
    const manifest = loadHubManifest(abs);
    return {
      ok: true,
      name: chosenName || manifest?.name || sanitizeHubName(path.basename(abs)),
      dir: abs,
      sourceType: 'local',
      remote: projectSub?.remote || registryEntry?.remote || null,
      commit: tryGit(abs, ['rev-parse', 'HEAD']),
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
      remote: registryEntry.remote || tryGit(abs, ['remote', 'get-url', 'origin']) || null,
      commit: tryGit(abs, ['rev-parse', 'HEAD']),
      manifest,
    };
  }

  // 4. Relative path inside project .rules/config.json
  if (repoRoot && projectSub?.path && !isAbsoluteOrHomePath(projectSub.path)) {
    const abs = path.resolve(repoRoot, projectSub.path);
    if (fs.existsSync(abs)) {
      const manifest = loadHubManifest(abs);
      return {
        ok: true,
        name: chosenName || manifest?.name || sanitizeHubName(path.basename(abs)),
        dir: abs,
        sourceType: 'local',
        remote: projectSub.remote || tryGit(abs, ['remote', 'get-url', 'origin']) || null,
        commit: tryGit(abs, ['rev-parse', 'HEAD']),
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
      commit: tryGit(cacheDir, ['rev-parse', 'HEAD']),
      manifest,
    };
  }

  return {
    ok: false,
    error: chosenName
      ? `Hub "${chosenName}" could not be resolved (not registered locally and no remote URL configured). Register it via hub_register or initialize it via hub_init.`
      : 'No centralized rulebook hub configured or registered. Run hub_init or hub_register first.',
  };
}

export function listHubCatalog(hubDir) {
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

  for (const p of packsMap.values()) {
    try {
      const resolvedRules = resolvePackRules(packsMap, p.name);
      packs.push({
        name: p.name,
        description: p.description,
        extends: p.extends,
        directRules: p.rules,
        resolvedRules,
      });
    } catch (err) {
      packErrors.push(err.message);
    }
  }

  return {
    ok: packErrors.length === 0,
    hubDir: absHub,
    manifest,
    commit: tryGit(absHub, ['rev-parse', 'HEAD']),
    packs,
    packErrors,
    rules: rules.map((r) => ({
      relPath: r.relPath,
      sourcePath: r.sourcePath,
      slug: r.slug,
      mode: r.frontmatter.mode ?? null,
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
    body: parsed.body.trim(),
    sha256: sha256(raw),
    bytes: Buffer.byteLength(raw, 'utf8'),
  };
}

export function searchHubRules(hubDir, query) {
  const catalog = listHubCatalog(hubDir);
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
    body,
    pack = null,
    packDescription = '',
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
    delete fmData.overrides; // Strip project-specific override metadata when promoting to hub
    if (mode) fmData.mode = mode;
    if (description !== undefined) fmData.description = description;
    if (paths !== undefined) fmData.paths = paths;
    if (harnesses !== undefined) fmData.harnesses = harnesses;
    if (priority !== undefined) fmData.priority = priority;
    if (id !== undefined) fmData.id = id;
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
      wouldCommit: Boolean(commit),
      wouldLinkLocal: Boolean(linkLocal && fromRepoRoot && fromRepoRule),
    };
  }

  const fm = serializeFrontmatter(fmData, {
    keyOrder: ['id', 'description', 'mode', 'paths', 'harnesses', 'priority'],
    alwaysQuoteKeys: new Set(['description', 'paths']),
  });
  fs.mkdirSync(path.dirname(destAbs), { recursive: true });
  fs.writeFileSync(destAbs, `${fm}\n${cleanBody}\n`, 'utf8');

  const touched = [`rules/${ruleRel}`, 'README.md'];

  // Optionally add rule to a pack in packs/<pack>.json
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

  // Regenerate hub README.md catalog
  const allRules = loadCanonicalRulesFromDir(path.join(absHub, 'rules'), 'rules');
  const packsMap = loadRawPacks(absHub);
  fs.writeFileSync(path.join(absHub, 'README.md'), renderHubReadme(manifest, packsMap, allRules), 'utf8');

  // Auto-commit in hub repo by default
  const defaultMsg = existed ? `fix(rules): update ${ruleRel}` : `feat(rules): add ${ruleRel}`;
  const commitResult = commit
    ? gitAutoCommit(absHub, touched, commitMessage || defaultMsg, env)
    : { committed: false, reason: 'commit disabled' };

  // Optionally link the promoted project rule to the hub subscription and pull
  let linkedResult = null;
  if (linkLocal && fromRepoRoot && fromRepoRule) {
    const srcRel = normalizeRuleRelPath(fromRepoRule);
    const srcAbs = resolveInside(rulesDir(fromRepoRoot), srcRel);
    if (fs.existsSync(srcAbs)) fs.unlinkSync(srcAbs);

    const projLoaded = loadConfig(fromRepoRoot);
    const existingSub = projLoaded.config.hub || {};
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
    commit: commitResult,
    linkedLocal: linkedResult,
  };
}

// Configure a project's or global scope's hub subscription cleanly (keeping committed .rules/config.json portable).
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
  pull = true,
  force = false,
  fetch = false,
  env = process.env,
} = {}) {
  const resolved = resolveHub({ repoRoot, hubName, hubPath, hubRemote, ref, fetch, env });
  if (!resolved.ok) return resolved;

  // Register local hub automatically in global config so project .rules/config.json stays portable (no machine paths!)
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

  if (scope === 'global') {
    const loaded = loadGlobalConfig(env);
    loaded.config.global.hub = sub;
    saveGlobalConfig(loaded.config, env);
  } else {
    if (!repoRoot) return { ok: false, error: 'repoRoot is required for project scope' };
    const loaded = loadConfig(repoRoot);
    if (!loaded.exists) {
      return { ok: false, error: 'Project is not initialized (.rules/config.json missing). Run rulebook init first.' };
    }
    const nextCfg = { ...loaded.config, hub: sub };
    saveProjectConfig(repoRoot, nextCfg);
    if (hubPath && !isAbsoluteOrHomePath(hubPath)) {
      // Relative path is portable, nothing extra needed
    } else if (hubPath) {
      // Optionally keep local checkout binding in gitignored .rules/local.json if user passed an unregistered path
      const local = loadProjectLocalConfig(repoRoot).data;
      saveProjectLocalConfig(repoRoot, { ...local, hubLocalPath: resolved.dir });
    }
  }

  const pullResult = pull
    ? pullHubRules({ repoRoot, scope, check: false, force, fetch: false, env })
    : null;

  return {
    ok: pullResult ? pullResult.ok : true,
    scope,
    subscription: sub,
    hubDir: resolved.dir,
    pull: pullResult,
  };
}

// Resolve subscribed hub rules, check SHA-256 lockfile against local edits, materialize into
// `<rulesRoot>/hub/<hubName>/...`, update hub-lock.json, and re-sync projections.
export function pullHubRules({
  repoRoot = null,
  scope = 'project',
  check = false,
  force = false,
  fetch = false,
  env = process.env,
} = {}) {
  const isGlobal = scope === 'global';
  let sub;
  let targetRulesRoot;
  let lockFile;

  if (isGlobal) {
    const loaded = loadGlobalConfig(env);
    sub = loaded.config.global.hub;
    targetRulesRoot = globalRulesDir(env);
    lockFile = globalHubLockPath(env);
  } else {
    if (!repoRoot) return { ok: false, error: 'repoRoot is required for project scope' };
    const loaded = loadConfig(repoRoot);
    if (!loaded.exists) {
      return { ok: false, error: 'Project is not initialized (.rules/config.json missing).' };
    }
    sub = loaded.config.hub;
    targetRulesRoot = rulesDir(repoRoot);
    lockFile = hubLockPath(repoRoot);
  }

  if (!sub || sub.enabled === false) {
    return {
      ok: true,
      scope,
      hubEnabled: false,
      inSync: true,
      message: 'No centralized hub subscription configured.',
      added: [],
      updated: [],
      unchanged: [],
      pruned: [],
      conflicts: [],
    };
  }

  const resolved = resolveHub({
    repoRoot: isGlobal ? null : repoRoot,
    hubName: sub.name,
    hubPath: sub.path && !isAbsoluteOrHomePath(sub.path) && repoRoot ? path.resolve(repoRoot, sub.path) : null,
    hubRemote: sub.remote,
    ref: sub.ref,
    fetch,
    env,
  });
  if (!resolved.ok) return { ok: false, scope, hubEnabled: true, inSync: false, errors: [resolved.error] };

  const hubRulesRoot = path.join(resolved.dir, 'rules');
  const packsMap = loadRawPacks(resolved.dir);
  const excludeSet = new Set((sub.exclude || []).map((e) => toPosix(e).replace(/^rules\//, '')));
  const desiredHubRel = [];
  const seen = new Set();
  const errors = [];

  for (const packName of sub.packs || []) {
    try {
      for (const r of resolvePackRules(packsMap, packName)) {
        if (!excludeSet.has(r) && !seen.has(r)) {
          seen.add(r);
          desiredHubRel.push(r);
        }
      }
    } catch (err) {
      errors.push(err.message);
    }
  }
  for (const inc of sub.include || []) {
    const clean = toPosix(inc).replace(/^rules\//, '');
    if (!excludeSet.has(clean) && !seen.has(clean)) {
      seen.add(clean);
      desiredHubRel.push(clean);
    }
  }

  // Read desired files from hub
  const desiredFiles = new Map(); // materialized relPath ("hub/<hub>/<rel>") -> { hubRel, content, sha }
  for (const hubRel of desiredHubRel) {
    const srcAbs = resolveInside(hubRulesRoot, hubRel);
    if (!fs.existsSync(srcAbs)) {
      errors.push(`Subscribed hub rule "rules/${hubRel}" does not exist in hub "${resolved.name}"`);
      continue;
    }
    const content = fs.readFileSync(srcAbs, 'utf8').replace(/\r\n/g, '\n');
    const matRel = `${HUB_SUBDIR_NAME}/${resolved.name}/${hubRel}`;
    desiredFiles.set(matRel, { hubRel, content, sha: sha256(content) });
  }

  if (errors.length > 0) {
    return { ok: false, scope, hubEnabled: true, inSync: false, errors };
  }

  const prevLock = readHubLockAt(lockFile);
  const prevFilesMap = prevLock?.files && typeof prevLock.files === 'object' ? prevLock.files : {};

  const added = [];
  const updated = [];
  const unchanged = [];
  const pruned = [];
  const conflicts = [];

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
    // Check if the local pulled file was modified relative to the lockfile
    const lockedSha = prevFilesMap[matRel]?.sha256;
    if (lockedSha && existingSha !== lockedSha && !force) {
      conflicts.push(
        `${matRel}: pulled hub rule was edited locally (push upstream via hub_store or move customization into a local override rule with "overrides: ${matRel}", or pass --force)`,
      );
      continue;
    }
    updated.push(matRel);
  }

  // Prune previously locked files that are no longer subscribed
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
      hubEnabled: true,
      hubName: resolved.name,
      inSync: false,
      errors: conflicts,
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
    nextFilesRecord[matRel] = { source: `rules/${item.hubRel}`, sha256: item.sha };
  }

  const filesChanged = added.length > 0 || updated.length > 0 || pruned.length > 0;
  const commitChanged = (prevLock?.commit ?? null) !== (resolved.commit ?? null);
  const lockChanged =
    !prevLock ||
    filesChanged ||
    commitChanged ||
    prevLock.hub !== resolved.name ||
    JSON.stringify(prevFilesMap) !== JSON.stringify(nextFilesRecord);

  const nextLock = {
    version: 1,
    hub: resolved.name,
    ...(resolved.remote ? { remote: resolved.remote } : {}),
    ...(sub.ref ? { ref: sub.ref } : {}),
    commit: resolved.commit ?? null,
    pulledAt: lockChanged ? new Date().toISOString() : prevLock.pulledAt,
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
    if (lockChanged) {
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
    hubEnabled: true,
    hubName: resolved.name,
    hubDir: resolved.dir,
    commit: resolved.commit,
    inSync: !filesChanged && !lockChanged,
    check,
    added,
    updated,
    unchanged,
    pruned,
    conflicts: [],
    sync: syncResult,
  };
}

// Unified status snapshot across global installation, active project, and registered hubs.
export function getRulebookStatus(repoRoot = null, env = process.env) {
  const globalHome = resolveGlobalHome(env);
  const globalLoaded = loadGlobalConfig(env);
  const globalInstalled = Boolean(globalLoaded.config.global.installed);
  const globalRules = loadCanonicalRulesFromDir(globalRulesDir(env), globalRulesDir(env));
  const globalSync = globalInstalled ? syncGlobal({ check: true, env }) : null;
  const globalHubCheck = globalInstalled && globalLoaded.config.global.hub?.enabled
    ? pullHubRules({ scope: 'global', check: true, env })
    : null;

  let project = null;
  if (repoRoot) {
    const absRepo = path.resolve(repoRoot);
    const projLoaded = loadConfig(absRepo);
    const projRules = loadCanonicalRules(absRepo);
    const projSync = projLoaded.exists ? applySync(absRepo, { check: true }) : null;
    const projHubCheck = projLoaded.exists && projLoaded.config.hub?.enabled
      ? pullHubRules({ repoRoot: absRepo, scope: 'project', check: true, env })
      : null;

    project = {
      repoRoot: absRepo,
      configPath: configPath(absRepo),
      initialized: projLoaded.exists && projLoaded.config.initialized !== false,
      initializedAt: projLoaded.config.initializedAt ?? null,
      pluginVersion: projLoaded.config.pluginVersion ?? null,
      harnesses: projLoaded.config.harnesses,
      agentsMdMode: projLoaded.config.agentsMdMode,
      ruleCount: projRules.length,
      localRuleCount: projRules.filter((r) => !isHubRuleRelPath(r.relPath)).length,
      hubRuleCount: projRules.filter((r) => isHubRuleRelPath(r.relPath)).length,
      inSync: projSync ? projSync.inSync : false,
      hub: projLoaded.config.hub ?? null,
      hubInSync: projHubCheck ? projHubCheck.inSync : null,
      hubError: projHubCheck && !projHubCheck.ok && projHubCheck.errors ? projHubCheck.errors[0] : null,
    };
  }

  return {
    ok: true,
    pluginVersion: PLUGIN_VERSION,
    global: {
      home: globalHome,
      configPath: globalConfigPath(env),
      initialized: globalLoaded.config.initialized,
      installed: globalInstalled,
      initializedAt: globalLoaded.config.global.initializedAt ?? null,
      harnesses: globalLoaded.config.global.harnesses,
      rootFileMode: globalLoaded.config.global.rootFileMode,
      ruleCount: globalRules.length,
      inSync: globalSync ? globalSync.inSync : false,
      hub: globalLoaded.config.global.hub ?? null,
      hubInSync: globalHubCheck ? globalHubCheck.inSync : null,
    },
    project,
    hubs: listHubs(env),
  };
}
