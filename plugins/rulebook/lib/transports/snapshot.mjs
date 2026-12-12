// Canonical VirtualHubSnapshot builder & structured-clone IPC serializer/rehydrator.
// Normalizes streamed hub payloads from any transport (GitHub, Gist, GitLab, SSH, GDrive, S3/R2, HTTPS)
// into the exact data structures consumed by `lib/hub.mjs`.

import crypto from 'node:crypto';
import { parseFrontmatter } from '../frontmatter.mjs';
import { validatePolicyDocument } from '../policy.mjs';
import { slugFromRelPath, toPosix } from '../config.mjs';
import { normalizeVirtualRelPath } from './archive.mjs';
import { sanitizeTransportHubName } from './types.mjs';

const HUB_MANIFEST_FILE = 'rulebook-hub.json';

function normalizeExtendItem(raw) {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const colon = trimmed.indexOf(':');
    if (colon > 0) {
      const name = sanitizeTransportHubName(trimmed.slice(0, colon));
      const packs = trimmed
        .slice(colon + 1)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return { name, packs, include: [], exclude: [], hasExplicitSelection: true };
    }
    return { name: sanitizeTransportHubName(trimmed), include: [], exclude: [], hasExplicitSelection: false };
  }
  if (!raw || typeof raw !== 'object') return null;
  const name = raw.name ? sanitizeTransportHubName(raw.name) : null;
  if (!name) return null;
  const hasExplicitPacks = Array.isArray(raw.packs);
  const hasExplicitInclude = Array.isArray(raw.include) && raw.include.length > 0;
  return {
    name,
    ...(raw.remote ? { remote: String(raw.remote) } : {}),
    ...(raw.path ? { path: String(raw.path) } : {}),
    ...(raw.ref ? { ref: String(raw.ref) } : {}),
    ...(raw.transport ? { transport: String(raw.transport) } : {}),
    ...(hasExplicitPacks ? { packs: [...new Set(raw.packs.map(String))] } : {}),
    include: Array.isArray(raw.include)
      ? [...new Set(raw.include.map((p) => toPosix(String(p)).replace(/^rules\//, '')))]
      : [],
    exclude: Array.isArray(raw.exclude)
      ? [...new Set(raw.exclude.map((p) => toPosix(String(p)).replace(/^rules\//, '')))]
      : [],
    hasExplicitSelection: hasExplicitPacks || hasExplicitInclude,
  };
}

function computeSnapshotDigest(filesRecord) {
  const hash = crypto.createHash('sha256');
  for (const key of Object.keys(filesRecord).sort()) {
    hash.update(`${key}\0${filesRecord[key]}\0`, 'utf8');
  }
  return hash.digest('hex');
}

/**
 * Build a normalized `VirtualHubSnapshot` from in-memory `{ [relPath]: utf8Content }` files.
 * If `rulebook-hub.json` is omitted (e.g. a lightweight personal Gist or Google Drive folder of `.md` files),
 * synthesizes a deterministic virtual manifest and `base` pack automatically.
 *
 * @param {{
 *   files: Map<string, string> | Record<string, string>,
 *   locator: import('./types.mjs').HubLocator,
 *   hubNameHint?: string | null,
 *   revision?: string | null,
 *   etag?: string | null,
 *   fetchedAt?: string,
 * }} params
 * @returns {import('./types.mjs').VirtualHubSnapshot}
 */
export function buildVirtualHubSnapshot({
  files,
  locator,
  hubNameHint = null,
  revision = null,
  etag = null,
  fetchedAt = new Date().toISOString(),
}) {
  /** @type {Record<string, string>} */
  const filesRecord = {};
  const entries = files instanceof Map ? [...files.entries()] : Object.entries(files || {});
  for (const [rawKey, rawVal] of entries) {
    const norm = normalizeVirtualRelPath(rawKey);
    if (!norm) continue;
    filesRecord[norm] = String(rawVal ?? '');
  }

  let rawManifest = null;
  if (filesRecord[HUB_MANIFEST_FILE]) {
    try {
      rawManifest = JSON.parse(filesRecord[HUB_MANIFEST_FILE]);
    } catch (err) {
      throw new Error(`Invalid JSON in streamed ${HUB_MANIFEST_FILE} (${locator.canonical}): ${err.message}`);
    }
  }

  // Parse rules (`rules/**/*.md`)
  const ruleKeys = Object.keys(filesRecord)
    .filter((k) => k.startsWith('rules/') && k.toLowerCase().endsWith('.md'))
    .sort((a, b) => a.localeCompare(b));

  // If no files live under `rules/` AND `rulebook-hub.json` is absent, allow flat `.md` files (excluding README.md)
  if (!rawManifest && ruleKeys.length === 0) {
    for (const key of Object.keys(filesRecord).sort()) {
      if (key.toLowerCase().endsWith('.md') && key.toLowerCase() !== 'readme.md') {
        const promoted = `rules/${key}`;
        filesRecord[promoted] = filesRecord[key];
        ruleKeys.push(promoted);
      }
    }
  }

  const effectiveRevision = revision || computeSnapshotDigest(filesRecord).slice(0, 40);
  const shortRev = effectiveRevision.slice(0, 12);
  const resolvedHubName = sanitizeTransportHubName(
    rawManifest?.name || hubNameHint || locator.hubNameHint || 'remote-hub',
  );
  const virtualUri = `stream://${locator.transport}/${resolvedHubName}@${shortRev}`;

  const rules = ruleKeys.map((fullKey) => {
    const relPath = fullKey.slice('rules/'.length);
    const raw = filesRecord[fullKey];
    const parsed = parseFrontmatter(raw);
    const hasExplicitId = typeof parsed.data.id === 'string' && parsed.data.id.trim() !== '';
    const slug = hasExplicitId ? parsed.data.id : slugFromRelPath(relPath);
    return {
      relPath,
      sourcePath: `rules/${relPath}`,
      absPath: `${virtualUri}/rules/${relPath}`,
      slug,
      explicitId: hasExplicitId ? parsed.data.id : null,
      hasExplicitId,
      hubName: null,
      fromHub: false,
      locked: parsed.data.locked === true,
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
  const rulesByRel = new Map(rules.map((r) => [r.relPath, r]));

  // Parse policies (`policies/*.json`)
  const policyKeys = Object.keys(filesRecord)
    .filter((k) => k.startsWith('policies/') && !k.slice('policies/'.length).includes('/') && k.toLowerCase().endsWith('.json'))
    .sort((a, b) => a.localeCompare(b));

  const policies = policyKeys.map((fullKey) => {
    const fileName = fullKey.slice('policies/'.length);
    const raw = filesRecord[fullKey];
    try {
      const parsed = JSON.parse(raw);
      const check = validatePolicyDocument(parsed, `policies/${fileName}`);
      return {
        relPath: fileName,
        sourcePath: `policies/${fileName}`,
        absPath: `${virtualUri}/policies/${fileName}`,
        id: parsed.id || fileName.replace(/\.json$/i, ''),
        description: String(parsed.description || ''),
        locked: parsed.locked === true,
        harnesses: Array.isArray(parsed.harnesses) ? parsed.harnesses : null,
        rules: Array.isArray(parsed.rules) ? parsed.rules : [],
        raw,
        bytes: Buffer.byteLength(raw, 'utf8'),
        valid: check.ok,
        errors: check.errors,
      };
    } catch (err) {
      return {
        relPath: fileName,
        sourcePath: `policies/${fileName}`,
        absPath: `${virtualUri}/policies/${fileName}`,
        id: fileName.replace(/\.json$/i, ''),
        description: '',
        locked: false,
        harnesses: null,
        rules: [],
        raw,
        bytes: Buffer.byteLength(raw, 'utf8'),
        valid: false,
        errors: [`Failed to parse policies/${fileName}: ${err.message}`],
      };
    }
  });
  const policiesByRel = new Map(policies.map((p) => [p.relPath, p]));

  // Parse packs (`packs/*.json`)
  /** @type {Map<string, Object>} */
  const packsMap = new Map();
  const packKeys = Object.keys(filesRecord)
    .filter((k) => k.startsWith('packs/') && !k.slice('packs/'.length).includes('/') && k.toLowerCase().endsWith('.json'))
    .sort((a, b) => a.localeCompare(b));

  for (const fullKey of packKeys) {
    const fileName = fullKey.slice('packs/'.length);
    const parsed = JSON.parse(filesRecord[fullKey]);
    const name = parsed.name || fileName.replace(/\.json$/i, '');
    packsMap.set(name, {
      name,
      file: `packs/${fileName}`,
      description: String(parsed.description || ''),
      extends: Array.isArray(parsed.extends) ? parsed.extends.map(String) : [],
      rules: Array.isArray(parsed.rules) ? parsed.rules.map((r) => toPosix(String(r)).replace(/^rules\//, '')) : [],
      policies: Array.isArray(parsed.policies)
        ? parsed.policies.map((p) => {
            const clean = toPosix(String(p)).replace(/^policies\//, '');
            return clean.endsWith('.json') ? clean : `${clean}.json`;
          })
        : [],
    });
  }

  // Synthesize virtual `base` pack & manifest when streaming a manifest-less Gist / Drive folder / S3 bucket
  if (packsMap.size === 0 && (rules.length > 0 || policies.length > 0)) {
    const basePack = {
      name: 'base',
      file: 'packs/base.json',
      description: `Auto-discovered rules and policies from ${locator.canonical}`,
      extends: [],
      rules: rules.map((r) => r.relPath),
      policies: policies.map((p) => p.relPath),
    };
    packsMap.set('base', basePack);
    filesRecord['packs/base.json'] = `${JSON.stringify(basePack, null, 2)}\n`;
  }

  const manifest = rawManifest
    ? {
        ...rawManifest,
        name: sanitizeTransportHubName(rawManifest.name || resolvedHubName),
        version: rawManifest.version ?? 2,
        initialized: rawManifest.initialized !== false,
        defaultPacks: Array.isArray(rawManifest.defaultPacks) ? rawManifest.defaultPacks.map(String) : ['base'],
        requiredPacks: Array.isArray(rawManifest.requiredPacks)
          ? [...new Set(rawManifest.requiredPacks.map(String))]
          : [],
        extends: (Array.isArray(rawManifest.extends) ? rawManifest.extends : [])
          .map(normalizeExtendItem)
          .filter(Boolean),
      }
    : rules.length > 0 || policies.length > 0
      ? {
          version: 2,
          name: resolvedHubName,
          initialized: true,
          synthesized: true,
          description: `Streamed virtual Rulebook hub (${locator.canonical})`,
          defaultPacks: ['base'],
          requiredPacks: [],
          extends: [],
        }
      : null;

  if (!manifest) {
    throw new Error(
      `Streamed source "${locator.canonical}" contains neither ${HUB_MANIFEST_FILE} nor any canonical Markdown rule files`,
    );
  }

  if (!filesRecord[HUB_MANIFEST_FILE]) {
    filesRecord[HUB_MANIFEST_FILE] = `${JSON.stringify(manifest, null, 2)}\n`;
  }

  return {
    schemaVersion: 1,
    hubName: manifest.name,
    transport: locator.transport,
    sourceType: 'stream',
    virtualUri,
    canonicalLocator: locator.canonical,
    remote: locator.raw,
    ref: locator.ref || null,
    revision: effectiveRevision,
    etag: etag || null,
    fetchedAt,
    manifest,
    packsMap,
    rules,
    rulesByRel,
    policies,
    policiesByRel,
    files: filesRecord,
  };
}

/**
 * Ensure `Map` fields (`packsMap`, `rulesByRel`, `policiesByRel`) are hydrated after structured cloning across Worker ports.
 *
 * @param {any} snap
 * @returns {import('./types.mjs').VirtualHubSnapshot}
 */
export function rehydrateSnapshot(snap) {
  if (!snap || typeof snap !== 'object') return snap;
  if (!(snap.packsMap instanceof Map)) {
    snap.packsMap = new Map(Array.isArray(snap.packsMap) ? snap.packsMap : Object.entries(snap.packsMap || {}));
  }
  if (!(snap.rulesByRel instanceof Map)) {
    snap.rulesByRel = new Map((snap.rules || []).map((r) => [r.relPath, r]));
  }
  if (!(snap.policiesByRel instanceof Map)) {
    snap.policiesByRel = new Map((snap.policies || []).map((p) => [p.relPath, p]));
  }
  return snap;
}
