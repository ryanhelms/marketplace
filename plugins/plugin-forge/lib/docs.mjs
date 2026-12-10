// Canonical OKF 0.2 documentation initializer and validator for plugin-forge.
// Zero external runtime dependencies: delegates to @ryanhelms/docs/check when site/node_modules
// is installed and provides a deterministic stdlib fallback before npm install.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { resolveSiteDir } from './deploy.mjs';

const STANDARD_ROOT_MD = new Set([
  'README.md',
  'CHANGELOG.md',
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'LICENSE.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CODE_OF_CONDUCT.md',
  'SOURCE.md',
]);

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.rules',
  '.claude',
  '.agents',
  '.codex',
  '.cursor',
  '.github',
  '.wrangler',
  'evals',
  'test',
  'tests',
  'fixtures',
  'site',
  'sites',
  'templates',
  'skills',
  'commands',
  'references',
  'knowledge',
  'agents',
  'hooks',
  'scripts',
]);

function toDisplayName(slug) {
  return String(slug || 'plugin')
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export function initDocs({
  repoDir,
  name,
  displayName,
  description,
  customDomain,
  docsRoot = 'docs',
  overwrite = false,
  dryRun = false,
} = {}) {
  const absRepo = path.resolve(repoDir || process.cwd());
  const manifest = readJsonSafe(path.join(absRepo, '.claude-plugin', 'plugin.json')) || {};
  const pkg = readJsonSafe(path.join(absRepo, 'package.json')) || {};
  const siteCfg = readJsonSafe(path.join(absRepo, 'site', 'plugin.site.json')) || {};

  const slug = name || manifest.name || siteCfg.name || pkg.name || path.basename(absRepo);
  const title = displayName || manifest.displayName || siteCfg.displayName || toDisplayName(slug);
  const desc =
    description ||
    manifest.description ||
    siteCfg.summary ||
    pkg.description ||
    `Documentation for the ${title} marketplace plugin.`;
  const domain = customDomain || siteCfg.customDomain || `${slug}.helms.ai`;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const isoNow = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const stale = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10) + 'T00:00:00Z';

  const absDocs = path.resolve(absRepo, docsRoot);
  const files = [
    {
      rel: 'index.md',
      content: `---
okf_version: "0.2"
---

# ${title} Documentation

## Guides

- [Getting Started](getting-started/index.md) — Overview and installation for ${title}
`,
    },
    {
      rel: 'log.md',
      content: `# Documentation Log

## ${today}

- Initialized canonical OKF 0.2 documentation bundle for \`${slug}\`.
`,
    },
    {
      rel: 'getting-started/index.md',
      content: `# Getting Started

## Guides

- [Overview](overview.md) — What ${title} provides and how it fits into the Helms marketplace
- [Installation](installation.md) — Installing ${title} across Claude Code, Codex, and Antigravity
`,
    },
    {
      rel: 'getting-started/overview.md',
      content: `---
type: Overview
title: ${title} Overview
description: ${desc}
status: stable
tags: [overview, ${slug}, okf]
generated:
  by: plugin-forge/0.4.0
  at: "${isoNow}"
stale_after: "${stale}"
---

# ${title} Overview

${desc}

## Documentation Portal

This documentation bundle is authored in canonical **OKF 0.2** under \`${docsRoot}/\` and published with an interactive knowledge graph, weighted BM25 search, SHA-256 content digests, and \`/llms.txt\` agent endpoints at \`https://${domain}/docs\`.

## Next Steps

- Follow [Installation](installation.md) to install \`${slug}\` in your agent harness.
`,
    },
    {
      rel: 'getting-started/installation.md',
      content: `---
type: Guide
title: Installation
description: Install ${title} across Claude Code, OpenAI Codex, and Google Antigravity.
status: stable
tags: [installation, quickstart, ${slug}]
generated:
  by: plugin-forge/0.4.0
  at: "${isoNow}"
stale_after: "${stale}"
---

# Installation

## Claude Code

\`\`\`bash
/plugin install ${slug} --marketplace ryanhelms/marketplace
\`\`\`

Or via CLI:

\`\`\`bash
claude plugin marketplace add ryanhelms/marketplace
claude plugin install ${slug}@ryanhelms
\`\`\`

## OpenAI Codex

\`\`\`bash
codex plugin marketplace add https://github.com/ryanhelms/marketplace
\`\`\`

## Google Antigravity

Copy the vendored \`plugins/${slug}\` directory into \`~/.gemini/config/plugins/${slug}\`.

Return to [${title} Overview](overview.md).
`,
    },
  ];

  const written = [];
  const skipped = [];
  for (const f of files) {
    const target = path.join(absDocs, ...f.rel.split('/'));
    if (!overwrite && fs.existsSync(target)) {
      skipped.push(path.relative(absRepo, target));
      continue;
    }
    written.push(path.relative(absRepo, target));
    if (!dryRun) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, f.content, 'utf8');
    }
  }

  return {
    ok: true,
    dryRun,
    repoDir: absRepo,
    docsRoot,
    written,
    skipped,
  };
}

