// Scaffolding engine for multi-harness marketplace plugins, self-contained React+Vite
// Cloudflare static websites, local GitHub Actions workflows, pre-commit hooks, and shared plugin-site-rulebook-hub sync.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configureRepoDeploy } from './deploy.mjs';
import { initDocs } from './docs.mjs';
import { RulebookEnginePort } from './spi-port.mjs';

export const PLUGIN_ROOT = fileURLToPath(new URL('..', import.meta.url));
export const BUNDLED_SITE_TEMPLATE = path.join(PLUGIN_ROOT, 'templates', 'site');
export const DEFAULT_MARKETPLACE = 'ryanhelms/marketplace';
export const DEFAULT_MARKETPLACE_ALIAS = 'ryanhelms';
export const DEFAULT_RULEBOOK_HUB = 'plugin-site-rulebook-hub';
export const DEFAULT_RULEBOOK_REMOTE = 'https://github.com/ryanhelms/plugin-site-rulebook-hub.git';

function sanitizeSlug(name) {
  const clean = String(name ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!clean) throw new Error('Plugin name must be lowercase kebab-case (a-z, 0-9, -)');
  return clean;
}

function toDisplayName(slug) {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function writeText(filePath, content, dryRun, written) {
  written.push(filePath);
  if (dryRun) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function writeJson(filePath, data, dryRun, written) {
  writeText(filePath, `${JSON.stringify(data, null, 2)}\n`, dryRun, written);
}

function copyDirFiltered(srcDir, dstDir, dryRun, written, overwrite = false, skipNames = new Set()) {
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (skipNames.has(ent.name)) continue;
    const src = path.join(srcDir, ent.name);
    const dst = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      copyDirFiltered(src, dst, dryRun, written, overwrite);
    } else if (ent.isFile()) {
      if (!overwrite && fs.existsSync(dst)) continue;
      written.push(dst);
      if (!dryRun) {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
      }
    }
  }
}

export function findBinaryOnPath(binaryName, env = process.env) {
  const rawPath = String(env.PATH || '');
  if (!rawPath) return null;
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';') : [''];
  for (const dir of rawPath.split(path.delimiter).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = path.join(dir, `${binaryName}${ext}`);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        if (fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // continue scanning PATH
      }
    }
  }
  return null;
}

export function runRulebookCliFallback(args, { cwd = process.cwd(), env = process.env, timeoutMs = 10000 } = {}) {
  const onPath = findBinaryOnPath('rulebook', env);
  if (onPath) {
    const out = spawnSync(onPath, args, { cwd, env, encoding: 'utf8', timeout: timeoutMs, shell: false });
    return { invoked: true, runner: onPath, ...out };
  }
  const localBin = path.join(path.resolve(cwd), 'node_modules', '.bin', process.platform === 'win32' ? 'rulebook.cmd' : 'rulebook');
  if (fs.existsSync(localBin)) {
    const out = spawnSync(localBin, args, { cwd, env, encoding: 'utf8', timeout: timeoutMs, shell: false });
    return { invoked: true, runner: localBin, ...out };
  }
  if (env.PLUGIN_FORGE_DISABLE_NPX_FALLBACK !== '1') {
    const npxBin = findBinaryOnPath('npx', env);
    if (npxBin) {
      const out = spawnSync(npxBin, ['--no-install', 'rulebook', ...args], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: timeoutMs,
        shell: false,
      });
      if (!out.error && out.status === 0) {
        return { invoked: true, runner: 'npx --no-install rulebook', ...out };
      }
      const combined = `${out.stderr || ''}\n${out.stdout || ''}`;
      if (/npx canceled|could not determine executable|not found/i.test(combined)) {
        return { invoked: false, runner: null, status: out.status, stdout: out.stdout, stderr: out.stderr };
      }
      return { invoked: true, runner: 'npx --no-install rulebook', ...out };
    }
  }
  return { invoked: false, runner: null, status: null, stdout: '', stderr: '' };
}

