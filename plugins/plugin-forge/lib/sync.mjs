// Sync helpers for canonical rulebook hub rules and @ryanhelms/* GitHub Packages dependencies.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { locateRulebookCli } from './scaffold.mjs';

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

export function syncRules({ repoDir, check = false, fetch = false, migrate = false, env = process.env }) {
  const absRepo = path.resolve(repoDir);
  const cli = locateRulebookCli(env);
  let migration = null;

  if (migrate) {
    if (!cli) {
      return {
        ok: false,
        mode: 'rulebook-config-migrate',
        error: 'Cannot migrate .rules/config.json to v3 because the rulebook CLI was not found locally.',
      };
    }
    try {
      const migrateStdout = execFileSync(
        process.execPath,
        [cli, 'config', 'migrate', '--repo', absRepo, '--apply'],
        { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] },
      );
      migration = JSON.parse(migrateStdout);
      if (fs.existsSync(path.join(absRepo, '.rules', 'sync.mjs'))) {
        execFileSync(
          process.execPath,
          [cli, 'init', '--repo', absRepo, '--embed-sync'],
          { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] },
        );
        migration.refreshedEmbeddedSync = true;
      }
    } catch (err) {
      const raw = err.stdout ? String(err.stdout).trim() : '';
      return {
        ok: false,
        mode: 'rulebook-config-migrate',
        error: err.stderr ? String(err.stderr).trim() : raw || err.message,
      };
    }
  }

  if (cli && fetch) {
    const args = [cli, 'hub', 'sync', '--repo', absRepo, '--fetch'];
    if (check) args.push('--check');
    try {
      const stdout = execFileSync(process.execPath, args, { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });
      return { ok: true, mode: 'rulebook-hub-sync', ...(migration ? { migration } : {}), result: JSON.parse(stdout) };
    } catch (err) {
      const rawStdout = err.stdout ? String(err.stdout).trim() : '';
      const rawStderr = err.stderr ? String(err.stderr).trim() : '';
      const combined = rawStderr || rawStdout || err.message;
      const needsMigration = isLegacyRulebookConfig(absRepo) || /v3 migration|config_migration_required/i.test(combined);
      let parsed = null;
      try {
        if (rawStdout) parsed = JSON.parse(rawStdout);
      } catch {
        // non-JSON stdout
      }
      return {
        ok: false,
        mode: 'rulebook-hub-sync',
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

  const embedded = path.join(absRepo, '.rules', 'sync.mjs');
  if (fs.existsSync(embedded)) {
    const args = [embedded];
    if (check) args.push('--check');
    try {
      const stdout = execFileSync(process.execPath, args, { cwd: absRepo, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });
      return { ok: true, mode: 'embedded-sync', ...(migration ? { migration } : {}), result: JSON.parse(stdout) };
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
    error: `Neither .rules/sync.mjs nor rulebook CLI was found for ${absRepo}.`,
  };
}

export function syncDeps({
  repoDir,
  dirs = ['.', 'site'],
  scope = '@ryanhelms',
  registry = 'https://npm.pkg.github.com',
  dryRun = false,
  env = process.env,
}) {
  const absRepo = path.resolve(repoDir);
  const scopePrefix = scope.endsWith('/') ? scope : `${scope}/`;
  const token = env.NODE_AUTH_TOKEN || env.GITHUB_TOKEN || '';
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
