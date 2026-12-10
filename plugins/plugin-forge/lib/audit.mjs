// Pre-release audit and deployment planning for marketplace plugins and their Cloudflare websites.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readVersionState } from './version.mjs';
import { DEFAULT_MARKETPLACE, DEFAULT_RULEBOOK_HUB } from './scaffold.mjs';

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

export function auditPlugin({ repoDir, runValidate = false }) {
  const absRepo = path.resolve(repoDir);
  const errors = [];
  const warnings = [];
  const checks = [];

  const versionState = readVersionState(absRepo);
  const claudeManifest = readJsonSafe(path.join(absRepo, '.claude-plugin', 'plugin.json'));

  if (!claudeManifest) {
    errors.push('Missing .claude-plugin/plugin.json');
  } else {
    checks.push({ check: 'claude-manifest', ok: true, name: claudeManifest.name, version: claudeManifest.version });
    for (const field of ['name', 'version', 'description', 'repository', 'license']) {
      if (!claudeManifest[field]) {
        warnings.push(`.claude-plugin/plugin.json is missing recommended field "${field}"`);
      }
    }
  }

  if (!versionState.inSync) {
    errors.push(`Manifest versions disagree: ${JSON.stringify(versionState.manifests)}`);
  } else {
    checks.push({ check: 'version-parity', ok: true, version: versionState.primaryVersion });
  }

  // vendor.json checks
  const vendorJson = readJsonSafe(path.join(absRepo, 'vendor.json'));
  if (!vendorJson) {
    warnings.push('Missing vendor.json (required for automated marketplace vendoring)');
  } else {
    const out = Array.isArray(vendorJson.output) ? vendorJson.output : [];
    if (!out.includes('.claude-plugin')) errors.push('vendor.json output must include ".claude-plugin"');
    if (out.some((p) => p === 'bin' || p.startsWith('bin/'))) {
      errors.push('vendor.json output includes "bin/", which claude.ai refuses');
    }
    if (out.some((p) => p === 'site' || p.startsWith('site/'))) {
      warnings.push('vendor.json output includes "site/" — plugin websites should deploy to Cloudflare rather than vendoring into the marketplace');
    }
    checks.push({ check: 'vendor-json', ok: true, outputCount: out.length });
  }

  // README install command check
  const readmePath = path.join(absRepo, 'README.md');
  if (fs.existsSync(readmePath) && claudeManifest?.name) {
    const readme = fs.readFileSync(readmePath, 'utf8');
    if (!readme.includes(`/plugin install ${claudeManifest.name}`)) {
      warnings.push(`README.md lacks one-step install line: /plugin install ${claudeManifest.name} --marketplace ${DEFAULT_MARKETPLACE}`);
    }
  }

  // Rulebook checks
  const rulesConfig = readJsonSafe(path.join(absRepo, '.rules', 'config.json'));
  if (!rulesConfig) {
    warnings.push(`Rulebook is not initialized (.rules/config.json missing). Subscribe to ${DEFAULT_RULEBOOK_HUB}.`);
  } else {
    if (!rulesConfig.hub?.enabled || rulesConfig.hub?.name !== DEFAULT_RULEBOOK_HUB) {
      warnings.push(`.rules/config.json is not subscribed to ${DEFAULT_RULEBOOK_HUB}`);
    }
    const embeddedSync = path.join(absRepo, '.rules', 'sync.mjs');
    if (fs.existsSync(embeddedSync)) {
      try {
        execFileSync(process.execPath, [embeddedSync, '--check'], {
          cwd: absRepo,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        checks.push({ check: 'rulebook-sync', ok: true, hub: rulesConfig.hub?.name ?? null });
      } catch {
        errors.push('Rulebook projections are out of sync (run: node .rules/sync.mjs)');
      }
    }
  }

  // Website checks (when site/ exists)
  const siteDir = path.join(absRepo, 'site');
  const hasSite = fs.existsSync(path.join(siteDir, 'package.json'));
  if (hasSite) {
    const sitePkg = readJsonSafe(path.join(siteDir, 'package.json'));
    const siteCfg = readJsonSafe(path.join(siteDir, 'plugin.site.json'));
    const deps = { ...(sitePkg?.dependencies ?? {}), ...(sitePkg?.devDependencies ?? {}) };
    if (!deps['@ryanhelms/tokens'] || !deps['@ryanhelms/ui']) {
      warnings.push('site/package.json should depend on both @ryanhelms/tokens and @ryanhelms/ui');
    }
    if (!fs.existsSync(path.join(siteDir, '.npmrc'))) {
      errors.push('site/.npmrc is missing (@ryanhelms GitHub Packages registry configuration)');
    }
    if (!siteCfg) {
      errors.push('site/plugin.site.json is missing');
    }
    const wranglerPath = path.join(siteDir, 'wrangler.jsonc');
    if (!fs.existsSync(wranglerPath)) {
      errors.push('site/wrangler.jsonc is missing');
    } else {
      const wranglerRaw = fs.readFileSync(wranglerPath, 'utf8');
      if (/"account_id"\s*:/.test(wranglerRaw)) {
        errors.push('site/wrangler.jsonc hardcodes account_id; pass CLOUDFLARE_ACCOUNT_ID via GitHub secrets in public repos');
      }
    }
    if (!fs.existsSync(path.join(siteDir, 'scripts', 'resolve-version.mjs'))) {
      warnings.push('site/scripts/resolve-version.mjs is missing (needed for automated version injection & /version.json)');
    }
    checks.push({ check: 'site-structure', ok: true, hasSite: true });
  }

  // Workflows checks
  const wfDir = path.join(absRepo, '.github', 'workflows');
  const wfFiles = fs.existsSync(wfDir)
    ? fs.readdirSync(wfDir).filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    : [];
  const wfContents = wfFiles.map((f) => fs.readFileSync(path.join(wfDir, f), 'utf8')).join('\n');
  if (!wfContents.includes('vendor.yml') && !wfContents.includes('release-plugin.yml')) {
    warnings.push('No GitHub workflow calls ryanhelms/marketplace vendor.yml or release-plugin.yml');
  }
  if (hasSite && !wfContents.includes('deploy-site.yml') && !wfContents.includes('release-plugin.yml')) {
    warnings.push('site/ exists, but no GitHub workflow calls deploy-site.yml or release-plugin.yml');
  }
  if (hasSite && !wfContents.includes('sync-ryanhelms-deps.yml')) {
    warnings.push('No GitHub workflow calls sync-ryanhelms-deps.yml to auto-update @ryanhelms/* dependencies');
  }

  let claudeValidate = null;
  if (runValidate) {
    let targetToValidate = absRepo;
    let stageRoot = null;
    try {
      // When vendor.json exists, validate the exact shipped output bundle (matching vendor.mjs),
      // avoiding false-positive root CLAUDE.md / dev-folder warnings from repo-level rulebook files.
      if (vendorJson && Array.isArray(vendorJson.output) && vendorJson.output.length > 0) {
        stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-forge-validate-'));
        const stageDir = path.join(stageRoot, claudeManifest?.name || 'plugin');
        fs.mkdirSync(stageDir, { recursive: true });
        for (const rel of vendorJson.output) {
          const src = path.join(absRepo, rel);
          if (fs.existsSync(src)) {
            fs.cpSync(src, path.join(stageDir, rel), { recursive: true });
          }
        }
        targetToValidate = stageDir;
      }
      const stdout = execFileSync('claude', ['plugin', 'validate', '--strict', targetToValidate], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      claudeValidate = { ok: true, staged: Boolean(stageRoot), output: stdout.trim() };
      checks.push({ check: 'claude-plugin-validate', ok: true, staged: Boolean(stageRoot) });
    } catch (err) {
      const out = `${err.stdout || ''}\n${err.stderr || ''}`.trim();
      claudeValidate = { ok: false, staged: Boolean(stageRoot), output: out };
      errors.push('claude plugin validate --strict failed');
    } finally {
      if (stageRoot) fs.rmSync(stageRoot, { recursive: true, force: true });
    }
  }

  return {
    ok: errors.length === 0,
    repoDir: absRepo,
    plugin: claudeManifest?.name ?? null,
    version: versionState.primaryVersion,
    hasSite,
    errors,
    warnings,
    checks,
    claudeValidate,
    requiredSecrets: [
      { name: 'APP_PRIVATE_KEY', purpose: 'Vendors plugin PRs into ryanhelms/marketplace via marketplace-vendoring GitHub App' },
      ...(hasSite
        ? [
            { name: 'CLOUDFLARE_API_TOKEN', purpose: 'Deploys site/ to Cloudflare Workers Static Assets on push to main' },
            { name: 'CLOUDFLARE_ACCOUNT_ID', purpose: 'Cloudflare Account ID (kept out of public wrangler.jsonc)' },
            { name: 'PACKAGES_READ_TOKEN', purpose: 'Reads @ryanhelms/tokens & @ryanhelms/ui from GitHub Packages (optional if Actions access is granted)' },
          ]
        : []),
    ],
  };
}

export function deployPlan({ repoDir }) {
  const absRepo = path.resolve(repoDir);
  const audit = auditPlugin({ repoDir: absRepo, runValidate: false });
  let branch = null;
  let dirty = false;
  try {
    branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: absRepo, encoding: 'utf8' }).trim();
    dirty = execFileSync('git', ['status', '--porcelain'], { cwd: absRepo, encoding: 'utf8' }).trim().length > 0;
  } catch {
    // not a git repo yet
  }

  const steps = [];
  if (audit.errors.length > 0) {
    steps.push('Fix all audit errors before releasing.');
  }
  if (dirty) {
    steps.push('Commit or stash pending working tree changes using Conventional Commits.');
  }
  if (branch && branch !== 'main') {
    steps.push(`Open a pull request from ${branch} to main and squash-merge.`);
  } else {
    steps.push('Push to origin main to trigger release-plugin.yml (marketplace vendor PR + Cloudflare static site deploy).');
  }

  return {
    ok: audit.ok,
    repoDir: absRepo,
    plugin: audit.plugin,
    version: audit.version,
    branch,
    dirty,
    hasSite: audit.hasSite,
    errors: audit.errors,
    warnings: audit.warnings,
    nextSteps: steps,
    requiredSecrets: audit.requiredSecrets,
  };
}
