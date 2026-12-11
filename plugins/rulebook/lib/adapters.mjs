// Pluggable 6-harness adapter registry (claude, codex, antigravity, cursor, copilot, windsurf).
// Pure { fs, os, path } module so standalone embedded `.rules/sync.mjs` can bundle it cleanly.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serializeFrontmatter } from './frontmatter.mjs';
import { toAntigravityGlobs } from './globs.mjs';

function toPosixPath(p) {
  return String(p).split(path.sep).join('/');
}

function adapterTargetsHarness(rule, harness, enabledHarnesses) {
  const list = rule.frontmatter.harnesses ?? enabledHarnesses;
  return enabledHarnesses.includes(harness) && list.includes(harness);
}

function renderManagedOrGeneratedRoot(existingContent, inner, mode, sourceLabel, generatedBanner, renderManagedBlock) {
  if (mode === 'managed-section') {
    return renderManagedBlock(existingContent, inner, sourceLabel);
  }
  const lines = [generatedBanner(sourceLabel)];
  if (inner) lines.push('', inner);
  return `${lines.join('\n')}\n`;
}

export const EXTRA_ADAPTER_IDS = ['cursor', 'copilot', 'windsurf'];

// Compile project-scope projections for extra adapters (cursor, copilot, windsurf) cleanly alongside core 3.
export function compileExtraProjectAdapters({
  root,
  config,
  enabled,
  validRules,
  alwaysRules,
  projections,
  ruleProjections,
  generatedBanner,
  renderManagedBlock,
}) {
  // 1. Cursor (.cursor/rules/rulebook-<slug>.mdc)
  if (enabled.includes('cursor')) {
    for (const rule of validRules) {
      if (!adapterTargetsHarness(rule, 'cursor', enabled)) continue;
      const mode = rule.frontmatter.mode;
      const dest = `.cursor/rules/rulebook-${rule.slug}.mdc`;
      const fmData = {
        description: rule.frontmatter.description || `Canonical rule: ${rule.slug}`,
      };
      if (mode === 'always') {
        fmData.alwaysApply = true;
      } else if (mode === 'glob') {
        fmData.globs = (rule.frontmatter.paths || []).join(', ');
        fmData.alwaysApply = false;
      } else {
        fmData.alwaysApply = false;
      }
      const fm = serializeFrontmatter(fmData, {
        keyOrder: ['description', 'globs', 'alwaysApply'],
        alwaysQuoteKeys: new Set(['description', 'globs']),
      });
      projections.set(dest, {
        content: `${fm}${generatedBanner(rule.sourcePath)}\n\n${rule.body}\n`,
        sourcePath: rule.sourcePath,
        harness: 'cursor',
        mode,
      });
      ruleProjections.get(rule.relPath).push(dest);
    }
  }

  // 2. GitHub Copilot (.github/copilot-instructions.md + .github/instructions/rulebook-<slug>.instructions.md)
  if (enabled.includes('copilot')) {
    const copilotAlways = alwaysRules.filter((r) => adapterTargetsHarness(r, 'copilot', enabled));
    if (copilotAlways.length > 0) {
      const inner = copilotAlways.map((r) => r.body).filter(Boolean).join('\n\n').trim();
      const dest = '.github/copilot-instructions.md';
      const abs = path.join(root, dest);
      const existing = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
      projections.set(dest, {
        content: renderManagedOrGeneratedRoot(
          existing,
          inner,
          config.agentsMdMode,
          '.rules/',
          generatedBanner,
          renderManagedBlock,
        ),
        sourcePath: '.rules/',
        harness: 'copilot',
        mode: 'always',
      });
      for (const r of copilotAlways) ruleProjections.get(r.relPath).push(dest);
    }

    for (const rule of validRules) {
      if (rule.frontmatter.mode !== 'glob' || !adapterTargetsHarness(rule, 'copilot', enabled)) continue;
      const dest = `.github/instructions/rulebook-${rule.slug}.instructions.md`;
      const fm = serializeFrontmatter(
        {
          applyTo: (rule.frontmatter.paths || []).join(','),
          description: rule.frontmatter.description || `Apply to ${(rule.frontmatter.paths || []).join(', ')}`,
        },
        {
          keyOrder: ['applyTo', 'description'],
          alwaysQuoteKeys: new Set(['applyTo', 'description']),
        },
      );
      projections.set(dest, {
        content: `${fm}${generatedBanner(rule.sourcePath)}\n\n${rule.body}\n`,
        sourcePath: rule.sourcePath,
        harness: 'copilot',
        mode: 'glob',
      });
      ruleProjections.get(rule.relPath).push(dest);
    }
  }

  // 3. Windsurf (.windsurf/rules/rulebook-<slug>.md)
  if (enabled.includes('windsurf')) {
    for (const rule of validRules) {
      if (!adapterTargetsHarness(rule, 'windsurf', enabled)) continue;
      const mode = rule.frontmatter.mode;
      const dest = `.windsurf/rules/rulebook-${rule.slug}.md`;
      const fmData = {};
      if (mode === 'always') {
        fmData.trigger = 'always_on';
      } else if (mode === 'glob') {
        const converted = toAntigravityGlobs(rule.frontmatter.paths || []);
        fmData.trigger = 'glob';
        fmData.globs = converted.globsString;
      } else if (mode === 'on-demand') {
        fmData.trigger = 'model_decision';
      } else {
        fmData.trigger = 'manual';
      }
      if (rule.frontmatter.description) fmData.description = rule.frontmatter.description;
      const fm = serializeFrontmatter(fmData, {
        keyOrder: ['trigger', 'description', 'globs'],
        alwaysQuoteKeys: new Set(['description', 'globs']),
      });
      projections.set(dest, {
        content: `${fm}${generatedBanner(rule.sourcePath)}\n\n${rule.body}\n`,
        sourcePath: rule.sourcePath,
        harness: 'windsurf',
        mode,
      });
      ruleProjections.get(rule.relPath).push(dest);
    }
  }
}

