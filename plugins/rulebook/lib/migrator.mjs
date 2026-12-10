// Brownfield migrator: discovers existing Claude Code, Codex, Antigravity, and Cursor
// rules and imports them cleanly into `.rules/`, leaving `.codex/rules/*.rules` untouched.

import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter, serializeFrontmatter } from './frontmatter.mjs';
import { fromCommaGlobs } from './globs.mjs';
import { GENERATED_PREFIX, applySync } from './compiler.mjs';
import {
  CONFIG_FILE_NAME,
  DEFAULT_CONFIG,
  RULES_DIR_NAME,
  configPath,
  normalizeConfig,
  resolveInside,
  rulesDir,
  slugFromRelPath,
  toPosix,
} from './config.mjs';

function walkDir(dir, extensions, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(full, extensions, acc);
    } else if (entry.isFile()) {
      const lower = entry.name.toLowerCase();
      if (extensions.some((ext) => lower.endsWith(ext))) {
        acc.push(full);
      }
    }
  }
  return acc;
}

function uniqueTargetRel(baseRel, usedTargets) {
  let candidate = toPosix(baseRel);
  if (!usedTargets.has(candidate)) {
    usedTargets.add(candidate);
    return candidate;
  }
  const ext = path.extname(candidate);
  const stem = candidate.slice(0, -ext.length);
  let idx = 2;
  while (usedTargets.has(`${stem}-${idx}${ext}`)) idx += 1;
  candidate = `${stem}-${idx}${ext}`;
  usedTargets.add(candidate);
  return candidate;
}

function inferDescription(body, fallbackLabel) {
  const heading = body.match(/^#\s+(.+)$/m);
  if (heading) return heading[1].trim();
  const firstLine = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l && !l.startsWith('<!--'));
  if (firstLine) return firstLine.slice(0, 140);
  return `Migrated rules from ${fallbackLabel}`;
}

/**
 * Discover existing harness-specific rule files and build a deterministic migration plan.
 */
