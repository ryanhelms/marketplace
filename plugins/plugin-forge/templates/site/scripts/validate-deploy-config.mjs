#!/usr/bin/env node
// Validates local deployment configuration across deploy.config.json, wrangler.jsonc,
// plugin.site.json, package.json, .npmrc, parent .claude-plugin/plugin.json (if present),
// local GitHub Actions workflows, rulebook sync, and (optionally) repository secrets.
//
// Exits 0 silently/cleanly when valid; exits 1 with exact diagnostics when anything is
// still templated, missing, or out of sync.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLACEHOLDER_RE = /__[A-Z0-9_]+__|<plugin-name>|<worker>/;

function stripJsonc(raw) {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return { __parseError: true };
  }
}

function readJsonc(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(stripJsonc(fs.readFileSync(filePath, 'utf8')));
  } catch {
    return { __parseError: true };
  }
}

function parseCliArgs(argv) {
  const opts = {
    siteDir: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'),
    allowTemplate: false,
    checkSecrets: false,
    skipRulebook: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--allow-template') opts.allowTemplate = true;
    else if (a === '--check-secrets') opts.checkSecrets = true;
    else if (a === '--skip-rulebook') opts.skipRulebook = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--site-dir' && argv[i + 1]) opts.siteDir = path.resolve(argv[++i]);
  }
  return opts;
}

