// Public facade, Factory/Registry, in-memory ETag/Snapshot cache, and synchronous Worker bridge
// for cloneless Rulebook Hub streaming transports.

import { MessageChannel, Worker, receiveMessageOnPort } from 'node:worker_threads';
import { ALL_STREAM_TRANSPORTS } from './providers.mjs';
import { rehydrateSnapshot } from './snapshot.mjs';
import {
  SUPPORTED_STREAM_TRANSPORTS,
  isStreamableRemote,
  parseHubLocator,
  sanitizeTransportHubName,
} from './types.mjs';

export {
  ALL_STREAM_TRANSPORTS,
  SUPPORTED_STREAM_TRANSPORTS,
  isStreamableRemote,
  parseHubLocator,
  sanitizeTransportHubName,
};
export {
  createTarArchive,
  createZipArchive,
  extractAutoArchive,
  extractTarEntries,
  extractZipEntries,
  isHubRelevantRelPath,
  normalizeVirtualRelPath,
} from './archive.mjs';
export { buildVirtualHubSnapshot, rehydrateSnapshot } from './snapshot.mjs';

const WORKER_URL = new URL('./worker.mjs', import.meta.url);
const DEFAULT_SYNC_TIMEOUT_MS = 30_000;

/** @type {Worker | null} */
let sharedWorker = null;

/** @type {Map<string, import('./types.mjs').VirtualHubSnapshot>} */
const SNAPSHOT_CACHE = new Map();

/** @type {Map<string, { snapshot: import('./types.mjs').VirtualHubSnapshot, locator: import('./types.mjs').HubLocator }>} */
const VIRTUAL_URI_INDEX = new Map();

function getSharedWorker() {
  if (!sharedWorker) {
    sharedWorker = new Worker(WORKER_URL);
    sharedWorker.unref();
    sharedWorker.on('error', () => {
      sharedWorker = null;
    });
    sharedWorker.on('exit', () => {
      sharedWorker = null;
    });
  }
  return sharedWorker;
}

function serializePlainEnv(env = process.env) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of Object.entries(env || {})) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

function buildCacheKey(locator, env = process.env) {
  const endpointSalt = [
    env?.RULEBOOK_GITHUB_API_URL || '',
    env?.RULEBOOK_GITLAB_API_URL || '',
    env?.RULEBOOK_GDRIVE_API_URL || '',
    env?.RULEBOOK_GDRIVE_DOWNLOAD_URL || '',
    env?.RULEBOOK_S3_ENDPOINT || '',
    env?.RULEBOOK_SSH_BIN || '',
  ].join('|');
  return `${locator.canonical}@${locator.ref || 'DEFAULT'}::${endpointSalt}`;
}

function indexSnapshot(locator, snapshot, env = process.env) {
  const hydrated = rehydrateSnapshot(snapshot);
  const key = buildCacheKey(locator, env);
  SNAPSHOT_CACHE.set(key, hydrated);
  VIRTUAL_URI_INDEX.set(hydrated.virtualUri, { snapshot: hydrated, locator });
  return hydrated;
}

/**
 * Look up a previously streamed `VirtualHubSnapshot` by its `stream://...` virtual URI.
 *
 * @param {string} virtualUri
 * @returns {{ snapshot: import('./types.mjs').VirtualHubSnapshot, locator: import('./types.mjs').HubLocator } | null}
 */
export function getSnapshotByVirtualUri(virtualUri) {
  if (typeof virtualUri !== 'string' || !virtualUri.startsWith('stream://')) return null;
  return VIRTUAL_URI_INDEX.get(virtualUri) || null;
}

/**
 * Clear the in-memory streamed snapshot cache (useful for tests or forced refreshes).
 */
export function clearStreamSnapshotCache() {
  SNAPSHOT_CACHE.clear();
  VIRTUAL_URI_INDEX.clear();
}

/**
 * Return the concrete `HubTransportAdapter` for a parsed `HubLocator`.
 *
 * @param {import('./types.mjs').HubLocator} locator
 * @returns {import('./types.mjs').HubTransportAdapter<import('./types.mjs').HubLocator> | null}
 */
export function resolveTransportAdapter(locator) {
  if (!locator) return null;
  return ALL_STREAM_TRANSPORTS.find((a) => a.canHandle(locator)) || null;
}