function fallbackCheckDocs(absRepo, docsRoot = 'docs') {
  const errors = [];
  const warnings = [];
  const absDocs = path.resolve(absRepo, docsRoot);
  if (!fs.existsSync(absDocs)) {
    errors.push(`Missing canonical OKF 0.2 docs directory: ${docsRoot}/`);
  } else {
    const rootIndex = path.join(absDocs, 'index.md');
    if (!fs.existsSync(rootIndex)) {
      errors.push(`Missing ${docsRoot}/index.md with okf_version: "0.2"`);
    } else {
      const raw = fs.readFileSync(rootIndex, 'utf8');
      if (!/okf_version:\s*["']0\.2["']/.test(raw)) {
        errors.push(`${docsRoot}/index.md must declare okf_version: "0.2"`);
      }
    }
  }

  // Basic loose-doc check at repo root
  const looseFiles = [];
  for (const ent of fs.readdirSync(absRepo, { withFileTypes: true })) {
    if (ent.isFile() && ent.name.endsWith('.md') && !STANDARD_ROOT_MD.has(ent.name)) {
      looseFiles.push(ent.name);
      errors.push(`[docs-hygiene] Loose documentation file at repo root: "${ent.name}". Move into ${docsRoot}/.`);
    }
  }
  return {
    ok: errors.length === 0,
    engine: 'fallback',
    errors,
    warnings,
    looseFiles,
  };
}

export function checkDocs({ repoDir, docsRoot } = {}) {
  const absRepo = path.resolve(repoDir || process.cwd());
  const siteDir = resolveSiteDir(absRepo);
  const deployCfg = siteDir ? readJsonSafe(path.join(siteDir, 'deploy.config.json')) : null;
  const resolvedRoot = docsRoot || deployCfg?.docs?.root || 'docs';

  const checkCandidates = [
    siteDir && path.join(siteDir, 'node_modules', '@ryanhelms', 'docs', 'node', 'check.mjs'),
    path.join(absRepo, 'node_modules', '@ryanhelms', 'docs', 'node', 'check.mjs'),
  ].filter(Boolean);
  const checkModPath = checkCandidates.find((p) => fs.existsSync(p));

  if (checkModPath && siteDir) {
    const script = [
      'const { checkDocsSite } = await import(process.argv[1]);',
      'const res = await checkDocsSite(JSON.parse(process.argv[2]));',
      'process.stdout.write(JSON.stringify(res));',
    ].join(' ');
    const stdout = execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        script,
        pathToFileURL(checkModPath).href,
        JSON.stringify({ siteDir, repoRoot: absRepo, deployConfig: deployCfg || undefined }),
      ],
      { cwd: absRepo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return { engine: '@ryanhelms/docs/check', ...JSON.parse(stdout) };
  }

  return fallbackCheckDocs(absRepo, resolvedRoot);
}
