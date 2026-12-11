// Lockstep semantic version inspection and bumping across multi-harness plugin and website manifests.
import fs from 'node:fs';
import path from 'node:path';

export const MANIFEST_PATHS = [
  '.claude-plugin/plugin.json',
  '.codex-plugin/plugin.json',
  '.antigravity-plugin/plugin.json',
  'capabilities.json',
  'package.json',
  'site/package.json',
  'site/plugin.site.json',
];

export function isValidSemver(v) {
  return /^\d+\.\d+\.\d+$/.test(String(v ?? '').trim());
}

export function computeNextVersion(current, bump) {
  const cleanCurrent = String(current ?? '').replace(/^v/, '').trim();
  if (!isValidSemver(cleanCurrent)) {
    throw new Error(`Current version "${current}" is not valid X.Y.Z semver`);
  }
  const cleanBump = String(bump ?? '').replace(/^v/, '').trim();
  if (isValidSemver(cleanBump)) return cleanBump;

  const [maj, min, pat] = cleanCurrent.split('.').map(Number);
  if (cleanBump === 'major') return `${maj + 1}.0.0`;
  if (cleanBump === 'minor') return `${maj}.${min + 1}.0`;
  if (cleanBump === 'patch') return `${maj}.${min}.${pat + 1}`;
  throw new Error(`Unsupported bump target "${bump}": use patch, minor, major, or X.Y.Z`);
}

export function readVersionState(repoDir) {
  const absRepo = path.resolve(repoDir);
  const found = {};
  for (const rel of MANIFEST_PATHS) {
    const abs = path.join(absRepo, rel);
    if (!fs.existsSync(abs)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(abs, 'utf8'));
      found[rel] = parsed.version ?? null;
    } catch {
      found[rel] = '<invalid-json>';
    }
  }
  const versions = Object.values(found).filter((v) => v !== null);
  const unique = [...new Set(versions)];
  return {
    repoDir: absRepo,
    manifests: found,
    primaryVersion: found['.claude-plugin/plugin.json'] ?? unique[0] ?? null,
    inSync: unique.length <= 1 && !unique.includes('<invalid-json>'),
    uniqueVersions: unique,
  };
}

export function bumpVersion({ repoDir, bump, releaseNote = '', dryRun = false }) {
  const absRepo = path.resolve(repoDir);
  const state = readVersionState(absRepo);
  if (!state.primaryVersion) {
    return {
      ok: false,
      error: `No versioned manifest found in ${absRepo} (expected .claude-plugin/plugin.json or package.json)`,
    };
  }

  let nextVersion;
  try {
    nextVersion = computeNextVersion(state.primaryVersion, bump);
  } catch (err) {
    return { ok: false, error: err.message };
  }

  const updated = [];
  const today = new Date().toISOString().slice(0, 10);

  for (const rel of MANIFEST_PATHS) {
    const abs = path.join(absRepo, rel);
    if (!fs.existsSync(abs)) continue;
    const data = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const prev = data.version ?? null;
    data.version = nextVersion;

    if (rel === 'site/plugin.site.json' && releaseNote) {
      data.releases = Array.isArray(data.releases) ? data.releases : [];
      const existingIdx = data.releases.findIndex((r) => r.version === nextVersion);
      const entry = { version: nextVersion, date: today, summary: releaseNote.trim() };
      if (existingIdx >= 0) data.releases[existingIdx] = entry;
      else data.releases.unshift(entry);
    }

    if (!dryRun) {
      fs.writeFileSync(abs, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    }
    updated.push({ file: rel, from: prev, to: nextVersion });
  }

  return {
    ok: true,
    dryRun,
    repoDir: absRepo,
    from: state.primaryVersion,
    to: nextVersion,
    updated,
  };
}