function discoverPluginCapabilities(repoDir) {
  const caps = [];
  const skillsDir = path.join(repoDir, 'skills');
  if (fs.existsSync(skillsDir)) {
    for (const ent of fs.readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!ent.isDirectory()) continue;
      const skillMd = path.join(skillsDir, ent.name, 'SKILL.md');
      if (!fs.existsSync(skillMd)) continue;
      const raw = fs.readFileSync(skillMd, 'utf8');
      const descMatch = raw.match(/^description:\s*["']?([^\n"']+)["']?/m);
      caps.push({
        kind: 'skill',
        name: ent.name,
        summary: (descMatch?.[1] || `Skill ${ent.name}`).slice(0, 110),
      });
    }
  }

  const commandsDir = path.join(repoDir, 'commands');
  if (fs.existsSync(commandsDir)) {
    for (const ent of fs.readdirSync(commandsDir).filter((f) => f.endsWith('.md')).sort()) {
      const raw = fs.readFileSync(path.join(commandsDir, ent), 'utf8');
      const descMatch = raw.match(/^description:\s*["']?([^\n"']+)["']?/m);
      caps.push({
        kind: 'command',
        name: `/${ent.replace(/\.md$/, '')}`,
        summary: (descMatch?.[1] || `Slash command /${ent.replace(/\.md$/, '')}`).slice(0, 110),
      });
    }
  }

  const mcpFile = path.join(repoDir, '.mcp.json');
  if (fs.existsSync(mcpFile)) {
    try {
      const mcp = JSON.parse(fs.readFileSync(mcpFile, 'utf8'));
      for (const serverName of Object.keys(mcp.mcpServers ?? {})) {
        caps.push({
          kind: 'mcp',
          name: serverName,
          summary: `Stdio MCP server exposing ${serverName} tools and automation.`,
        });
      }
    } catch {
      // ignore invalid json
    }
  }

  if (caps.length === 0) {
    caps.push({
      kind: 'plugin',
      name: path.basename(repoDir),
      summary: 'Multi-harness plugin published to ryanhelms/marketplace.',
    });
  }
  return caps;
}

function renderVendorWorkflow() {
  return `# Vendors this plugin into ryanhelms/marketplace when .claude-plugin/plugin.json version changes.
# Needs the APP_PRIVATE_KEY secret (marketplace-vendoring GitHub App).
name: vendor

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  packages: read

jobs:
  vendor:
    uses: ryanhelms/marketplace/.github/workflows/vendor.yml@main
    with:
      plugin-path: .
    secrets:
      app-private-key: \${{ secrets.APP_PRIVATE_KEY }}
`;
}

function renderDependabotYml({ withSite }) {
  const siteBlock = withSite
    ? `  - package-ecosystem: npm
    directory: /site
    registries:
      - github-packages
    schedule:
      interval: daily
    groups:
      ryanhelms-packages:
        patterns:
          - "@ryanhelms/*"
    commit-message:
      prefix: "chore(deps)"
`
    : '';
  return `version: 2
registries:
  github-packages:
    type: npm-registry
    url: https://npm.pkg.github.com
    replaces-base: false
    token: \${{secrets.PACKAGES_READ_TOKEN}}
updates:
  - package-ecosystem: npm
    directory: /
    registries:
      - github-packages
    schedule:
      interval: daily
    groups:
      ryanhelms-packages:
        patterns:
          - "@ryanhelms/*"
    commit-message:
      prefix: "chore(deps)"
${siteBlock}`;
}