/**
 * List all supported cloneless streaming transports and their URI schemes, auth sources, and capabilities.
 */
export function listSupportedTransports() {
  return [
    {
      id: 'github',
      label: GitHubLabel(),
      supportsRead: true,
      supportsWrite: true,
      schemes: ['github:owner/repo[@ref][#subpath]', 'gh:owner/repo', 'https://github.com/owner/repo'],
      auth: ['RULEBOOK_GITHUB_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN', 'gh auth token', 'git credential fill', 'anonymous (public)'],
    },
    {
      id: 'gist',
      label: 'GitHub Gist Single-Request Stream (personal/secret rules without a repo)',
      supportsRead: true,
      supportsWrite: true,
      schemes: ['gist:<gistId>[@rev]', 'https://gist.github.com/<user>/<gistId>'],
      auth: ['RULEBOOK_GITHUB_TOKEN', 'GITHUB_TOKEN', 'GH_TOKEN', 'gh auth token', 'anonymous (public/secret link)'],
    },
    {
      id: 'gitlab',
      label: 'GitLab Repository Archive & Commits API Stream',
      supportsRead: true,
      supportsWrite: true,
      schemes: ['gitlab:group/repo[@ref][#subpath]', 'gl:group/repo', 'https://gitlab.com/group/repo'],
      auth: ['RULEBOOK_GITLAB_TOKEN', 'GITLAB_TOKEN', 'git credential fill', 'anonymous (public)'],
    },
    {
      id: 'ssh',
      label: 'OpenSSH & git-archive Tar Stream (git servers, VPS, NAS, homelabs)',
      supportsRead: true,
      supportsWrite: true,
      schemes: ['ssh://[user@]host[:port]/path[@ref][#subpath]', 'ssh:[user@]host:/path', 'user@host:org/repo.git'],
      auth: ['ssh-agent / ~/.ssh/config BatchMode keys'],
    },
    {
      id: 'gdrive',
      label: 'Google Drive v3 Folder & Zero-Auth Shared Archive Stream',
      supportsRead: true,
      supportsWrite: true,
      schemes: [
        'gdrive:<folder-or-file-id>',
        'gdrive://folder/<id>',
        'gdrive://file/<id>',
        'https://drive.google.com/drive/folders/<id>',
        'https://drive.google.com/file/d/<id>/view',
      ],
      auth: ['RULEBOOK_GDRIVE_TOKEN', 'GOOGLE_OAUTH_ACCESS_TOKEN', 'GOOGLE_API_KEY', 'gcloud auth', 'anonymous (shared .tar.gz/.zip link)'],
    },
    {
      id: 's3',
      label: 'AWS S3 & S3-Compatible (MinIO / B2) SigV4 Stream',
      supportsRead: true,
      supportsWrite: true,
      schemes: ['s3://bucket/hub.tar.gz', 's3://bucket/prefix/[#subpath]'],
      auth: ['AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY', 'RULEBOOK_S3_ACCESS_KEY_ID', 'anonymous (public bucket)'],
    },
    {
      id: 'r2',
      label: 'Cloudflare R2 SigV4 Stream',
      supportsRead: true,
      supportsWrite: true,
      schemes: ['r2://bucket/hub.tar.gz', 'r2://bucket/prefix/?account_id=<id>'],
      auth: ['R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY + R2_ACCOUNT_ID'],
    },
    {
      id: 'https',
      label: 'HTTPS Archive (.tar.gz / .zip) & Static Manifest Stream (Cloudflare Pages/Workers, CDNs)',
      supportsRead: true,
      supportsWrite: false,
      schemes: ['https://example.com/hub.tar.gz', 'https://example.com/hub.zip', 'https://example.com/rulebook-hub.json'],
      auth: ['RULEBOOK_HTTP_BEARER_TOKEN', 'anonymous'],
    },
  ];
}

function GitHubLabel() {
  return 'GitHub REST Tarball & Git Data API Stream (zero git clone)';
}

/**
 * Stream a remote hub asynchronously into a `VirtualHubSnapshot` (with ETag / in-memory caching).
 *
 * @param {string | import('./types.mjs').HubLocator} rawOrLocator
 * @param {{
 *   ref?: string | null,
 *   transportHint?: string | null,
 *   fetch?: boolean,
 *   hubNameOverride?: string | null,
 *   env?: NodeJS.ProcessEnv,
 * }} [options]
 * @returns {Promise<import('./types.mjs').VirtualHubSnapshot>}
 */