// Compile global-scope projections for extra adapters (cursor, copilot, windsurf).
export function compileExtraGlobalAdapters({
  harnessHomes,
  rulesRoot,
  globalCfg,
  enabled,
  validRules,
  alwaysRules,
  projections,
  ruleProjections,
  generatedBanner,
  renderManagedBlock,
}) {
  const rootMode = globalCfg.rootFileMode || 'managed-section';

  // Cursor global rules (~/.cursor/rules/rulebook-<slug>.mdc)
  if (enabled.includes('cursor') && harnessHomes.cursor) {
    for (const rule of validRules) {
      if (!adapterTargetsHarness(rule, 'cursor', enabled)) continue;
      const mode = rule.frontmatter.mode;
      const dest = path.join(harnessHomes.cursor, 'rules', `rulebook-${rule.slug}.mdc`);
      const fmData = {
        description: rule.frontmatter.description || `Global rule: ${rule.slug}`,
        ...(mode === 'glob' ? { globs: (rule.frontmatter.paths || []).join(', ') } : {}),
        alwaysApply: mode === 'always',
      };
      const fm = serializeFrontmatter(fmData, {
        keyOrder: ['description', 'globs', 'alwaysApply'],
        alwaysQuoteKeys: new Set(['description', 'globs']),
      });
      projections.set(dest, {
        content: `${fm}${generatedBanner(rule.sourcePath)}\n\n${rule.body}\n`,
        sourcePath: rule.sourcePath,
        harness: 'cursor',
        mode,
        isRootManaged: false,
      });
      ruleProjections.get(rule.relPath).push(dest);
    }
  }

  // Copilot global instructions (~/.copilot/copilot-instructions.md)
  if (enabled.includes('copilot') && harnessHomes.copilot) {
    const copilotAlways = alwaysRules.filter((r) => adapterTargetsHarness(r, 'copilot', enabled));
    if (copilotAlways.length > 0) {
      const inner = copilotAlways.map((r) => r.body).filter(Boolean).join('\n\n').trim();
      const dest = path.join(harnessHomes.copilot, 'copilot-instructions.md');
      const existing = fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8') : null;
      projections.set(dest, {
        content: renderManagedOrGeneratedRoot(existing, inner, rootMode, rulesRoot, generatedBanner, renderManagedBlock),
        sourcePath: rulesRoot,
        harness: 'copilot',
        mode: 'always',
        isRootManaged: rootMode === 'managed-section',
      });
      for (const r of copilotAlways) ruleProjections.get(r.relPath).push(dest);
    }
  }

  // Windsurf global rules (~/.codeium/windsurf/memories/global_rules.md)
  if (enabled.includes('windsurf') && harnessHomes.windsurf) {
    const wsAlways = alwaysRules.filter((r) => adapterTargetsHarness(r, 'windsurf', enabled));
    if (wsAlways.length > 0) {
      const inner = wsAlways.map((r) => r.body).filter(Boolean).join('\n\n').trim();
      const dest = path.join(harnessHomes.windsurf, 'memories', 'global_rules.md');
      const existing = fs.existsSync(dest) ? fs.readFileSync(dest, 'utf8') : null;
      projections.set(dest, {
        content: renderManagedOrGeneratedRoot(existing, inner, rootMode, rulesRoot, generatedBanner, renderManagedBlock),
        sourcePath: rulesRoot,
        harness: 'windsurf',
        mode: 'always',
        isRootManaged: rootMode === 'managed-section',
      });
      for (const r of wsAlways) ruleProjections.get(r.relPath).push(dest);
    }
  }
}

