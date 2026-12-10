// Repository & global config, canonical rule discovery, and safe path utilities.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseFrontmatter, VALID_HARNESSES } from './frontmatter.mjs';

export const RULES_DIR_NAME = '.rules';
export const CONFIG_FILE_NAME = 'config.json';
export const LOCAL_CONFIG_FILE_NAME = 'local.json';
export const MANIFEST_FILE_NAME = '.manifest.json';
export const HUB_LOCK_FILE_NAME = 'hub-lock.json';
export const HUB_SUBDIR_NAME = 'hub';

export const PLUGIN_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version || '0.2.0';
  } catch {
    return '0.2.0';
  }
})();

export const DEFAULT_BUDGETS = Object.freeze({
  agentsMdMaxBytes: 24000,
  codexCombinedMaxBytes: 32768,
  claudeRecommendedLines: 200,
  antigravityRuleMaxBytes: 24000,
  antigravityAlwaysMaxTokens: 20000,
});

export const DEFAULT_CONFIG = Object.freeze({
  version: 2,
  initialized: true,
  scope: 'project',
  harnesses: ['claude', 'codex', 'antigravity'],
  agentsMdMode: 'generated', // 'generated' | 'managed-section'
  claudeOnDemand: 'skill', // 'skill' | 'index-only'
  claudeManual: 'skill', // 'skill' | 'index-only'
  codexIndex: true,
  budgets: DEFAULT_BUDGETS,
});

export const DEFAULT_GLOBAL_CONFIG = Object.freeze({
  version: 2,
  initialized: false,
  defaultHarnesses: ['claude', 'codex', 'antigravity'],
  global: {
    installed: false,
    harnesses: ['claude', 'codex', 'antigravity'],
    rootFileMode: 'managed-section', // 'managed-section' | 'generated'
    claudeOnDemand: 'skill',
    claudeManual: 'skill',
    codexIndex: true,
    budgets: DEFAULT_BUDGETS,
  },
  hubs: {},
  defaultHub: null,
});

export function toPosix(filePath) {
  return filePath.split(path.sep).join('/');
}

export function isHubRuleRelPath(relPath) {
  return toPosix(relPath).startsWith(`${HUB_SUBDIR_NAME}/`);
}

// Resolve a relative path safely inside a base root (prevents path traversal).
export function resolveInside(baseDir, relPath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relPath);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error(`Path "${relPath}" escapes root "${resolvedBase}"`);
  }
  return resolvedTarget;
}

// Find the repository root from a starting directory (nearest ancestor with `.rules` or `.git`, else startDir).
export function resolveRepoRoot(startDir = process.cwd()) {
  const absStart = path.resolve(startDir);
  let cur = absStart;
  for (;;) {
    if (fs.existsSync(path.join(cur, RULES_DIR_NAME, CONFIG_FILE_NAME))) return cur;
    if (fs.existsSync(path.join(cur, '.git'))) return cur;
    const parent = path.dirname(cur);
    if (parent === cur) return absStart;
    cur = parent;
  }
}

export function rulesDir(repoRoot) {
  return path.join(path.resolve(repoRoot), RULES_DIR_NAME);
}

export function configPath(repoRoot) {
  return path.join(rulesDir(repoRoot), CONFIG_FILE_NAME);
}

export function localConfigPath(repoRoot) {
  return path.join(rulesDir(repoRoot), LOCAL_CONFIG_FILE_NAME);
}

export function manifestPath(repoRoot) {
  return path.join(rulesDir(repoRoot), MANIFEST_FILE_NAME);
}

export function hubLockPath(repoRoot) {
  return path.join(rulesDir(repoRoot), HUB_LOCK_FILE_NAME);
}

export function isInitialized(repoRoot) {
  return fs.existsSync(configPath(repoRoot));
}