export async function streamHubSnapshot(
  rawOrLocator,
  { ref = null, transportHint = null, fetch = false, hubNameOverride = null, env = process.env } = {},
) {
  const locator =
    typeof rawOrLocator === 'string'
      ? parseHubLocator(rawOrLocator, { ref, transportHint, env })
      : rawOrLocator;
  if (!locator) {
    throw new Error(`Invalid hub remote locator: "${rawOrLocator}"`);
  }
  const adapter = resolveTransportAdapter(locator);
  if (!adapter) {
    throw new Error(`Unsupported streaming transport "${locator.transport}" for "${locator.raw}"`);
  }

  const key = buildCacheKey(locator, env);
  const cached = SNAPSHOT_CACHE.get(key) || null;
  if (cached && !fetch) {
    return applyHubNameOverride(cached, hubNameOverride);
  }

  const res = await adapter.fetchSnapshot(locator, {
    env,
    previousSnapshot: cached,
    fetch,
  });
  const snap = 'notModified' in res && res.notModified ? res.snapshot : res;
  const indexed = indexSnapshot(locator, snap, env);
  return applyHubNameOverride(indexed, hubNameOverride);
}

/**
 * Push a multi-file changeSet (`upserts` + `deletes` + `message`) directly to a remote hub asynchronously without cloning.
 *
 * @param {string | import('./types.mjs').HubLocator} rawOrLocator
 * @param {import('./types.mjs').HubWriteChangeSet} changeSet
 * @param {{
 *   ref?: string | null,
 *   transportHint?: string | null,
 *   currentSnapshot?: import('./types.mjs').VirtualHubSnapshot | null,
 *   env?: NodeJS.ProcessEnv,
 * }} [options]
 * @returns {Promise<import('./types.mjs').HubWriteResult>}
 */
export async function pushHubChanges(
  rawOrLocator,
  changeSet,
  { ref = null, transportHint = null, currentSnapshot = null, env = process.env } = {},
) {
  const locator =
    typeof rawOrLocator === 'string'
      ? parseHubLocator(rawOrLocator, { ref, transportHint, env })
      : rawOrLocator;
  if (!locator) {
    return { ok: false, transport: 'https', revision: null, error: `Invalid hub remote locator: "${rawOrLocator}"` };
  }
  const adapter = resolveTransportAdapter(locator);
  if (!adapter || !adapter.supportsWrite || typeof adapter.pushChanges !== 'function') {
    return {
      ok: false,
      transport: locator.transport,
      revision: null,
      error: `Transport "${locator.transport}" does not support cloneless remote writes`,
    };
  }
  const key = buildCacheKey(locator, env);
  const curr = currentSnapshot || SNAPSHOT_CACHE.get(key) || null;
  const res = await adapter.pushChanges(locator, changeSet, { env, currentSnapshot: curr });
  if (res.ok) {
    SNAPSHOT_CACHE.delete(key);
  }
  return res;
}

/**
 * Synchronous bridge over `Worker` + `Atomics.wait` for `streamHubSnapshot`.
 * Allows synchronous callers (`resolveHub`, `resolveHubGraph`, `pullHubRules`, `listHubCatalog`)
 * to stream remote hubs directly into RAM without spawning subprocesses or cloning to disk.
 *
 * @param {string | import('./types.mjs').HubLocator} rawOrLocator
 * @param {{
 *   ref?: string | null,
 *   transportHint?: string | null,
 *   fetch?: boolean,
 *   hubNameOverride?: string | null,
 *   timeoutMs?: number,
 *   env?: NodeJS.ProcessEnv,
 * }} [options]
 * @returns {import('./types.mjs').VirtualHubSnapshot}
 */