// Identify whether an absolute or relative path belongs to a native harness rule/instruction/policy surface.
export function classifyHarnessFile(filePath, { repoRoot = null, harnessHomes = null, env = process.env } = {}) {
  const abs = path.resolve(filePath);
  const posixAbs = toPosixPath(abs);

  // Project-scope check
  if (repoRoot) {
    const absRepo = path.resolve(repoRoot);
    if (abs.startsWith(absRepo + path.sep)) {
      const rel = toPosixPath(path.relative(absRepo, abs));
      if (rel === 'CLAUDE.md' || rel === '.claude/CLAUDE.md') return { scope: 'project', harness: 'claude', kind: 'instruction', rel };
      if (rel.startsWith('.claude/rules/') && rel.endsWith('.md')) return { scope: 'project', harness: 'claude', kind: 'rule', rel };
      if (rel === 'AGENTS.md' || rel === 'AGENTS.override.md') return { scope: 'project', harness: 'shared', kind: 'instruction', rel };
      if (rel.startsWith('.codex/rules/') && rel.endsWith('.rules')) return { scope: 'project', harness: 'codex', kind: 'policy', rel };
      if (rel === 'GEMINI.md' || rel === '.agents/AGENTS.md' || rel === '.agents/GEMINI.md') return { scope: 'project', harness: 'antigravity', kind: 'instruction', rel };
      if (rel.startsWith('.agents/rules/') && rel.endsWith('.md')) return { scope: 'project', harness: 'antigravity', kind: 'rule', rel };
      if (rel === '.cursorrules' || (rel.startsWith('.cursor/rules/') && rel.endsWith('.mdc'))) return { scope: 'project', harness: 'cursor', kind: rel === '.cursorrules' ? 'instruction' : 'rule', rel };
      if (rel === '.github/copilot-instructions.md') return { scope: 'project', harness: 'copilot', kind: 'instruction', rel };
      if (rel.startsWith('.github/instructions/') && rel.endsWith('.instructions.md')) return { scope: 'project', harness: 'copilot', kind: 'rule', rel };
      if (rel === '.windsurfrules' || (rel.startsWith('.windsurf/rules/') && rel.endsWith('.md'))) return { scope: 'project', harness: 'windsurf', kind: rel === '.windsurfrules' ? 'instruction' : 'rule', rel };
    }
  }

  // Global-scope check
  const home = path.resolve(env.HOME || env.USERPROFILE || os.homedir());
  const homes = harnessHomes || {
    claude: path.resolve(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude')),
    codex: path.resolve(env.CODEX_HOME || path.join(home, '.codex')),
    antigravity: path.resolve(env.GEMINI_CONFIG_DIR || path.join(home, '.gemini', 'config')),
    cursor: path.resolve(env.CURSOR_CONFIG_DIR || path.join(home, '.cursor')),
    copilot: path.resolve(env.COPILOT_CONFIG_DIR || path.join(home, '.copilot')),
    windsurf: path.resolve(env.WINDSURF_CONFIG_DIR || path.join(home, '.codeium', 'windsurf')),
  };

  const under = (base, relCheck) => {
    const absBase = path.resolve(base);
    if (!abs.startsWith(absBase + path.sep)) return null;
    const rel = toPosixPath(path.relative(absBase, abs));
    return relCheck(rel) ? rel : null;
  };

  let r;
  if ((r = under(homes.claude, (rel) => rel === 'CLAUDE.md'))) return { scope: 'global', harness: 'claude', kind: 'instruction', rel: r };
  if ((r = under(homes.claude, (rel) => rel.startsWith('rules/') && rel.endsWith('.md')))) return { scope: 'global', harness: 'claude', kind: 'rule', rel: r };
  if ((r = under(homes.codex, (rel) => rel === 'AGENTS.md' || rel === 'AGENTS.override.md'))) return { scope: 'global', harness: 'codex', kind: 'instruction', rel: r };
  if ((r = under(homes.codex, (rel) => rel.startsWith('rules/') && rel.endsWith('.rules')))) return { scope: 'global', harness: 'codex', kind: 'policy', rel: r };
  if ((r = under(homes.antigravity, (rel) => rel === 'AGENTS.md' || rel === 'GEMINI.md'))) return { scope: 'global', harness: 'antigravity', kind: 'instruction', rel: r };
  if ((r = under(homes.antigravity, (rel) => rel.startsWith('rules/') && rel.endsWith('.md')))) return { scope: 'global', harness: 'antigravity', kind: 'rule', rel: r };
  if (posixAbs === toPosixPath(path.join(home, '.gemini', 'AGENTS.md')) || posixAbs === toPosixPath(path.join(home, '.gemini', 'GEMINI.md'))) {
    return { scope: 'global', harness: 'antigravity', kind: 'instruction', rel: path.basename(abs) };
  }
  if ((r = under(homes.cursor, (rel) => rel.startsWith('rules/') && rel.endsWith('.mdc')))) return { scope: 'global', harness: 'cursor', kind: 'rule', rel: r };
  if ((r = under(homes.copilot, (rel) => rel === 'copilot-instructions.md'))) return { scope: 'global', harness: 'copilot', kind: 'instruction', rel: r };
  if ((r = under(homes.windsurf, (rel) => rel === 'memories/global_rules.md'))) return { scope: 'global', harness: 'windsurf', kind: 'instruction', rel: r };

  return null;
}