function renderCiWorkflow({ withSite }) {
  const validateDeployStep = withSite
    ? `      - name: Validate local deployment configuration
        run: node site/scripts/validate-deploy-config.mjs --site-dir site
`
    : '';
  return `name: ci

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read
  packages: read

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true

jobs:
  plugin:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: "24"
      - name: Manifest versions agree
        run: |
          node -e '
            const fs = require("node:fs");
            const files = [
              ".claude-plugin/plugin.json",
              ".codex-plugin/plugin.json",
              ".antigravity-plugin/plugin.json",
              "package.json",
              "site/package.json",
              "site/plugin.site.json",
            ].filter((f) => fs.existsSync(f));
            const versions = new Map(files.map((f) => [f, JSON.parse(fs.readFileSync(f, "utf8")).version]));
            const unique = new Set(versions.values());
            if (unique.size !== 1 || unique.has(undefined)) {
              console.error("Manifest versions disagree:", Object.fromEntries(versions));
              process.exit(1);
            }
          '
      - name: Check rulebook projections
        run: |
          if [ -f .rules/sync.mjs ]; then node .rules/sync.mjs --check; fi
${validateDeployStep}      - run: npm test --if-present
      - run: npm install -g @anthropic-ai/claude-code@2.1.339
      - name: Strict-validate vendor.json output
        run: |
          node -e '
            const fs = require("node:fs");
            const os = require("node:os");
            const path = require("node:path");
            const { execFileSync } = require("node:child_process");
            const v = JSON.parse(fs.readFileSync("vendor.json", "utf8"));
            const stage = fs.mkdtempSync(path.join(os.tmpdir(), "plugin-validate-"));
            try {
              for (const rel of v.output || []) {
                if (fs.existsSync(rel)) fs.cpSync(rel, path.join(stage, rel), { recursive: true });
              }
              execFileSync("claude", ["plugin", "validate", "--strict", stage], { stdio: "inherit" });
            } finally {
              fs.rmSync(stage, { recursive: true, force: true });
            }
          '
`;
}

function writePortableRulebookV3Config(absRepo, pack) {
  const configPath = path.join(absRepo, '.rules', 'config.json');
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(
    configPath,
    `${JSON.stringify(
      {
        version: 3,
        initialized: true,
        scope: 'project',
        harnesses: ['claude', 'codex', 'antigravity'],
        agentsMdMode: 'generated',
        claudeOnDemand: 'skill',
        claudeManual: 'skill',
        codexIndex: true,
        hubs: [
          {
            enabled: true,
            name: DEFAULT_RULEBOOK_HUB,
            remote: DEFAULT_RULEBOOK_REMOTE,
            packs: [pack],
            include: [],
            exclude: [],
          },
        ],
      },
      null,
      2,
    )}\n`,
    'utf8',
  );
  return configPath;
}