export function streamHubSnapshotSync(
  rawOrLocator,
  {
    ref = null,
    transportHint = null,
    fetch = false,
    hubNameOverride = null,
    timeoutMs = DEFAULT_SYNC_TIMEOUT_MS,
    env = process.env,
  } = {},
) {
  const locator =
    typeof rawOrLocator === 'string'
      ? parseHubLocator(rawOrLocator, { ref, transportHint, env })
      : rawOrLocator;
  if (!locator) {
    throw new Error(`Invalid hub remote locator: "${rawOrLocator}"`);
  }

  const key = buildCacheKey(locator, env);
  const cached = SNAPSHOT_CACHE.get(key) || null;
  if (cached && !fetch) {
    return applyHubNameOverride(cached, hubNameOverride);
  }

  const worker = getSharedWorker();
  const { port1: localPort, port2: replyPort } = new MessageChannel();
  const signalBuf = new SharedArrayBuffer(4);
  const signal = new Int32Array(signalBuf);

  worker.postMessage(
    {
      action: 'fetch',
      locator,
      previousSnapshot: cached,
      env: serializePlainEnv(env),
      replyPort,
      signalBuf,
    },
    [replyPort],
  );

  const waitRes = Atomics.wait(signal, 0, 0, timeoutMs);
  const msg = receiveMessageOnPort(localPort);
  localPort.close();

  if (waitRes === 'timed-out' && !msg) {
    throw new Error(`Timed out after ${timeoutMs}ms streaming hub "${locator.canonical}"`);
  }
  const payload = msg?.message;
  if (!payload || !payload.ok) {
    throw new Error(payload?.error || `Failed streaming hub "${locator.canonical}"`);
  }

  const rawResult = payload.result;
  const snap = rawResult && rawResult.notModified ? rawResult.snapshot : rawResult;
  const indexed = indexSnapshot(locator, snap, env);
  return applyHubNameOverride(indexed, hubNameOverride);
}

/**
 * Synchronous bridge over `Worker` + `Atomics.wait` for `pushHubChanges`.
 *
 * @param {string | import('./types.mjs').HubLocator} rawOrLocator
 * @param {import('./types.mjs').HubWriteChangeSet} changeSet
 * @param {{
 *   ref?: string | null,
 *   transportHint?: string | null,
 *   currentSnapshot?: import('./types.mjs').VirtualHubSnapshot | null,
 *   timeoutMs?: number,
 *   env?: NodeJS.ProcessEnv,
 * }} [options]
 * @returns {import('./types.mjs').HubWriteResult}
 */
export function pushHubChangesSync(
  rawOrLocator,
  changeSet,
  {
    ref = null,
    transportHint = null,
    currentSnapshot = null,
    timeoutMs = DEFAULT_SYNC_TIMEOUT_MS,
    env = process.env,
  } = {},
) {
  const locator =
    typeof rawOrLocator === 'string'
      ? parseHubLocator(rawOrLocator, { ref, transportHint, env })
      : rawOrLocator;
  if (!locator) {
    return { ok: false, transport: 'https', revision: null, error: `Invalid hub remote locator: "${rawOrLocator}"` };
  }

  const key = buildCacheKey(locator, env);
  const curr = currentSnapshot || SNAPSHOT_CACHE.get(key) || null;

  const worker = getSharedWorker();
  const { port1: localPort, port2: replyPort } = new MessageChannel();
  const signalBuf = new SharedArrayBuffer(4);
  const signal = new Int32Array(signalBuf);

  worker.postMessage(
    {
      action: 'push',
      locator,
      changeSet,
      currentSnapshot: curr,
      env: serializePlainEnv(env),
      replyPort,
      signalBuf,
    },
    [replyPort],
  );

  const waitRes = Atomics.wait(signal, 0, 0, timeoutMs);
  const msg = receiveMessageOnPort(localPort);
  localPort.close();

  if (waitRes === 'timed-out' && !msg) {
    return {
      ok: false,
      transport: locator.transport,
      revision: null,
      error: `Timed out after ${timeoutMs}ms pushing changes to "${locator.canonical}"`,
    };
  }
  const payload = msg?.message;
  if (!payload || !payload.ok) {
    return {
      ok: false,
      transport: locator.transport,
      revision: null,
      error: payload?.error || `Failed pushing changes to "${locator.canonical}"`,
    };
  }
  if (payload.result?.ok) {
    SNAPSHOT_CACHE.delete(key);
  }
  return payload.result;
}

function applyHubNameOverride(snapshot, hubNameOverride) {
  if (!hubNameOverride) return snapshot;
  const clean = sanitizeTransportHubName(hubNameOverride);
  if (!clean || clean === snapshot.hubName) return snapshot;
  return {
    ...snapshot,
    hubName: clean,
  };
}