// Global home & harness directories (respecting env overrides for portability & isolated tests).
export function resolveGlobalHome(env = process.env) {
  if (env.RULEBOOK_HOME) return path.resolve(env.RULEBOOK_HOME);
  if (env.XDG_CONFIG_HOME) return path.join(path.resolve(env.XDG_CONFIG_HOME), 'rulebook');
  return path.join(os.homedir(), '.config', 'rulebook');
}

export function globalConfigPath(env = process.env) {
  return path.join(resolveGlobalHome(env), CONFIG_FILE_NAME);
}

export function globalRulesDir(env = process.env) {
  return path.join(resolveGlobalHome(env), 'rules');
}

export function globalManifestPath(env = process.env) {
  return path.join(resolveGlobalHome(env), MANIFEST_FILE_NAME);
}

export function globalHubLockPath(env = process.env) {
  return path.join(resolveGlobalHome(env), HUB_LOCK_FILE_NAME);
}

export function globalCacheDir(env = process.env) {
  return path.join(resolveGlobalHome(env), 'cache');
}

export function resolveHarnessHomes(env = process.env) {
  const home = os.homedir();
  return {
    claude: env.CLAUDE_CONFIG_DIR ? path.resolve(env.CLAUDE_CONFIG_DIR) : path.join(home, '.claude'),
    codex: env.CODEX_HOME ? path.resolve(env.CODEX_HOME) : path.join(home, '.codex'),
    antigravity: env.GEMINI_CONFIG_DIR
      ? path.resolve(env.GEMINI_CONFIG_DIR)
      : path.join(home, '.gemini', 'config'),
  };
}

export function normalizeHubSubscription(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const sub = {
    enabled: raw.enabled !== false,
  };
  if (raw.name) sub.name = String(raw.name);
  if (raw.remote) sub.remote = String(raw.remote);
  if (raw.path) sub.path = String(raw.path);
  if (raw.ref) sub.ref = String(raw.ref);
  sub.packs = Array.isArray(raw.packs) ? raw.packs.map(String) : [];
  sub.include = Array.isArray(raw.include) ? raw.include.map(String) : [];
  sub.exclude = Array.isArray(raw.exclude) ? raw.exclude.map(String) : [];
  return sub;
}

export function normalizeConfig(raw = {}) {
  const merged = {
    ...DEFAULT_CONFIG,
    ...raw,
    version: raw.version ?? 2,
    initialized: raw.initialized !== false,
    scope: raw.scope || 'project',
    budgets: {
      ...DEFAULT_BUDGETS,
      ...(raw.budgets && typeof raw.budgets === 'object' ? raw.budgets : {}),
    },
  };
  if (raw.hub !== undefined) {
    merged.hub = normalizeHubSubscription(raw.hub);
  }
  return merged;
}

export function validateConfig(cfg) {
  const errors = [];
  if (!cfg || typeof cfg !== 'object') {
    return ['Config must be a JSON object'];
  }
  if (![1, 2].includes(cfg.version)) {
    errors.push(`Unsupported config version "${cfg.version}" (expected 1 or 2)`);
  }
  if (!Array.isArray(cfg.harnesses) || cfg.harnesses.length === 0) {
    errors.push(`"harnesses" must be a non-empty array of: ${VALID_HARNESSES.join(', ')}`);
  } else {
    for (const h of cfg.harnesses) {
      if (!VALID_HARNESSES.includes(h)) {
        errors.push(`Unsupported harness "${h}" in config.json`);
      }
    }
  }
  if (!['generated', 'managed-section'].includes(cfg.agentsMdMode)) {
    errors.push(`Invalid agentsMdMode "${cfg.agentsMdMode}" (expected "generated" or "managed-section")`);
  }
  if (!['skill', 'index-only'].includes(cfg.claudeOnDemand)) {
    errors.push(`Invalid claudeOnDemand "${cfg.claudeOnDemand}" (expected "skill" or "index-only")`);
  }
  if (!['skill', 'index-only'].includes(cfg.claudeManual)) {
    errors.push(`Invalid claudeManual "${cfg.claudeManual}" (expected "skill" or "index-only")`);
  }
  if (typeof cfg.codexIndex !== 'boolean') {
    errors.push('"codexIndex" must be a boolean');
  }
  if (cfg.hub !== undefined) {
    if (!cfg.hub || typeof cfg.hub !== 'object') {
      errors.push('"hub" must be an object when present');
    } else if (cfg.hub.enabled !== false && !cfg.hub.name && !cfg.hub.path && !cfg.hub.remote) {
      errors.push('"hub" subscription requires at least one of "name", "path", or "remote"');
    }
  }
  return errors;
}