export function scanLegacyRules(repoRoot) {
  const root = path.resolve(repoRoot);
  const items = [];
  const preserved = [];
  const skipped = [];
  const usedTargets = new Set();

  // Reserve any existing canonical rules so migration never clobbers them
  if (fs.existsSync(rulesDir(root))) {
    for (const full of walkDir(rulesDir(root), ['.md'])) {
      usedTargets.add(toPosix(path.relative(rulesDir(root), full)));
    }
  }

  // 1. Standalone root files: AGENTS.md, CLAUDE.md, .claude/CLAUDE.md, GEMINI.md
  const rootCandidates = [
    { rel: 'AGENTS.md', sourceHarness: 'shared', target: 'core.md', priority: 10 },
    { rel: 'CLAUDE.md', sourceHarness: 'claude', target: 'claude-core.md', priority: 20 },
    { rel: '.claude/CLAUDE.md', sourceHarness: 'claude', target: 'claude-core.md', priority: 25 },
    { rel: 'GEMINI.md', sourceHarness: 'antigravity', target: 'gemini-core.md', priority: 30 },
  ];

  let hasCore = usedTargets.has('core.md');
  for (const cand of rootCandidates) {
    const abs = path.join(root, cand.rel);
    if (!fs.existsSync(abs)) continue;
    const stat = fs.lstatSync(abs);
    if (stat.isSymbolicLink()) {
      skipped.push({ source: cand.rel, reason: 'symlink (avoid duplicating target)' });
      continue;
    }
    const raw = fs.readFileSync(abs, 'utf8');
    if (raw.includes(GENERATED_PREFIX)) {
      skipped.push({ source: cand.rel, reason: 'already managed by rulebook' });
      continue;
    }
    if (cand.rel === 'CLAUDE.md' && raw.trim() === '@AGENTS.md') {
      skipped.push({ source: cand.rel, reason: 'already an @AGENTS.md shim' });
      continue;
    }
    const parsed = parseFrontmatter(raw);
    const body = parsed.body.trim();
    if (!body) {
      skipped.push({ source: cand.rel, reason: 'empty file' });
      continue;
    }

    const desiredTarget = !hasCore ? 'core.md' : cand.target;
    if (desiredTarget === 'core.md') hasCore = true;
    const targetRel = uniqueTargetRel(desiredTarget, usedTargets);

    items.push({
      source: cand.rel,
      sourceHarness: cand.sourceHarness,
      targetRel,
      targetPath: `${RULES_DIR_NAME}/${targetRel}`,
      frontmatter: {
        description: parsed.data.description || inferDescription(body, cand.rel),
        mode: 'always',
        priority: cand.priority,
      },
      body,
      supersededOnSync: cand.rel === 'AGENTS.md' || cand.rel === 'CLAUDE.md',
    });
  }

  // 2. .claude/rules/**/*.md
  const claudeDir = path.join(root, '.claude', 'rules');
  for (const full of walkDir(claudeDir, ['.md'])) {
    const relFromRepo = toPosix(path.relative(root, full));
    const raw = fs.readFileSync(full, 'utf8');
    if (raw.includes(GENERATED_PREFIX)) {
      skipped.push({ source: relFromRepo, reason: 'already managed by rulebook' });
      continue;
    }
    const parsed = parseFrontmatter(raw);
    const body = parsed.body.trim();
    if (!body) {
      skipped.push({ source: relFromRepo, reason: 'empty file' });
      continue;
    }

    const relInside = toPosix(path.relative(claudeDir, full));
    const rawPaths = parsed.data.paths;
    const paths = rawPaths
      ? (Array.isArray(rawPaths) ? rawPaths.map(String) : fromCommaGlobs(rawPaths))
      : [];
    const mode = paths.length > 0 ? 'glob' : 'always';
    const targetRel = uniqueTargetRel(relInside, usedTargets);
    const fm = {
      description: parsed.data.description || inferDescription(body, relFromRepo),
      mode,
    };
    if (mode === 'glob') fm.paths = paths;

    items.push({
      source: relFromRepo,
      sourceHarness: 'claude',
      targetRel,
      targetPath: `${RULES_DIR_NAME}/${targetRel}`,
      frontmatter: fm,
      body,
      supersededOnSync: true,
    });
  }

  // 3. .agents/rules/**/*.md
  const agDir = path.join(root, '.agents', 'rules');
  for (const full of walkDir(agDir, ['.md'])) {
    const relFromRepo = toPosix(path.relative(root, full));
    if (path.basename(full).toLowerCase() === 'readme.md') continue;
    const raw = fs.readFileSync(full, 'utf8');
    if (raw.includes(GENERATED_PREFIX)) {
      skipped.push({ source: relFromRepo, reason: 'already managed by rulebook' });
      continue;
    }
    const parsed = parseFrontmatter(raw);
    const body = parsed.body.trim();
    if (!body) {
      skipped.push({ source: relFromRepo, reason: 'empty file' });
      continue;
    }

    const relInside = toPosix(path.relative(agDir, full));
    const trigger = parsed.data.trigger;
    let mode = 'always';
    let paths = [];
    if (trigger === 'glob') {
      mode = 'glob';
      paths = fromCommaGlobs(parsed.data.globs ?? parsed.data.glob, { stripLeadingGlobstar: true });
    } else if (trigger === 'model_decision') {
      mode = 'on-demand';
    } else if (trigger === 'manual') {
      mode = 'manual';
    }

    if (mode === 'glob' && paths.length === 0) {
      mode = 'on-demand';
    }

    const targetRel = uniqueTargetRel(relInside, usedTargets);
    const fm = {
      description: parsed.data.description || inferDescription(body, relFromRepo),
      mode,
    };
    if (mode === 'glob') fm.paths = paths;

    items.push({
      source: relFromRepo,
      sourceHarness: 'antigravity',
      targetRel,
      targetPath: `${RULES_DIR_NAME}/${targetRel}`,
      frontmatter: fm,
      body,
      supersededOnSync: true,
    });
  }

  // 4. .cursor/rules/**/*.mdc
  const cursorDir = path.join(root, '.cursor', 'rules');
  for (const full of walkDir(cursorDir, ['.mdc'])) {
    const relFromRepo = toPosix(path.relative(root, full));
    const raw = fs.readFileSync(full, 'utf8');
    const parsed = parseFrontmatter(raw);
    const body = parsed.body.trim();
    if (!body) {
      skipped.push({ source: relFromRepo, reason: 'empty file' });
      continue;
    }

    const paths = fromCommaGlobs(parsed.data.globs, { stripLeadingGlobstar: true });
    let mode = 'manual';
    if (parsed.data.alwaysApply === true) mode = 'always';
    else if (paths.length > 0) mode = 'glob';
    else if (String(parsed.data.description || '').trim()) mode = 'on-demand';

    const stem = slugFromRelPath(toPosix(path.relative(cursorDir, full)).replace(/\.mdc$/i, ''));
    const targetRel = uniqueTargetRel(`${stem}.md`, usedTargets);
    const fm = {
      description: parsed.data.description || inferDescription(body, relFromRepo),
      mode,
    };
    if (mode === 'glob') fm.paths = paths;

    items.push({
      source: relFromRepo,
      sourceHarness: 'cursor',
      targetRel,
      targetPath: `${RULES_DIR_NAME}/${targetRel}`,
      frontmatter: fm,
      body,
      supersededOnSync: false,
    });
  }

  // 5. Explicitly preserve local & execpolicy files (never migrate as markdown prompt rules)
  if (fs.existsSync(path.join(root, 'CLAUDE.local.md'))) {
    preserved.push({
      path: 'CLAUDE.local.md',
      kind: 'claude-local',
      reason: 'Personal gitignored Claude Code instructions (preserved untouched)',
    });
  }
  const codexRulesDir = path.join(root, '.codex', 'rules');
  for (const full of walkDir(codexRulesDir, ['.rules'])) {
    preserved.push({
      path: toPosix(path.relative(root, full)),
      kind: 'codex-execpolicy',
      reason: 'Starlark command execution policy (not Markdown prompt rules; preserved untouched)',
    });
  }

  return {
    repoRoot: root,
    items,
    preserved,
    skipped,
  };
}