export function validateDeployConfig({
  siteDir,
  allowTemplate = false,
  checkSecrets = false,
  skipRulebook = false,
} = {}) {
  const absSite = path.resolve(siteDir || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
  const parentManifestPath = path.resolve(absSite, '..', '.claude-plugin', 'plugin.json');
  const isSubdirSite = fs.existsSync(parentManifestPath);
  const repoRoot = isSubdirSite ? path.resolve(absSite, '..') : absSite;

  const errors = [];
  const warnings = [];
  const checks = [];

  const deployCfgPath = path.join(absSite, 'deploy.config.json');
  const deployCfg = readJson(deployCfgPath);

  if (!deployCfg || deployCfg.__parseError) {
    errors.push(`Missing or invalid ${path.relative(repoRoot, deployCfgPath)}`);
    return {
      ok: false,
      needsConfiguration: true,
      needsUserAction: true,
      repoRoot,
      siteDir: absSite,
      errors,
      warnings,
      checks,
    };
  }

  const rawDeployText = fs.readFileSync(deployCfgPath, 'utf8');
  const hasPlaceholders = PLACEHOLDER_RE.test(rawDeployText);
  const needsConfiguration = deployCfg.configured !== true || hasPlaceholders;

  if (needsConfiguration && !allowTemplate) {
    errors.push(
      'Deployment configuration is still using templated values (configured !== true or placeholder tokens present). Run configure-deploy before first deployment.',
    );
  } else {
    checks.push({
      check: 'deploy-config',
      ok: true,
      configured: deployCfg.configured === true,
      templateMode: Boolean(needsConfiguration && allowTemplate),
    });
  }

  // Validate wrangler.jsonc
  const wranglerPath = path.join(absSite, 'wrangler.jsonc');
  const wranglerRaw = fs.existsSync(wranglerPath) ? fs.readFileSync(wranglerPath, 'utf8') : '';
  const wrangler = readJsonc(wranglerPath);
  if (!wrangler || wrangler.__parseError) {
    errors.push(`Missing or invalid ${path.relative(repoRoot, wranglerPath)}`);
  } else {
    if (/"account_id"\s*:/.test(wranglerRaw)) {
      errors.push('wrangler.jsonc must not hardcode account_id; supply CLOUDFLARE_ACCOUNT_ID via GitHub Actions secrets');
    }
    if (wrangler.assets?.directory !== './dist') {
      errors.push(`wrangler.jsonc assets.directory must be "./dist" (got "${wrangler.assets?.directory ?? ''}")`);
    }
    if (!allowTemplate) {
      if (PLACEHOLDER_RE.test(wranglerRaw)) {
        errors.push('wrangler.jsonc still contains templated placeholder values');
      }
      if (deployCfg.cloudflare?.workerName && wrangler.name !== deployCfg.cloudflare.workerName) {
        errors.push(
          `wrangler.jsonc name ("${wrangler.name}") disagrees with deploy.config.json cloudflare.workerName ("${deployCfg.cloudflare.workerName}")`,
        );
      }
      const expectedDomain = deployCfg.cloudflare?.customDomain || '';
      const routePatterns = Array.isArray(wrangler.routes)
        ? wrangler.routes.map((r) => (typeof r === 'string' ? r : r?.pattern)).filter(Boolean)
        : [];
      if (expectedDomain && !routePatterns.includes(expectedDomain)) {
        errors.push(
          `wrangler.jsonc routes missing customDomain "${expectedDomain}" declared in deploy.config.json`,
        );
      }
      if (!expectedDomain && routePatterns.some((p) => PLACEHOLDER_RE.test(p))) {
        errors.push('wrangler.jsonc routes contains a templated domain placeholder');
      }
    }
    checks.push({ check: 'wrangler-jsonc', ok: true, workerName: wrangler.name });
  }

  // Validate plugin.site.json
  const siteCfgPath = path.join(absSite, 'plugin.site.json');
  const siteCfg = readJson(siteCfgPath);
  if (!siteCfg || siteCfg.__parseError) {
    errors.push(`Missing or invalid ${path.relative(repoRoot, siteCfgPath)}`);
  } else {
    const rawSiteCfg = fs.readFileSync(siteCfgPath, 'utf8');
    if (!allowTemplate) {
      if (PLACEHOLDER_RE.test(rawSiteCfg)) {
        errors.push('plugin.site.json still contains unreplaced placeholder values (e.g. <plugin-name> or __...__)');
      }
      if (deployCfg.pluginName && siteCfg.name !== deployCfg.pluginName) {
        errors.push(
          `plugin.site.json name ("${siteCfg.name}") disagrees with deploy.config.json pluginName ("${deployCfg.pluginName}")`,
        );
      }
      if (deployCfg.repository && siteCfg.repository !== deployCfg.repository) {
        errors.push(
          `plugin.site.json repository ("${siteCfg.repository}") disagrees with deploy.config.json repository ("${deployCfg.repository}")`,
        );
      }
      if (deployCfg.marketplace && siteCfg.marketplace !== deployCfg.marketplace) {
        errors.push(
          `plugin.site.json marketplace ("${siteCfg.marketplace}") disagrees with deploy.config.json marketplace ("${deployCfg.marketplace}")`,
        );
      }
      const expectedDomain = deployCfg.cloudflare?.customDomain || '';
      if ((siteCfg.customDomain || '') !== expectedDomain) {
        errors.push(
          `plugin.site.json customDomain ("${siteCfg.customDomain || ''}") disagrees with deploy.config.json cloudflare.customDomain ("${expectedDomain}")`,
        );
      }
    }
    checks.push({ check: 'plugin-site-json', ok: true, name: siteCfg.name, version: siteCfg.version });
  }

  // Validate package.json & @ryanhelms packages
  const pkgPath = path.join(absSite, 'package.json');
  const pkg = readJson(pkgPath);
  if (!pkg || pkg.__parseError) {
    errors.push(`Missing or invalid ${path.relative(repoRoot, pkgPath)}`);
  } else {
    const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    if (!deps['@ryanhelms/tokens']) errors.push('package.json must depend on @ryanhelms/tokens');
    if (!deps['@ryanhelms/ui']) errors.push('package.json must depend on @ryanhelms/ui');
    if (!allowTemplate && siteCfg?.version && pkg.version !== siteCfg.version) {
      errors.push(`site package.json version ("${pkg.version}") disagrees with plugin.site.json ("${siteCfg.version}")`);
    }
    checks.push({ check: 'package-json', ok: true, version: pkg.version });
  }

  // Validate .npmrc
  const npmrcPath = path.join(absSite, '.npmrc');
  if (!fs.existsSync(npmrcPath)) {
    errors.push('Missing .npmrc configuring @ryanhelms:registry=https://npm.pkg.github.com');
  } else {
    const npmrc = fs.readFileSync(npmrcPath, 'utf8');
    if (!npmrc.includes('@ryanhelms:registry=https://npm.pkg.github.com')) {
      errors.push('.npmrc must declare @ryanhelms:registry=https://npm.pkg.github.com');
    }
    checks.push({ check: 'npmrc', ok: true });
  }

  // Cross-check parent plugin manifest when site/ is inside a plugin repository
  if (isSubdirSite) {
    const parentManifest = readJson(parentManifestPath);
    if (parentManifest && !parentManifest.__parseError) {
      if (!allowTemplate) {
        if (parentManifest.name && deployCfg.pluginName !== parentManifest.name) {
          errors.push(
            `deploy.config.json pluginName ("${deployCfg.pluginName}") disagrees with .claude-plugin/plugin.json name ("${parentManifest.name}")`,
          );
        }
        if (parentManifest.version && siteCfg?.version && parentManifest.version !== siteCfg.version) {
          errors.push(
            `site/plugin.site.json version ("${siteCfg.version}") disagrees with .claude-plugin/plugin.json version ("${parentManifest.version}")`,
          );
        }
      }
      checks.push({ check: 'parent-plugin-manifest', ok: true, name: parentManifest.name, version: parentManifest.version });
    }
  }

  // Validate repo-local self-contained GitHub workflows
  const deployWfPath = path.join(repoRoot, '.github', 'workflows', 'deploy-site.yml');
  const syncDepsWfPath = path.join(repoRoot, '.github', 'workflows', 'sync-ryanhelms-deps.yml');
  if (!fs.existsSync(deployWfPath)) {
    errors.push('Missing local .github/workflows/deploy-site.yml');
  } else {
    const wf = fs.readFileSync(deployWfPath, 'utf8');
    if (wf.includes('ryanhelms/marketplace/.github/workflows/deploy-site.yml')) {
      errors.push('.github/workflows/deploy-site.yml must be self-contained and local, not referencing an external marketplace workflow');
    }
    if (!allowTemplate && PLACEHOLDER_RE.test(wf)) {
      errors.push('.github/workflows/deploy-site.yml still contains templated placeholder values');
    }
    checks.push({ check: 'local-deploy-workflow', ok: true });
  }

  if (!fs.existsSync(syncDepsWfPath)) {
    warnings.push('Missing local .github/workflows/sync-ryanhelms-deps.yml for automatic @ryanhelms/* package updates');
  } else {
    const wf = fs.readFileSync(syncDepsWfPath, 'utf8');
    if (wf.includes('ryanhelms/marketplace/.github/workflows/sync-ryanhelms-deps.yml')) {
      errors.push('.github/workflows/sync-ryanhelms-deps.yml must be self-contained and local');
    }
    checks.push({ check: 'local-sync-deps-workflow', ok: true });
  }

  // Rulebook hub subscription and drift check
  if (!skipRulebook && deployCfg.rulebook?.checkInCi !== false) {
    const rulesConfigPath = path.join(repoRoot, '.rules', 'config.json');
    const embeddedSyncPath = path.join(repoRoot, '.rules', 'sync.mjs');
    const rulesCfg = readJson(rulesConfigPath);
    if (!rulesCfg || rulesCfg.__parseError) {
      warnings.push('Rulebook not initialized (.rules/config.json missing)');
    } else if (rulesCfg.hub?.name !== (deployCfg.rulebook?.hub || 'plugin-rulebook-hub')) {
      warnings.push(`Rulebook hub is "${rulesCfg.hub?.name || 'none'}", expected "${deployCfg.rulebook?.hub || 'plugin-rulebook-hub'}"`);
    }
    if (fs.existsSync(embeddedSyncPath)) {
      try {
        execFileSync(process.execPath, [embeddedSyncPath, '--check'], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        checks.push({ check: 'rulebook-sync', ok: true });
      } catch {
        errors.push('Rulebook projections are out of sync (run: node .rules/sync.mjs)');
      }
    }
  }

  // Optional GitHub repository secret check (local via gh CLI)
  let missingSecrets = [];
  if (checkSecrets && !allowTemplate) {
    const required = Array.isArray(deployCfg.requiredSecrets) ? deployCfg.requiredSecrets : [];
    if (required.length > 0) {
      try {
        const listed = execFileSync('gh', ['secret', 'list', '--json', 'name', '--jq', '.[].name'], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        })
          .trim()
          .split(/\r?\n/)
          .filter(Boolean);
        const secretSet = new Set(listed);
        missingSecrets = required.filter((s) => !secretSet.has(s));
        if (missingSecrets.length > 0) {
          errors.push(`Missing required GitHub repository secrets: ${missingSecrets.join(', ')}`);
        } else {
          checks.push({ check: 'github-secrets', ok: true, verified: required });
        }
      } catch {
        warnings.push('Could not verify GitHub repository secrets via gh CLI (ensure repository remote and gh auth exist)');
      }
    }
  }

  const ok = errors.length === 0;
  return {
    ok,
    needsConfiguration,
    needsUserAction: !ok,
    repoRoot,
    siteDir: absSite,
    pluginName: deployCfg.pluginName,
    workerName: deployCfg.cloudflare?.workerName ?? null,
    customDomain: deployCfg.cloudflare?.customDomain || null,
    missingSecrets,
    errors,
    warnings,
    checks,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const opts = parseCliArgs(process.argv.slice(2));
  const result = validateDeployConfig(opts);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else if (result.ok) {
    console.log(
      `[validate-deploy-config] OK (${result.pluginName || 'template'} -> worker=${result.workerName || 'unset'}${result.customDomain ? `, domain=${result.customDomain}` : ''})`,
    );
    for (const w of result.warnings) console.warn(`[validate-deploy-config] WARN: ${w}`);
  } else {
    console.error('[validate-deploy-config] FAILED:');
    for (const e of result.errors) console.error(`  - ${e}`);
    for (const w of result.warnings) console.warn(`  ! WARN: ${w}`);
  }
  if (!result.ok) process.exit(1);
}
