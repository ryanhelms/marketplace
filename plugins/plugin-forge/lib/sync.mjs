// Sync helpers for canonical rulebook hub rules, @ryanhelms/* GitHub Packages dependencies, and vendor.json checks.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runRulebookCliFallback } from './scaffold.mjs';
import { RulebookEnginePort, SecretProviderPort } from './spi-port.mjs';

function compareSemver(a, b) {
  const pa = a.split('-')[0].split('.').map(Number);
  const pb = b.split('-')[0].split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function isLegacyRulebookConfig(absRepo) {
  const cfgPath = path.join(absRepo, '.rules', 'config.json');
  if (!fs.existsSync(cfgPath)) return false;
  try {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return (cfg.version ?? 1) < 3 || Object.prototype.hasOwnProperty.call(cfg, 'hub');
  } catch {
    return false;
  }
}

export function syncRules({
  repoDir,
  check = false,
  fetch = false,
  migrate = false,
  env = process.env,
  rulebookProvider = null,
}) {
  const absRepo = path.resolve(repoDir);
  let migration = null;

  if (migrate) {
    const migOut = runRulebookCliFallback(['config', 'migrate', '--repo', absRepo, '--apply'], { cwd: absRepo, env });
    if (!migOut.invoked) {
      return {
        ok: false,
        mode: 'rulebook-config-migrate',
        error: 'Cannot migrate .rules/config.json to v3 because no rulebook CLI was found on PATH or npx.',
      };
    }
    if (migOut.status !== 0 || migOut.error) {
      const raw = migOut.stdout ? String(migOut.stdout).trim() : '';
      return {
        ok: false,
        mode: 'rulebook-config-migrate',
        error: migOut.stderr ? String(migOut.stderr).trim() : raw || migOut.error?.message || `rulebook migrate exited ${migOut.status}`,
      };
    }
    try {
      migration = JSON.parse(String(migOut.stdout || '').trim());
    } catch (err) {
      return {
        ok: false,
        mode: 'rulebook-config-migrate',
        error: `Invalid JSON from rulebook config migrate: ${err.message}`,
      };
    }
    if (fs.existsSync(path.join(absRepo, '.rules', 'sync.mjs'))) {
      const initOut = runRulebookCliFallback(['init', '--repo', absRepo, '--embed-sync'], { cwd: absRepo, env });
      if (initOut.invoked && initOut.status === 0) {
        migration.refreshedEmbeddedSync = true;
      }
    }
  }

  // 1. Consult rulebook-engine@0.1 SPI provider first (status, effective-rules, sync).
  const port = new RulebookEnginePort({ env, workspaceRoot: absRepo, provider: rulebookProvider });
  let spiStatus = null;
  let spiEffectiveRules = null;
  if (port.hasProvider()) {
    const statusRes = port.status({ repoRoot: absRepo });
    if (statusRes.ok) spiStatus = statusRes.result;
    const effRes = port.effectiveRules({ repoRoot: absRepo, scope: 'merged' });
    if (effRes.ok) spiEffectiveRules = effRes.result;

    const syncRes = port.sync({ repoRoot: absRepo, checkOnly: Boolean(check), fetch: Boolean(fetch) });
    if (syncRes.ok) {
      return {
        ok: Boolean(syncRes.result?.synced),
        mode: 'spi',
        contract: 'rulebook-engine@0.1',
        provider: syncRes.provider,
        transport: syncRes.transport,
        ...(migration ? { migration } : {}),
        status: spiStatus,
        effectiveRules: spiEffectiveRules,
        result: syncRes.result,
      };
    }

    if (syncRes.error?.code !== 'UNSUPPORTED_OP') {
      return {
        ok: false,
        mode: 'spi',
        contract: 'rulebook-engine@0.1',
        provider: syncRes.provider,
        transport: syncRes.transport,
        ...(migration ? { migration } : {}),
        status: spiStatus,
        effectiveRules: spiEffectiveRules,
        error: syncRes.error?.message || 'rulebook-engine@0.1 sync failed',
      };
    }
  }

  // 2. Zero-provider (or UNSUPPORTED_OP sync) fallback: PATH / npx CLI when fetch is requested.
  if (fetch) {
    const args = ['hub', 'sync', '--repo', absRepo, '--fetch'];
    if (check) args.push('--check');
    const fetchOut = runRulebookCliFallback(args, { cwd: absRepo, env });
    if (fetchOut.invoked) {
      const rawStdout = fetchOut.stdout ? String(fetchOut.stdout).trim() : '';
      const rawStderr = fetchOut.stderr ? String(fetchOut.stderr).trim() : '';
      if (fetchOut.status === 0 && !fetchOut.error) {
        try {
          return {
            ok: true,
            mode: 'path-fallback',
            cli: fetchOut.runner,
            ...(migration ? { migration } : {}),
            ...(spiStatus ? { status: spiStatus } : {}),
            ...(spiEffectiveRules ? { effectiveRules: spiEffectiveRules } : {}),
            result: JSON.parse(rawStdout),
          };
        } catch {
          return { ok: true, mode: 'path-fallback', cli: fetchOut.runner, ...(migration ? { migration } : {}), result: { raw: rawStdout } };
        }
      }
      const combined = rawStderr || rawStdout || fetchOut.error?.message || `rulebook hub sync exited ${fetchOut.status}`;
      const needsMigration = isLegacyRulebookConfig(absRepo) || /v3 migration|config_migration_required/i.test(combined);
      let parsed = null;
      try {
        if (rawStdout) parsed = JSON.parse(rawStdout);
      } catch {
        // non-JSON stdout
      }
      return {
        ok: false,
        mode: 'path-fallback',
        ...(migration ? { migration } : {}),
        ...(needsMigration
          ? {
              needsMigration: true,
              remediation:
                'Run forge_sync_rules(migrate: true, fetch: true) or `rulebook config migrate --repo . --apply && rulebook init --repo . --embed-sync`.',
            }
          : {}),
        ...(parsed ? { result: parsed } : {}),
        error: combined,
      };
    }
  }

  // 3. Embedded repo-local .rules/sync.mjs fallback.
  const embedded = path.join(absRepo, '.rules', 'sync.mjs');
  if (fs.existsSync(embedded)) {
    const args = [embedded];
    if (check) args.push('--check');
    try {
      const stdout = execFileSync(process.execPath, args, { cwd: absRepo, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });
      return {
        ok: true,
        mode: 'embedded-sync',
        ...(migration ? { migration } : {}),
        ...(spiStatus ? { status: spiStatus } : {}),
        ...(spiEffectiveRules ? { effectiveRules: spiEffectiveRules } : {}),
        result: JSON.parse(stdout),
      };
    } catch (err) {
      const raw = err.stdout ? String(err.stdout).trim() : '';
      const rawStderr = err.stderr ? String(err.stderr).trim() : '';
      const needsMigration =
        isLegacyRulebookConfig(absRepo) || /v3 migration|config_migration_required/i.test(`${rawStderr}\n${raw}`);
      try {
        return {
          ok: false,
          mode: 'embedded-sync',
          ...(migration ? { migration } : {}),
          ...(needsMigration ? { needsMigration: true } : {}),
          result: JSON.parse(raw),
        };
      } catch {
        return {
          ok: false,
          mode: 'embedded-sync',
          ...(migration ? { migration } : {}),
          ...(needsMigration
            ? {
                needsMigration: true,
                remediation:
                  'Run forge_sync_rules(migrate: true, fetch: true) or `rulebook config migrate --repo . --apply && rulebook init --repo . --embed-sync`.',
              }
            : {}),
          error: rawStderr || err.message,
        };
      }
    }
  }

  return {
    ok: false,
    ...(migration ? { migration } : {}),
    ...(spiStatus ? { status: spiStatus } : {}),
    ...(spiEffectiveRules ? { effectiveRules: spiEffectiveRules } : {}),
    error: `No rulebook-engine@0.1 SPI provider, .rules/sync.mjs, or rulebook CLI on PATH/npx was found for ${absRepo}.`,
  };
}

export function syncDeps({
  repoDir,
  dirs = ['.', 'site'],
  scope = '@ryanhelms',
  registry = 'https://npm.pkg.github.com',
  dryRun = false,
  env = process.env,
  secretProvider = null,
}) {
  const absRepo = path.resolve(repoDir);
  const scopePrefix = scope.endsWith('/') ? scope : `${scope}/`;
  let token = env.NODE_AUTH_TOKEN || env.GITHUB_TOKEN || '';
  if (!token) {
    const secretPort = new SecretProviderPort({ env, workspaceRoot: absRepo, provider: secretProvider });
    if (secretPort.hasProvider()) {
      const health = secretPort.health({ namespace: 'plugin-deploy' });
      if (health.ok && health.result?.ok) {
        const resolved = secretPort.resolveEnv({
          names: ['PACKAGES_READ_TOKEN', 'NODE_AUTH_TOKEN', 'GITHUB_TOKEN'],
          namespace: 'plugin-deploy',
          repoRoot: absRepo,
        });
        if (resolved.ok && resolved.result?.env) {
          token =
            resolved.result.env.PACKAGES_READ_TOKEN ||
            resolved.result.env.NODE_AUTH_TOKEN ||
            resolved.result.env.GITHUB_TOKEN ||
            '';
        }
      }
    }
  }
  const host = registry.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'plugin-forge-deps-'));
  const npmrcPath = path.join(tmpDir, '.npmrc');
  const lines = [`${scope}:registry=${registry}`];
  if (token) lines.push(`//${host}/:_authToken=${token}`);
  fs.writeFileSync(npmrcPath, `${lines.join('\n')}\n`, { mode: 0o600 });

  const cache = new Map();
  const changes = [];
  const errors = [];

  try {
    for (const rel of dirs) {
      const pkgPath = path.resolve(absRepo, rel, 'package.json');
      if (!fs.existsSync(pkgPath)) continue;
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      let dirty = false;

      for (const section of ['dependencies', 'devDependencies', 'optionalDependencies']) {
        const deps = pkg[section];
        if (!deps || typeof deps !== 'object') continue;
        for (const [name, spec] of Object.entries(deps)) {
          if (!name.startsWith(scopePrefix) || typeof spec !== 'string') continue;
          const m = spec.match(/^([\^~]?)(\d+\.\d+\.\d+)$/);
          if (!m) continue;
          const [, prefix, cur] = m;

          if (!cache.has(name)) {
            try {
              const latest = execFileSync(
                'npm',
                ['view', name, 'version', '--registry', registry, '--userconfig', npmrcPath],
                { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env },
              ).trim();
              cache.set(name, /^\d+\.\d+\.\d+$/.test(latest) ? latest : null);
            } catch (err) {
              cache.set(name, null);
              errors.push(`Could not query ${name}: ${err.stderr ? String(err.stderr).trim() : err.message}`);
            }
          }

          const latest = cache.get(name);
          if (!latest || compareSemver(latest, cur) <= 0) continue;
          const next = `${prefix}${latest}`;
          deps[name] = next;
          dirty = true;
          changes.push({ dir: rel, section, pkg: name, from: spec, to: next });
        }
      }

      if (dirty && !dryRun) {
        fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return {
    ok: errors.length === 0,
    dryRun,
    repoDir: absRepo,
    updated: changes.length > 0,
    changes,
    errors,
  };
}

export function vendorPlugin({ repoDir, checkOnly = false } = {}) {
  const absRepo = path.resolve(repoDir);
  const vendorPath = path.join(absRepo, 'vendor.json');
  if (!fs.existsSync(vendorPath)) {
    return { ok: false, vendoredCount: 0, updatedFiles: [], error: 'Missing vendor.json' };
  }
  let vendorCfg;
  try {
    vendorCfg = JSON.parse(fs.readFileSync(vendorPath, 'utf8'));
  } catch (err) {
    return { ok: false, vendoredCount: 0, updatedFiles: [], error: `Invalid vendor.json: ${err.message}` };
  }
  const outputs = Array.isArray(vendorCfg.output) ? vendorCfg.output : [];
  const present = [];
  const missing = [];
  for (const rel of outputs) {
    if (fs.existsSync(path.join(absRepo, rel))) present.push(rel);
    else missing.push(rel);
  }
  return {
    ok: vendorCfg.enabled !== false && missing.length === 0,
    checkOnly: Boolean(checkOnly),
    vendoredCount: present.length,
    updatedFiles: [],
    ...(missing.length > 0 ? { missingOutputs: missing } : {}),
  };
}