export function loadConfig(repoRoot) {
  const file = configPath(repoRoot);
  if (!fs.existsSync(file)) {
    return { exists: false, config: normalizeConfig({ initialized: false }), errors: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    const config = normalizeConfig(parsed);
    const errors = validateConfig(config);
    return { exists: true, config, errors };
  } catch (err) {
    return {
      exists: true,
      config: normalizeConfig({ initialized: false }),
      errors: [`Failed to parse ${RULES_DIR_NAME}/${CONFIG_FILE_NAME}: ${err.message}`],
    };
  }
}

export function saveProjectConfig(repoRoot, cfg) {
  const file = configPath(repoRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`, 'utf8');
}

export function ensureRulesGitignore(repoRoot) {
  const giFile = path.join(rulesDir(repoRoot), '.gitignore');
  if (!fs.existsSync(giFile)) {
    fs.mkdirSync(path.dirname(giFile), { recursive: true });
    fs.writeFileSync(giFile, `${LOCAL_CONFIG_FILE_NAME}\n`, 'utf8');
    return true;
  }
  const existing = fs.readFileSync(giFile, 'utf8');
  const lines = existing.split(/\r?\n/).map((l) => l.trim());
  if (!lines.includes(LOCAL_CONFIG_FILE_NAME)) {
    const next = `${existing.trimEnd()}\n${LOCAL_CONFIG_FILE_NAME}\n`;
    fs.writeFileSync(giFile, next, 'utf8');
    return true;
  }
  return false;
}

export function loadProjectLocalConfig(repoRoot) {
  const file = localConfigPath(repoRoot);
  if (!fs.existsSync(file)) return { exists: false, data: {} };
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { exists: true, data: data && typeof data === 'object' ? data : {} };
  } catch {
    return { exists: true, data: {} };
  }
}

export function saveProjectLocalConfig(repoRoot, data) {
  ensureRulesGitignore(repoRoot);
  const file = localConfigPath(repoRoot);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

export function normalizeGlobalConfig(raw = {}) {
  const rawGlobal = raw.global && typeof raw.global === 'object' ? raw.global : {};
  const globalSection = {
    ...DEFAULT_GLOBAL_CONFIG.global,
    ...rawGlobal,
    budgets: {
      ...DEFAULT_BUDGETS,
      ...(rawGlobal.budgets && typeof rawGlobal.budgets === 'object' ? rawGlobal.budgets : {}),
    },
  };
  if (rawGlobal.hub !== undefined) {
    globalSection.hub = normalizeHubSubscription(rawGlobal.hub);
  }
  return {
    version: raw.version ?? 2,
    initialized: Boolean(raw.initialized),
    ...(raw.initializedAt ? { initializedAt: raw.initializedAt } : {}),
    ...(raw.pluginVersion ? { pluginVersion: raw.pluginVersion } : {}),
    defaultHarnesses: Array.isArray(raw.defaultHarnesses)
      ? raw.defaultHarnesses.filter((h) => VALID_HARNESSES.includes(h))
      : [...DEFAULT_GLOBAL_CONFIG.defaultHarnesses],
    global: globalSection,
    hubs: raw.hubs && typeof raw.hubs === 'object' ? { ...raw.hubs } : {},
    defaultHub: raw.defaultHub ?? null,
  };
}

export function loadGlobalConfig(env = process.env) {
  const file = globalConfigPath(env);
  if (!fs.existsSync(file)) {
    return { exists: false, path: file, config: normalizeGlobalConfig({}), errors: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { exists: true, path: file, config: normalizeGlobalConfig(parsed), errors: [] };
  } catch (err) {
    return {
      exists: true,
      path: file,
      config: normalizeGlobalConfig({}),
      errors: [`Failed to parse ${file}: ${err.message}`],
    };
  }
}

export function saveGlobalConfig(cfg, env = process.env) {
  const file = globalConfigPath(env);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const normalized = normalizeGlobalConfig(cfg);
  fs.writeFileSync(file, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
  return file;
}

// Convert a canonical relative path (e.g. "frontend/react.md") to a flat, collision-free slug
// ("frontend--react") safe for Antigravity flat `.agents/rules/<slug>.md` and Claude skills.
export function slugFromRelPath(relPath) {
  const posix = toPosix(relPath).replace(/\.md$/i, '');
  const parts = posix
    .split('/')
    .filter(Boolean)
    .map((seg) =>
      seg
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .filter(Boolean);
  return parts.join('--');
}

// Normalize a user-provided rule name or relative path into a safe `.rules/`-relative `.md` path.
export function normalizeRuleRelPath(nameOrPath) {
  if (typeof nameOrPath !== 'string' || !nameOrPath.trim()) {
    throw new Error('Rule name must be a non-empty string');
  }
  let cleaned = toPosix(nameOrPath.trim()).replace(/^\/+/, '');
  if (cleaned.startsWith(`${RULES_DIR_NAME}/`)) {
    cleaned = cleaned.slice(RULES_DIR_NAME.length + 1);
  }
  if (!cleaned.endsWith('.md')) cleaned += '.md';

  const segments = cleaned.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..' || seg.startsWith('.')) {
      throw new Error(`Invalid rule path segment "${seg}" in "${nameOrPath}"`);
    }
  }
  if (cleaned.toLowerCase() === 'readme.md') {
    throw new Error('Rule path cannot be README.md');
  }
  return cleaned;
}

function walkMarkdownFiles(baseDir, currentDir = baseDir, acc = []) {
  if (!fs.existsSync(currentDir)) return acc;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkMarkdownFiles(baseDir, full, acc);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      if (currentDir === baseDir && entry.name.toLowerCase() === 'readme.md') continue;
      acc.push(toPosix(path.relative(baseDir, full)));
    }
  }
  return acc;
}

// Discover and parse all canonical rule files under any base rules directory.
export function loadCanonicalRulesFromDir(baseDir, sourcePrefix = RULES_DIR_NAME) {
  const relPaths = walkMarkdownFiles(baseDir);
  return relPaths.map((relPath) => {
    const absPath = path.join(baseDir, relPath);
    const raw = fs.readFileSync(absPath, 'utf8');
    const parsed = parseFrontmatter(raw);
    const slug = parsed.data.id || slugFromRelPath(relPath);
    return {
      relPath,
      sourcePath: `${sourcePrefix}/${relPath}`,
      absPath,
      slug,
      fromHub: isHubRuleRelPath(relPath),
      raw,
      bytes: Buffer.byteLength(raw, 'utf8'),
      lines: raw.split(/\r?\n/).length,
      hasFrontmatter: parsed.hasFrontmatter,
      hadBom: parsed.hadBom,
      parseErrors: parsed.errors,
      frontmatter: parsed.data,
      body: parsed.body.trim(),
    };
  });
}

// Discover and parse all canonical rule files under `<repoRoot>/.rules/` recursively.
export function loadCanonicalRules(repoRoot) {
  return loadCanonicalRulesFromDir(rulesDir(repoRoot), RULES_DIR_NAME);
}

export function readManifestAt(file) {
  if (!fs.existsSync(file)) return { version: 1, files: [] };
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      version: parsed.version ?? 1,
      files: Array.isArray(parsed.files) ? parsed.files.map(toPosix) : [],
    };
  } catch {
    return { version: 1, files: [] };
  }
}

export function readManifest(repoRoot) {
  return readManifestAt(manifestPath(repoRoot));
}

export function readHubLockAt(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}