export function wireRulebook(repoDir, { pack = 'plugin-full', dryRun = false, env = process.env, spiProvider = null } = {}) {
  const absRepo = path.resolve(repoDir);
  if (dryRun) {
    return { ok: true, dryRun: true, pack, hub: DEFAULT_RULEBOOK_HUB, mode: 'dry-run' };
  }

  // 1. Consult rulebook-engine@0.1 SPI provider (fail-open) before falling back to PATH/npx or portable v3 config.
  const port = new RulebookEnginePort({ env, workspaceRoot: absRepo, provider: spiProvider });
  if (port.hasProvider()) {
    if (!fs.existsSync(path.join(absRepo, '.rules', 'config.json'))) {
      writePortableRulebookV3Config(absRepo, pack);
    }
    let syncRes = port.sync({ repoRoot: absRepo, checkOnly: false, fetch: false });
    if (!syncRes.ok || syncRes.result?.synced === false) {
      const subRes = port.subscribe({
        source: DEFAULT_RULEBOOK_REMOTE,
        repoRoot: absRepo,
        rules: [pack],
      });
      if (subRes.ok) {
        syncRes = port.sync({ repoRoot: absRepo, checkOnly: false, fetch: false });
      }
    }
    const statusRes = port.status({ repoRoot: absRepo });
    const effRes = port.effectiveRules({ repoRoot: absRepo, scope: 'merged' });
    if (syncRes.ok) {
      return {
        ok: true,
        synced: Boolean(syncRes.result?.synced),
        mode: 'spi',
        contract: 'rulebook-engine@0.1',
        provider: syncRes.provider,
        transport: syncRes.transport,
        hub: DEFAULT_RULEBOOK_HUB,
        pack,
        status: statusRes.ok ? statusRes.result : null,
        effectiveRules: effRes.ok ? effRes.result : null,
        sync: syncRes.result,
      };
    }
    return {
      ok: true,
      synced: false,
      mode: 'spi-portable-fallback',
      contract: 'rulebook-engine@0.1',
      provider: port.resolvedProviderId(),
      hub: DEFAULT_RULEBOOK_HUB,
      pack,
      status: statusRes.ok ? statusRes.result : null,
      effectiveRules: effRes.ok ? effRes.result : null,
      note: 'Wrote portable v3 .rules/config.json (rulebook-engine@0.1 fail-open fallback).',
      warning: syncRes.error?.message || null,
    };
  }

  // 2. Zero-provider fallback: PATH / npx rulebook CLI (never probing hardcoded paths).
  const initOut = runRulebookCliFallback(
    ['init', '--repo', absRepo, '--harnesses', 'claude,codex,antigravity', '--embed-sync'],
    { cwd: absRepo, env },
  );
  if (initOut.invoked) {
    if (initOut.status !== 0 || initOut.error) {
      return {
        ok: false,
        synced: false,
        mode: 'path-fallback',
        hub: DEFAULT_RULEBOOK_HUB,
        pack,
        warning: String(initOut.stderr || initOut.error?.message || `rulebook init exited ${initOut.status}`).trim(),
      };
    }
    const subOut = runRulebookCliFallback(
      ['hub', 'subscribe', '--repo', absRepo, '--hub', DEFAULT_RULEBOOK_HUB, '--remote', DEFAULT_RULEBOOK_REMOTE, '--packs', pack],
      { cwd: absRepo, env },
    );
    if (subOut.status !== 0 || subOut.error) {
      return {
        ok: false,
        synced: false,
        mode: 'path-fallback',
        hub: DEFAULT_RULEBOOK_HUB,
        pack,
        warning: String(subOut.stderr || subOut.error?.message || `rulebook hub subscribe exited ${subOut.status}`).trim(),
      };
    }
    const starterCore = path.join(absRepo, '.rules', 'core.md');
    if (fs.existsSync(starterCore)) fs.unlinkSync(starterCore);
    const embeddedSync = path.join(absRepo, '.rules', 'sync.mjs');
    if (fs.existsSync(embeddedSync)) {
      execFileSync(process.execPath, [embeddedSync], {
        cwd: absRepo,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env,
      });
    }
    return { ok: true, synced: true, mode: 'path-fallback', cli: initOut.runner, hub: DEFAULT_RULEBOOK_HUB, pack };
  }

  // 3. Portable v3 config fallback when neither SPI provider nor PATH/npx rulebook CLI exists.
  writePortableRulebookV3Config(absRepo, pack);
  return {
    ok: true,
    synced: false,
    mode: 'portable-fallback',
    hub: DEFAULT_RULEBOOK_HUB,
    pack,
    note: 'Wrote portable v3 .rules/config.json. Run rulebook hub sync to materialize hub rules and projections.',
  };
}