/**
 * Preview or execute migration of legacy harness rules into canonical `.rules/`.
 */
export function migrateRepo(
  repoRoot,
  {
    dryRun = true,
    harnesses = DEFAULT_CONFIG.harnesses,
    removeLegacy = false,
  } = {},
) {
  const root = path.resolve(repoRoot);
  const scan = scanLegacyRules(root);

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      repoRoot: root,
      planned: scan.items.map((item) => ({
        source: item.source,
        sourceHarness: item.sourceHarness,
        targetPath: item.targetPath,
        mode: item.frontmatter.mode,
        paths: item.frontmatter.paths ?? [],
        description: item.frontmatter.description,
      })),
      preserved: scan.preserved,
      skipped: scan.skipped,
    };
  }

  const baseDir = rulesDir(root);
  fs.mkdirSync(baseDir, { recursive: true });
  const cfgFile = configPath(root);
  if (!fs.existsSync(cfgFile)) {
    const cfg = normalizeConfig({ harnesses });
    fs.writeFileSync(cfgFile, `${JSON.stringify(cfg, null, 2)}\n`, 'utf8');
  }

  const migrated = [];
  const removedLegacy = [];

  for (const item of scan.items) {
    const destAbs = resolveInside(baseDir, item.targetRel);
    fs.mkdirSync(path.dirname(destAbs), { recursive: true });
    const fm = serializeFrontmatter(item.frontmatter, {
      keyOrder: ['id', 'description', 'mode', 'paths', 'harnesses', 'priority'],
      alwaysQuoteKeys: new Set(['description', 'paths']),
    });
    fs.writeFileSync(destAbs, `${fm}\n${item.body}\n`, 'utf8');
    migrated.push({
      source: item.source,
      targetPath: item.targetPath,
      mode: item.frontmatter.mode,
    });

    // Remove legacy .claude/rules or .agents/rules source files that have been imported
    // so they don't linger unmanaged or conflict with sync projections.
    const shouldDelete =
      (item.supersededOnSync && item.source !== 'AGENTS.md' && item.source !== 'CLAUDE.md') ||
      (removeLegacy && !['AGENTS.md', 'CLAUDE.md'].includes(item.source));
    if (shouldDelete) {
      const srcAbs = resolveInside(root, item.source);
      if (fs.existsSync(srcAbs)) {
        fs.unlinkSync(srcAbs);
        removedLegacy.push(item.source);
      }
    }
  }

  // Force-sync AGENTS.md and CLAUDE.md when we just migrated them into .rules/
  const migratedRoot = scan.items.some((i) => i.source === 'AGENTS.md' || i.source === 'CLAUDE.md');
  const sync = applySync(root, { check: false, force: migratedRoot });

  return {
    ok: sync.ok,
    dryRun: false,
    repoRoot: root,
    migrated,
    removedLegacy,
    preserved: scan.preserved,
    skipped: scan.skipped,
    sync,
  };
}