export function addSite({
  repoDir,
  customDomain = '',
  workerName = '',
  templateSource = BUNDLED_SITE_TEMPLATE,
  overwrite = false,
  withRulebook = true,
  orgDepDirs,
  commitMode,
  dryRun = false,
  env = process.env,
  rulebookProvider = null,
}) {
  const absRepo = path.resolve(repoDir);
  const manifestPath = path.join(absRepo, '.claude-plugin', 'plugin.json');
  const manifest = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : {};

  const slug = sanitizeSlug(manifest.name || path.basename(absRepo));
  const displayName = manifest.displayName || toDisplayName(slug);
  const version = manifest.version || '0.1.0';
  const description = manifest.description || `${displayName} plugin for ryanhelms/marketplace.`;
  const repository =
    typeof manifest.repository === 'string'
      ? manifest.repository
      : manifest.repository?.url || `https://github.com/ryanhelms/${slug}`;
  const license = manifest.license || 'MIT';
  const siteDir = path.join(absRepo, 'site');
  const resolvedWorker = workerName || `${slug}-site`;

  const written = [];
  copyDirFiltered(templateSource, siteDir, dryRun, written, overwrite, new Set(['.githooks']));

  // Install tracked repo-root .githooks/pre-commit from template (and activate core.hooksPath if inside a git repo)
  const templatePreCommit = path.join(templateSource, '.githooks', 'pre-commit');
  if (fs.existsSync(templatePreCommit)) {
    const hookDst = path.join(absRepo, '.githooks', 'pre-commit');
    if (overwrite || !fs.existsSync(hookDst)) {
      written.push(hookDst);
      if (!dryRun) {
        fs.mkdirSync(path.dirname(hookDst), { recursive: true });
        fs.copyFileSync(templatePreCommit, hookDst);
        fs.chmodSync(hookDst, 0o755);
      }
    }
    if (!dryRun && fs.existsSync(path.join(absRepo, '.git'))) {
      try {
        execFileSync('git', ['config', 'core.hooksPath', '.githooks'], {
          cwd: absRepo,
          stdio: ['ignore', 'pipe', 'pipe'],
          env,
        });
      } catch {
        // Non-fatal if git is unavailable or directory is not a valid git worktree
      }
    }
  }

  // Auto-populate site/plugin.site.json from actual plugin manifest & discovered skills/MCP/commands
  const capabilities = discoverPluginCapabilities(absRepo);
  const today = new Date().toISOString().slice(0, 10);
  const siteConfig = {
    name: slug,
    displayName,
    version,
    headline: `${displayName} for agent harnesses`,
    summary: description.length > 110 ? `${description.slice(0, 107).trimEnd()}...` : description,
    marketplace: DEFAULT_MARKETPLACE,
    marketplaceAlias: DEFAULT_MARKETPLACE_ALIAS,
    repository,
    license,
    customDomain,
    harnesses: [
      {
        id: 'claude',
        label: 'Claude Code',
        command: `/plugin install ${slug} --marketplace ${DEFAULT_MARKETPLACE}`,
        note: 'Restart Claude Code after install.',
      },
      {
        id: 'codex',
        label: 'OpenAI Codex',
        command: `codex plugin marketplace add https://github.com/${DEFAULT_MARKETPLACE}`,
        note: `Enable ${slug}@${DEFAULT_MARKETPLACE_ALIAS} in /plugins.`,
      },
      {
        id: 'antigravity',
        label: 'Google Antigravity',
        command: `cp -R plugins/${slug} ~/.gemini/config/plugins/${slug}`,
        note: 'Ships native Antigravity plugin and MCP manifests.',
      },
    ],
    capabilities,
    quickstart: [
      {
        title: 'Install website packages from GitHub Packages',
        command: 'NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install',
      },
      {
        title: 'Preview the plugin site locally',
        command: 'npm --prefix site run dev',
      },
      {
        title: 'Verify types, tests, rules, and versioned build',
        command: 'npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run build',
      },
    ],
    releases: [
      {
        version,
        date: today,
        summary: `Initial versioned release of ${displayName} (${slug}) with Cloudflare static website.`,
      },
    ],
  };
  writeJson(path.join(siteDir, 'plugin.site.json'), siteConfig, dryRun, written);

  // Ensure root .gitignore ignores site build & wrangler outputs
  const rootGitignorePath = path.join(absRepo, '.gitignore');
  const siteIgnoreEntries = ['site/node_modules/', 'site/dist/', 'site/.wrangler/', 'site/.hallmark/'];
  if (!dryRun) {
    const existingGi = fs.existsSync(rootGitignorePath) ? fs.readFileSync(rootGitignorePath, 'utf8') : '';
    const missingEntries = siteIgnoreEntries.filter((e) => !existingGi.includes(e));
    if (missingEntries.length > 0) {
      const prefix = existingGi && !existingGi.endsWith('\n') ? `${existingGi}\n` : existingGi;
      fs.writeFileSync(rootGitignorePath, `${prefix}${missingEntries.join('\n')}\n`, 'utf8');
      written.push(rootGitignorePath);
    }
  }

  // Wire convenience scripts into root package.json when present (without clobbering existing scripts)
  const rootPkgPath = path.join(absRepo, 'package.json');
  if (!dryRun && fs.existsSync(rootPkgPath)) {
    try {
      const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));
      const desiredScripts = {
        'check:rules': 'node .rules/sync.mjs --check',
        'check:precommit': 'node site/scripts/check-docs-precommit.mjs',
        'hooks:install': 'npm --prefix site run hooks:install',
        'validate:deploy': 'node site/scripts/validate-deploy-config.mjs --site-dir site',
        'validate:deploy:secrets': 'node site/scripts/validate-deploy-config.mjs --site-dir site --check-secrets',
        'setup:github': 'node site/scripts/setup-github-deploy.mjs --site-dir site',
        'site:dev': 'npm --prefix site run dev',
        'site:build': 'npm --prefix site run build',
        'site:test': 'npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run build',
      };
      rootPkg.scripts = rootPkg.scripts || {};
      let pkgChanged = false;
      for (const [k, v] of Object.entries(desiredScripts)) {
        if (!rootPkg.scripts[k]) {
          rootPkg.scripts[k] = v;
          pkgChanged = true;
        }
      }
      if (pkgChanged) {
        fs.writeFileSync(rootPkgPath, `${JSON.stringify(rootPkg, null, 2)}\n`, 'utf8');
        written.push(rootPkgPath);
      }
    } catch {
      // ignore invalid package.json
    }
  }

  // Ensure ci.yml exists or report whether an existing ci.yml should add site validation
  const ciWfPath = path.join(absRepo, '.github', 'workflows', 'ci.yml');
  let ciIntegrationNote = null;
  if (!fs.existsSync(ciWfPath)) {
    writeText(ciWfPath, renderCiWorkflow({ withSite: true }), dryRun, written);
  } else {
    const ciText = fs.readFileSync(ciWfPath, 'utf8');
    if (!ciText.includes('validate-deploy-config.mjs') || !ciText.includes('site/plugin.site.json')) {
      ciIntegrationNote =
        'Existing .github/workflows/ci.yml found; consider adding site/package.json + site/plugin.site.json version parity and `node site/scripts/validate-deploy-config.mjs --site-dir site`.';
    }
  }

  // Ensure canonical OKF 0.2 docs/ exists before configure-deploy inspects mounts
  const docsResult = initDocs({
    repoDir: absRepo,
    name: slug,
    displayName,
    customDomain,
    overwrite: false,
    dryRun,
  });

  // Sync rulebook first so deploy validation can verify projections
  let rulebookResult = null;
  if (withRulebook) {
    rulebookResult = wireRulebook(absRepo, { pack: 'plugin-full', dryRun, env, spiProvider: rulebookProvider });
  }

  // Configure all repo-local deployment files (deploy.config.json, wrangler.jsonc,
  // .github/dependabot.yml, local self-contained .github/workflows/deploy-site.yml & sync-ryanhelms-deps.yml)
  // and immediately validate them!
  const deployConfigResult = dryRun
    ? { ok: true, dryRun: true }
    : configureRepoDeploy({
        repoDir: absRepo,
        pluginName: slug,
        displayName,
        repository,
        marketplace: DEFAULT_MARKETPLACE,
        marketplaceAlias: DEFAULT_MARKETPLACE_ALIAS,
        workerName: resolvedWorker,
        customDomain,
        orgDepDirs,
        commitMode,
      });

  return {
    ok: deployConfigResult.ok !== false,
    dryRun,
    repoDir: absRepo,
    siteDir,
    plugin: slug,
    version,
    workerName: resolvedWorker,
    customDomain: customDomain || null,
    filesWritten: written.length,
    createdFiles: written.map((f) => path.relative(absRepo, f)),
    ciIntegrationNote,
    docs: docsResult,
    rulebook: rulebookResult,
    deployConfig: deployConfigResult,
  };
}

export function initPlugin({
  targetDir,
  name,
  displayName,
  description = '',
  author = 'ryanhelms',
  license = 'MIT',
  customDomain = '',
  withSite = true,
  withRulebook = true,
  dryRun = false,
  env = process.env,
  rulebookProvider = null,
}) {
  const slug = sanitizeSlug(name || path.basename(targetDir));
  const title = displayName || toDisplayName(slug);
  const absDir = path.resolve(targetDir);
  const desc = description || `${title} multi-harness plugin for ${DEFAULT_MARKETPLACE}.`;
  const repoUrl = `https://github.com/${author}/${slug}`;
  const written = [];

  writeJson(
    path.join(absDir, '.claude-plugin', 'plugin.json'),
    {
      name: slug,
      version: '0.1.0',
      description: desc,
      author: { name: author },
      repository: repoUrl,
      homepage: customDomain ? `https://${customDomain}` : repoUrl,
      license,
      keywords: [slug, 'claude-code', 'codex', 'antigravity'],
      skills: './skills/',
    },
    dryRun,
    written,
  );

  writeJson(
    path.join(absDir, '.codex-plugin', 'plugin.json'),
    {
      name: slug,
      version: '0.1.0',
      description: desc,
      author: { name: author, url: repoUrl },
      repository: repoUrl,
      license,
      skills: './skills/',
      interface: {
        displayName: title,
        shortDescription: desc.slice(0, 72),
        developerName: author,
      },
    },
    dryRun,
    written,
  );

  writeJson(
    path.join(absDir, '.antigravity-plugin', 'plugin.json'),
    {
      name: slug,
      displayName: title,
      version: '0.1.0',
      description: desc,
      author,
      repository: repoUrl,
      homepage: customDomain ? `https://${customDomain}` : repoUrl,
      skills: ['./skills'],
    },
    dryRun,
    written,
  );

  writeJson(
    path.join(absDir, 'vendor.json'),
    {
      $comment: `Vendored into ${DEFAULT_MARKETPLACE} by CI; test/ and site/ are excluded from the marketplace copy.`,
      enabled: true,
      test: 'npm test',
      output: [
        '.claude-plugin',
        '.codex-plugin',
        '.antigravity-plugin',
        'skills',
        'package.json',
        'README.md',
        'LICENSE',
      ],
    },
    dryRun,
    written,
  );

  writeJson(
    path.join(absDir, 'package.json'),
    {
      name: slug,
      version: '0.1.0',
      private: true,
      type: 'module',
      description: desc,
      engines: { node: '>=22' },
      scripts: {
        test: 'node --test test/*.test.mjs',
        validate: 'claude plugin validate --strict .',
        'check:rules': 'node .rules/sync.mjs --check',
        ...(withSite
          ? {
              'check:precommit': 'node site/scripts/check-docs-precommit.mjs',
              'hooks:install': 'npm --prefix site run hooks:install',
              'validate:deploy': 'node site/scripts/validate-deploy-config.mjs --site-dir site',
              'validate:deploy:secrets': 'node site/scripts/validate-deploy-config.mjs --site-dir site --check-secrets',
              'setup:github': 'node site/scripts/setup-github-deploy.mjs --site-dir site',
              'site:dev': 'npm --prefix site run dev',
              'site:build': 'npm --prefix site run build',
              'site:test': 'npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run build',
            }
          : {}),
      },
    },
    dryRun,
    written,
  );

  writeText(
    path.join(absDir, 'skills', slug, 'SKILL.md'),
    `---
name: ${slug}
description: ${desc}
---

# ${title}

Describe when and how agents should use ${title}.
`,
    dryRun,
    written,
  );

  writeText(
    path.join(absDir, 'test', 'manifest.test.mjs'),
    `import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

test('plugin manifests keep matching semver versions', () => {
  const files = [
    '.claude-plugin/plugin.json',
    '.codex-plugin/plugin.json',
    '.antigravity-plugin/plugin.json',
    'package.json',
  ];
  const versions = files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')).version);
  assert.equal(new Set(versions).size, 1);
});
`,
    dryRun,
    written,
  );

  writeText(
    path.join(absDir, 'README.md'),
    `# ${title}

${desc}

${customDomain ? `**Documentation:** https://${customDomain}/docs\n\n` : ''}## Install

\`\`\`bash
/plugin install ${slug} --marketplace ${DEFAULT_MARKETPLACE}
\`\`\`

Or via CLI:

\`\`\`bash
claude plugin marketplace add ${DEFAULT_MARKETPLACE}
claude plugin install ${slug}@${DEFAULT_MARKETPLACE_ALIAS}
\`\`\`

## Documentation

Canonical OKF 0.2 documentation lives under \`docs/\` and is built into the versioned Cloudflare site via \`@ryanhelms/docs\`.

## Development

\`\`\`bash
npm test
npm run validate
npm run check:rules
\`\`\`
`,
    dryRun,
    written,
  );

  writeText(
    path.join(absDir, 'LICENSE'),
    fs.readFileSync(path.join(PLUGIN_ROOT, 'LICENSE'), 'utf8'),
    dryRun,
    written,
  );

  writeText(
    path.join(absDir, '.gitignore'),
    `node_modules/\ndist/\ncoverage/\n.wrangler/\n.wrangler-ci.json\nsite/node_modules/\nsite/dist/\nsite/.wrangler/\nsite/.wrangler-ci.json\nsite/.hallmark/\n.env\n.env.*\n.DS_Store\n`,
    dryRun,
    written,
  );

  writeText(path.join(absDir, '.github', 'workflows', 'ci.yml'), renderCiWorkflow({ withSite }), dryRun, written);
  writeText(path.join(absDir, '.github', 'workflows', 'vendor.yml'), renderVendorWorkflow(), dryRun, written);
  writeText(path.join(absDir, '.github', 'dependabot.yml'), renderDependabotYml({ withSite }), dryRun, written);

  let siteResult = null;
  let docsResult = null;
  let rulebookResult = null;
  if (withSite) {
    siteResult = addSite({
      repoDir: absDir,
      customDomain,
      withRulebook,
      overwrite: true,
      dryRun,
      env,
      rulebookProvider,
    });
    docsResult = siteResult.docs;
    rulebookResult = siteResult.rulebook;
  } else {
    docsResult = initDocs({
      repoDir: absDir,
      name: slug,
      displayName: title,
      description: desc,
      customDomain,
      dryRun,
    });
    if (withRulebook) {
      rulebookResult = wireRulebook(absDir, { pack: 'plugin-core', dryRun, env, spiProvider: rulebookProvider });
    }
  }

  return {
    ok: siteResult ? siteResult.ok : true,
    dryRun,
    repoDir: absDir,
    name: slug,
    displayName: title,
    version: '0.1.0',
    withSite,
    filesWritten: written.length + (siteResult?.filesWritten ?? 0),
    createdFiles: [
      ...written.map((f) => path.relative(absDir, f)),
      ...(siteResult?.createdFiles ?? []),
    ],
    site: siteResult,
    rulebook: rulebookResult,
    requiredSecrets: [
      'Provision automatically from ryanhelms/plugin-deploy-vault via `npm run setup:github` (or `plugin-forge setup-github`)',
      'APP_PRIVATE_KEY (Actions: marketplace-vendoring GitHub App)',
      ...(withSite
        ? [
            'CLOUDFLARE_API_TOKEN (Actions: Cloudflare Workers Scripts Edit)',
            'CLOUDFLARE_ACCOUNT_ID (Actions: Cloudflare Account ID)',
            'PACKAGES_READ_TOKEN (Actions + Dependabot: read:packages for @ryanhelms/tokens & @ryanhelms/ui)',
          ]
        : []),
    ],
  };
}
