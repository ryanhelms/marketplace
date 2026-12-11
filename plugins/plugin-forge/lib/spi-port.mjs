// Zero-dependency Harness SPI v0.2 IoC Consumer & Provider Port for plugin-forge.
// Consumes rulebook-engine@0.1 & secret-provider@0.1 via typed Ports/Adapters without coupling to
// concrete sibling plugin paths, and registers plugin-forge as a plugin-lifecycle@0.1 provider.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PLUGIN_PKG = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8'));

export const SPI_VERSION = '0.2';
export const RULEBOOK_ENGINE_CONTRACT = 'rulebook-engine@0.1';
export const RULEBOOK_ENGINE_VERSION = '0.1.0';
export const RULEBOOK_ENGINE_RANGE = '^0.1.0';
export const SECRET_PROVIDER_CONTRACT = 'secret-provider@0.1';
export const SECRET_PROVIDER_VERSION = '0.1.0';
export const SECRET_PROVIDER_RANGE = '^0.1.0';
export const PLUGIN_LIFECYCLE_CONTRACT = 'plugin-lifecycle@0.1';
export const PLUGIN_LIFECYCLE_VERSION = '0.1.0';
export const PLUGIN_LIFECYCLE_ID = 'plugin-forge';

const RULEBOOK_ENGINE_BIND_ENV = 'HARNESS_SPI_BIND_RULEBOOK_ENGINE_V0_1';
const SECRET_PROVIDER_BIND_ENV = 'HARNESS_SPI_BIND_SECRET_PROVIDER_V0_1';

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

function parseSemverLite(v) {
  const m = String(v || '').trim().match(SEMVER_RE);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ? m[4].split('.') : [] };
}

function cmpSemverLite(a, b) {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (a.pre.length === 0 && b.pre.length === 0) return 0;
  if (a.pre.length === 0) return 1;
  if (b.pre.length === 0) return -1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i += 1) {
    if (i >= a.pre.length) return -1;
    if (i >= b.pre.length) return 1;
    if (a.pre[i] === b.pre[i]) continue;
    const an = /^\d+$/.test(a.pre[i]);
    const bn = /^\d+$/.test(b.pre[i]);
    if (an && bn) return Number(a.pre[i]) - Number(b.pre[i]);
    if (an) return -1;
    if (bn) return 1;
    return a.pre[i] < b.pre[i] ? -1 : 1;
  }
  return 0;
}

function satisfiesRangeLite(version, range) {
  if (!range || range === '*') return true;
  const sv = typeof version === 'string' ? parseSemverLite(version) : version;
  if (!sv) return false;
  for (const branch of String(range).split('||')) {
    const tokens = branch.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    let ok = true;
    let preMatch = false;
    for (const tok of tokens) {
      if (tok === '*' || tok === 'x' || tok === 'X') continue;
      const m = tok.match(/^(<=|>=|<|>|=|\^|~)?(.+)$/);
      if (!m) {
        ok = false;
        break;
      }
      const op = m[1] || '=';
      const tv = parseSemverLite(m[2]);
      if (!tv) {
        ok = false;
        break;
      }
      if (tv.pre.length > 0 && tv.major === sv.major && tv.minor === sv.minor && tv.patch === sv.patch) preMatch = true;
      if (op === '^') {
        const upper =
          tv.major > 0
            ? { major: tv.major + 1, minor: 0, patch: 0, pre: [] }
            : tv.minor > 0
              ? { major: 0, minor: tv.minor + 1, patch: 0, pre: [] }
              : { major: 0, minor: 0, patch: tv.patch + 1, pre: [] };
        if (cmpSemverLite(sv, tv) < 0 || cmpSemverLite(sv, upper) >= 0) ok = false;
      } else if (op === '~') {
        const upper = { major: tv.major, minor: tv.minor + 1, patch: 0, pre: [] };
        if (cmpSemverLite(sv, tv) < 0 || cmpSemverLite(sv, upper) >= 0) ok = false;
      } else {
        const cmp = cmpSemverLite(sv, tv);
        if (
          (op === '=' && cmp !== 0) ||
          (op === '>' && cmp <= 0) ||
          (op === '>=' && cmp < 0) ||
          (op === '<' && cmp >= 0) ||
          (op === '<=' && cmp > 0)
        ) {
          ok = false;
        }
      }
      if (!ok) break;
    }
    if (ok && (sv.pre.length === 0 || preMatch)) return true;
  }
  return false;
}

function channelEpochMatches(contractId, contractVersion) {
  const epoch = String(contractId).split('@')[1] || '';
  const sv = parseSemverLite(contractVersion);
  if (!sv || !epoch) return false;
  if (/^0\.\d+$/.test(epoch)) {
    return sv.major === 0 && sv.minor === Number(epoch.split('.')[1]);
  }
  return sv.major === Number(epoch);
}

export function resolveSpiHome(env = process.env) {
  if (env.HARNESS_SPI_HOME && String(env.HARNESS_SPI_HOME).trim()) {
    return path.resolve(String(env.HARNESS_SPI_HOME).trim());
  }
  if (env.XDG_CONFIG_HOME && String(env.XDG_CONFIG_HOME).trim()) {
    return path.resolve(String(env.XDG_CONFIG_HOME).trim(), 'harness-spi');
  }
  const home = path.resolve(env.HOME || env.USERPROFILE || os.homedir());
  if (process.platform === 'win32' && env.LOCALAPPDATA) {
    return path.resolve(env.LOCALAPPDATA, 'harness-spi');
  }
  return path.join(home, '.config', 'harness-spi');
}

function spiContractDir(contractId, env = process.env) {
  return path.join(resolveSpiHome(env), 'contracts', contractId.replace(/\//g, '__'));
}

function readJsonSafe(file) {
  if (!file || !fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeJsonAtomic(file, payload) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, file);
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(file, 0o600);
    } catch {
      // ignore chmod errors on virtual filesystems
    }
  }
  return file;
}

function checkDescriptorPerms(file) {
  if (process.platform === 'win32') return { ok: true };
  try {
    const st = fs.lstatSync(file);
    if (st.isSymbolicLink()) return { ok: false, reason: 'invalid-permissions: symlink rejected' };
    if (typeof process.getuid === 'function' && st.uid !== process.getuid()) {
      return { ok: false, reason: 'invalid-permissions: uid mismatch' };
    }
    if ((st.mode & 0o022) !== 0) return { ok: false, reason: 'invalid-permissions: group/world writable' };
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

function expandTilde(val, env = process.env) {
  if (typeof val !== 'string') return val;
  const home = path.resolve(env.HOME || env.USERPROFILE || os.homedir());
  if (val === '~') return home;
  if (val.startsWith('~/') || val.startsWith('~\\')) return path.join(home, val.slice(2));
  return val;
}

function getTransportCfg(desc, kind) {
  if (desc?.transport === kind && desc[kind]) return desc[kind];
  if (desc?.transports && desc.transports[kind]) return desc.transports[kind];
  return null;
}

// EIP Envelope Wrapper: builds canonical SPI v0.2 request envelopes.
function buildWireRequest({ contractId, contractVersion, op, params = {}, env = process.env, workspaceRoot = null }) {
  return {
    spi: SPI_VERSION,
    id: `pf_${crypto.randomBytes(4).toString('hex')}`,
    contract: contractId,
    contractVersion,
    op,
    params,
    context: {
      caller: `${PLUGIN_LIFECYCLE_ID}@${PLUGIN_PKG.version}`,
      workspace: workspaceRoot || params?.repoRoot || null,
      spiHome: resolveSpiHome(env),
    },
  };
}

// GoF Adapter hierarchy: TransportAdapter -> Injected / Exec / State / Hybrid.
class TransportAdapter {
  constructor(id, transport) {
    this.id = id;
    this.transport = transport;
  }

  invoke(_contractId, _contractVersion, _op, _params, _ctx) {
    throw new Error('TransportAdapter.invoke() must be implemented by concrete adapter');
  }
}

class InjectedTransportAdapter extends TransportAdapter {
  constructor(provider) {
    super(provider.id || 'injected-provider', 'injected');
    this.provider = provider;
  }

  invoke(contractId, _contractVersion, op, params) {
    try {
      const fn =
        typeof this.provider.invoke === 'function'
          ? (p) => this.provider.invoke(op, p)
          : typeof this.provider[op] === 'function'
            ? (p) => this.provider[op](p)
            : null;
      if (!fn) {
        return {
          ok: false,
          contract: contractId,
          provider: this.id,
          transport: 'injected',
          error: { code: 'UNSUPPORTED_OP', message: `Injected provider "${this.id}" does not implement "${op}"`, retryable: false },
        };
      }
      const raw = fn(params || {});
      if (raw && typeof raw.then === 'function') {
        return {
          ok: false,
          contract: contractId,
          provider: this.id,
          transport: 'injected',
          error: { code: 'INTERNAL', message: `Injected provider "${this.id}" returned async Promise in sync port`, retryable: false },
        };
      }
      if (raw && typeof raw === 'object' && typeof raw.ok === 'boolean' && ('result' in raw || 'error' in raw)) {
        if (raw.ok) {
          return { ok: true, contract: contractId, provider: raw.provider || this.id, transport: 'injected', result: raw.result };
        }
        return {
          ok: false,
          contract: contractId,
          provider: raw.provider || this.id,
          transport: 'injected',
          error: raw.error || { code: 'INTERNAL', message: `Provider "${this.id}" returned ok: false` },
        };
      }
      return { ok: true, contract: contractId, provider: this.id, transport: 'injected', result: raw };
    } catch (err) {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'injected',
        error: { code: 'INTERNAL', message: err?.message || String(err), retryable: false },
      };
    }
  }
}

class ExecTransportAdapter extends TransportAdapter {
  constructor(descriptor) {
    super(descriptor.id, 'exec');
    this.execCfg = getTransportCfg(descriptor, 'exec');
  }

  invoke(contractId, contractVersion, op, params, { env, workspaceRoot }) {
    const command = this.execCfg?.command;
    const args = Array.isArray(this.execCfg?.args) ? this.execCfg.args : [];
    const extraEnv = this.execCfg?.env && typeof this.execCfg.env === 'object' ? this.execCfg.env : {};
    const timeoutMs = Math.max(100, Number(this.execCfg?.timeoutMs) || 5000);
    if (!command) {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error: { code: 'UNAVAILABLE', message: `Provider "${this.id}" missing exec.command`, retryable: true },
      };
    }

    const req = buildWireRequest({ contractId, contractVersion, op, params, env, workspaceRoot });
    const out = spawnSync(command, args, {
      env: { ...env, ...extraEnv, HARNESS_SPI_VERSION: SPI_VERSION },
      input: `${JSON.stringify(req)}\n`,
      encoding: 'utf8',
      timeout: timeoutMs,
      shell: false,
    });

    if (out.error) {
      const isTimeout = out.error.code === 'ETIMEDOUT' || out.signal === 'SIGTERM';
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error: {
          code: isTimeout ? 'TIMEOUT' : 'UNAVAILABLE',
          message: out.error.message || `Exec failed for "${this.id}"`,
          retryable: true,
        },
      };
    }
    if (out.signal) {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error: {
          code: out.signal === 'SIGTERM' ? 'TIMEOUT' : 'INTERNAL',
          message: `Provider "${this.id}" terminated by signal ${out.signal}`,
          retryable: false,
        },
      };
    }
    if (out.status !== 0) {
      const stderr = String(out.stderr || '').trim();
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error: {
          code: 'INTERNAL',
          message: stderr ? `Provider "${this.id}" exited ${out.status}: ${stderr}` : `Provider "${this.id}" exited ${out.status}`,
          retryable: false,
        },
      };
    }

    const rawOut = String(out.stdout || '').trim();
    if (!rawOut) {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error: { code: 'SCHEMA_MISMATCH', message: `Provider "${this.id}" produced empty stdout`, retryable: false },
      };
    }

    let parsed;
    try {
      const lines = rawOut.split('\n').map((l) => l.trim()).filter(Boolean);
      parsed = JSON.parse(lines[lines.length - 1]);
    } catch (err) {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error: { code: 'SCHEMA_MISMATCH', message: `Provider "${this.id}" emitted invalid JSON: ${err.message}`, retryable: false },
      };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error: { code: 'SCHEMA_MISMATCH', message: `Provider "${this.id}" response must be a JSON object`, retryable: false },
      };
    }
    if (parsed.ok !== true) {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'exec',
        error:
          parsed.error && typeof parsed.error === 'object'
            ? parsed.error
            : { code: 'INTERNAL', message: `Provider "${this.id}" returned ok: false`, retryable: false },
      };
    }
    return { ok: true, contract: contractId, provider: this.id, transport: 'exec', result: parsed.result };
  }
}

class StateTransportAdapter extends TransportAdapter {
  constructor(descriptor) {
    super(descriptor.id, 'state');
    this.stateCfg = getTransportCfg(descriptor, 'state');
    this.staticCfg = getTransportCfg(descriptor, 'static') || descriptor.static || null;
  }

  invoke(contractId, _contractVersion, op, _params, { env }) {
    if (this.staticCfg && Object.prototype.hasOwnProperty.call(this.staticCfg, op)) {
      return { ok: true, contract: contractId, provider: this.id, transport: 'static', result: this.staticCfg[op] };
    }
    const regFile = this.stateCfg?.registryFile ? expandTilde(this.stateCfg.registryFile, env) : null;
    const state = readJsonSafe(regFile);
    if (!state || typeof state !== 'object') {
      return {
        ok: false,
        contract: contractId,
        provider: this.id,
        transport: 'state',
        error: { code: 'UNAVAILABLE', message: `State file unavailable for "${this.id}"`, retryable: true },
      };
    }
    if (Object.prototype.hasOwnProperty.call(state, op)) {
      return { ok: true, contract: contractId, provider: this.id, transport: 'state', result: state[op] };
    }
    return {
      ok: false,
      contract: contractId,
      provider: this.id,
      transport: 'state',
      error: { code: 'UNSUPPORTED_OP', message: `State projection for "${this.id}" has no "${op}"`, retryable: false },
    };
  }
}

class HybridTransportAdapter extends TransportAdapter {
  constructor(descriptor) {
    super(descriptor.id, 'hybrid');
    this.stateAdapter = getTransportCfg(descriptor, 'state') || getTransportCfg(descriptor, 'static')
      ? new StateTransportAdapter(descriptor)
      : null;
    this.execAdapter = getTransportCfg(descriptor, 'exec') ? new ExecTransportAdapter(descriptor) : null;
  }

  invoke(contractId, contractVersion, op, params, ctx) {
    // Only project read-only status/effective-rules from state when no repoRoot override requires live evaluation
    const isReadOnlyProjection = (op === 'status' || op === 'effective-rules') && !params?.repoRoot;
    if (isReadOnlyProjection && this.stateAdapter) {
      const stateOut = this.stateAdapter.invoke(contractId, contractVersion, op, params, ctx);
      if (stateOut.ok) return stateOut;
    }
    if (this.execAdapter) {
      return this.execAdapter.invoke(contractId, contractVersion, op, params, ctx);
    }
    if (this.stateAdapter) {
      return this.stateAdapter.invoke(contractId, contractVersion, op, params, ctx);
    }
    return {
      ok: false,
      contract: contractId,
      provider: this.id,
      transport: 'hybrid',
      error: { code: 'UNAVAILABLE', message: `Provider "${this.id}" has no usable state or exec transport`, retryable: true },
    };
  }
}

function createAdapterFromCandidate(candidate) {
  if (candidate.kind === 'injected') return new InjectedTransportAdapter(candidate.provider);
  const desc = candidate.descriptor;
  if (desc.transport === 'hybrid') return new HybridTransportAdapter(desc);
  if (desc.transport === 'exec') return new ExecTransportAdapter(desc);
  if (desc.transport === 'state' || desc.transport === 'static') return new StateTransportAdapter(desc);
  return null;
}

function discoverSingletonCandidate({
  contractId,
  defaultVersion,
  contractRange,
  requiredFeatures = [],
  bindEnvVar,
  env = process.env,
  workspaceRoot = null,
  provider = null,
}) {
  if (provider && typeof provider === 'object') {
    const id = provider.id || 'injected-provider';
    const ver = provider.contractVersion || defaultVersion;
    if (!satisfiesRangeLite(ver, contractRange)) {
      return {
        tier: 'injected',
        directive: id,
        winner: null,
        candidates: [{ id, status: 'skipped', reason: 'version-mismatch', contractVersion: ver, transport: 'injected', tier: 'injected' }],
      };
    }
    return {
      tier: 'injected',
      directive: id,
      winner: { kind: 'injected', id, contractVersion: ver, provider },
      candidates: [{ id, status: 'selected', contractVersion: ver, transport: 'injected', tier: 'injected' }],
    };
  }

  const envVal = bindEnvVar && env[bindEnvVar] ? String(env[bindEnvVar]).trim() : null;
  if (envVal === 'disabled' || envVal === 'builtin') {
    return {
      tier: 'env',
      directive: envVal,
      winner: null,
      candidates: [{ id: envVal, status: 'directive', tier: 'env' }],
    };
  }

  const wsBindFile = workspaceRoot ? readJsonSafe(path.join(path.resolve(workspaceRoot), '.harness-spi.json')) : null;
  const wsBind = wsBindFile?.bindings?.[contractId] || null;
  const userBindings = readJsonSafe(path.join(resolveSpiHome(env), 'bindings.json'));
  const userBind = userBindings?.contracts?.[contractId] || null;

  const explicitProvider =
    (typeof provider === 'string' && provider.trim()) ||
    envVal ||
    wsBind?.provider ||
    userBind?.provider ||
    null;

  if (explicitProvider === 'disabled' || explicitProvider === 'builtin') {
    const tier = envVal ? 'env' : wsBind?.provider ? 'workspace' : 'user-binding';
    return {
      tier,
      directive: explicitProvider,
      winner: null,
      candidates: [{ id: explicitProvider, status: 'directive', tier }],
    };
  }

  const disabledSet = new Set([...(userBind?.disabled || []), ...(wsBind?.disabled || [])]);
  const activeRanges = [contractRange, wsBind?.contractRange, userBind?.contractRange].filter(Boolean);
  const dir = path.join(spiContractDir(contractId, env), 'providers');
  const eligible = [];
  const candidates = [];

  if (fs.existsSync(dir)) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
      const file = path.join(dir, ent.name);
      const desc = readJsonSafe(file);
      if (!desc || !desc.id || desc.contract !== contractId) continue;

      const effectiveVer = desc.contractVersion ? String(desc.contractVersion).trim() : defaultVersion;
      const parsedVer = parseSemverLite(effectiveVer);
      if (!parsedVer || !channelEpochMatches(contractId, effectiveVer)) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'invalid-contract-version', contractVersion: effectiveVer, transport: desc.transport });
        continue;
      }
      if (desc.enabled === false) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'disabled-in-descriptor', contractVersion: effectiveVer, transport: desc.transport });
        continue;
      }
      if (disabledSet.has(desc.id)) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'disabled-by-binding', contractVersion: effectiveVer, transport: desc.transport });
        continue;
      }
      const failedRange = activeRanges.find((r) => !satisfiesRangeLite(parsedVer, r));
      if (failedRange) {
        candidates.push({
          id: desc.id,
          status: 'skipped',
          reason: 'version-mismatch',
          detail: `${effectiveVer} does not satisfy ${failedRange}`,
          contractVersion: effectiveVer,
          transport: desc.transport,
        });
        continue;
      }
      const perms = checkDescriptorPerms(file);
      if (!perms.ok && ['exec', 'ipc', 'hybrid'].includes(desc.transport)) {
        candidates.push({ id: desc.id, status: 'skipped', reason: perms.reason, contractVersion: effectiveVer, transport: desc.transport });
        continue;
      }
      if (requiredFeatures.length > 0 && Array.isArray(desc.features)) {
        const missing = requiredFeatures.filter((f) => !desc.features.includes(f));
        if (missing.length > 0) {
          candidates.push({
            id: desc.id,
            status: 'skipped',
            reason: 'missing-feature',
            detail: missing.join(', '),
            contractVersion: effectiveVer,
            transport: desc.transport,
          });
          continue;
        }
      }
      eligible.push({ kind: 'descriptor', id: desc.id, contractVersion: effectiveVer, descriptor: desc });
    }
  }

  eligible.sort((a, b) => (b.descriptor.priority ?? 100) - (a.descriptor.priority ?? 100) || a.id.localeCompare(b.id));

  let winner = null;
  let tier = 'fallback';
  if (explicitProvider) {
    tier = typeof provider === 'string' ? 'programmatic' : envVal ? 'env' : wsBind?.provider ? 'workspace' : 'user-binding';
    winner = eligible.find((e) => e.id === explicitProvider) || null;
  } else if (eligible.length > 0) {
    tier = 'auto-priority';
    winner = eligible[0];
  }

  for (const e of eligible) {
    candidates.push({
      id: e.id,
      status: winner && e.id === winner.id ? 'selected' : 'skipped',
      reason: winner && e.id === winner.id ? undefined : 'lower-priority',
      contractVersion: e.contractVersion,
      transport: e.descriptor.transport,
      priority: e.descriptor.priority ?? 100,
    });
  }

  return { tier, directive: explicitProvider, winner, candidates };
}

// Generic Singleton SPI Port (GoF Facade + Strategy over TransportAdapter).
export class SpiSingletonPort {
  constructor({
    contractId,
    contractVersion,
    contractRange,
    bindEnvVar,
    requiredFeatures = [],
    env = process.env,
    workspaceRoot = null,
    provider = null,
  }) {
    this.contractId = contractId;
    this.contractVersion = contractVersion;
    this.contractRange = contractRange;
    this.bindEnvVar = bindEnvVar;
    this.requiredFeatures = requiredFeatures;
    this.env = env;
    this.workspaceRoot = workspaceRoot;
    this.provider = provider;
    this._plan = null;
  }

  _resolve() {
    if (!this._plan) {
      this._plan = discoverSingletonCandidate({
        contractId: this.contractId,
        defaultVersion: this.contractVersion,
        contractRange: this.contractRange,
        requiredFeatures: this.requiredFeatures,
        bindEnvVar: this.bindEnvVar,
        env: this.env,
        workspaceRoot: this.workspaceRoot,
        provider: this.provider,
      });
    }
    return this._plan;
  }

  hasProvider() {
    return Boolean(this._resolve().winner);
  }

  resolvedProviderId() {
    return this._resolve().winner?.id ?? null;
  }

  explain() {
    const plan = this._resolve();
    const w = plan.winner;
    return {
      ok: true,
      contract: this.contractId,
      contractRange: this.contractRange,
      spiHome: resolveSpiHome(this.env),
      winningTier: plan.tier,
      directive: plan.directive,
      winner: w
        ? {
            id: w.id,
            contractVersion: w.contractVersion,
            transport: w.kind === 'injected' ? 'injected' : w.descriptor.transport,
            features: w.kind === 'injected' ? w.provider.features || [] : w.descriptor.features || [],
          }
        : null,
      candidates: plan.candidates,
    };
  }

  invoke(op, params = {}) {
    const plan = this._resolve();
    if (!plan.winner) {
      return {
        ok: false,
        contract: this.contractId,
        provider: null,
        tier: plan.tier,
        transport: null,
        error: { code: 'UNAVAILABLE', message: `No provider available for ${this.contractId}`, retryable: true },
      };
    }

    const adapter = createAdapterFromCandidate(plan.winner);
    if (!adapter) {
      return {
        ok: false,
        contract: this.contractId,
        provider: plan.winner.id,
        tier: plan.tier,
        transport: plan.winner.descriptor?.transport ?? null,
        error: { code: 'UNAVAILABLE', message: `Unsupported transport for "${plan.winner.id}"`, retryable: false },
      };
    }

    const res = adapter.invoke(this.contractId, this.contractVersion, op, params, {
      env: this.env,
      workspaceRoot: this.workspaceRoot,
    });
    return {
      ...res,
      tier: plan.tier,
    };
  }
}

export class RulebookEnginePort {
  constructor({ env = process.env, workspaceRoot = null, provider = null, contractRange = RULEBOOK_ENGINE_RANGE } = {}) {
    this.port = new SpiSingletonPort({
      contractId: RULEBOOK_ENGINE_CONTRACT,
      contractVersion: RULEBOOK_ENGINE_VERSION,
      contractRange,
      bindEnvVar: RULEBOOK_ENGINE_BIND_ENV,
      requiredFeatures: ['status', 'effective-rules'],
      env,
      workspaceRoot,
      provider,
    });
  }

  hasProvider() {
    return this.port.hasProvider();
  }

  resolvedProviderId() {
    return this.port.resolvedProviderId();
  }

  explainResolution() {
    return this.port.explain();
  }

  status(params = {}) {
    return this.port.invoke('status', params);
  }

  effectiveRules(params = {}) {
    return this.port.invoke('effective-rules', { scope: 'merged', ...params });
  }

  sync(params = {}) {
    return this.port.invoke('sync', params);
  }

  subscribe(params) {
    return this.port.invoke('subscribe', params);
  }
}

export class SecretProviderPort {
  constructor({ env = process.env, workspaceRoot = null, provider = null, contractRange = SECRET_PROVIDER_RANGE } = {}) {
    this.port = new SpiSingletonPort({
      contractId: SECRET_PROVIDER_CONTRACT,
      contractVersion: SECRET_PROVIDER_VERSION,
      contractRange,
      bindEnvVar: SECRET_PROVIDER_BIND_ENV,
      requiredFeatures: ['resolve-env', 'health'],
      env,
      workspaceRoot,
      provider,
    });
  }

  hasProvider() {
    return this.port.hasProvider();
  }

  resolvedProviderId() {
    return this.port.resolvedProviderId();
  }

  explainResolution() {
    return this.port.explain();
  }

  health(params = {}) {
    return this.port.invoke('health', params);
  }

  resolveEnv(params) {
    return this.port.invoke('resolve-env', params);
  }

  listNames(params = {}) {
    return this.port.invoke('list-names', params);
  }

  provision(params) {
    return this.port.invoke('provision', params);
  }
}

// Guard against test suites or isolated homes accidentally clobbering the user's real ~/.config/harness-spi/.
export function isIsolatedTestEnvironment(env = process.env) {
  const hasExplicitSpiHome = Boolean(
    (env.HARNESS_SPI_HOME && String(env.HARNESS_SPI_HOME).trim()) ||
      (env.XDG_CONFIG_HOME && String(env.XDG_CONFIG_HOME).trim()),
  );
  if (hasExplicitSpiHome) return false;

  const hasCustomPluginHome = Boolean(
    (env.PLUGIN_FORGE_HOME && String(env.PLUGIN_FORGE_HOME).trim()) ||
      (env.RULEBOOK_HOME && String(env.RULEBOOK_HOME).trim()) ||
      (env.HARNESS_DETECTION_HOME && String(env.HARNESS_DETECTION_HOME).trim()),
  );
  const runningInTestRunner = Boolean(
    env.NODE_TEST_CONTEXT || env.VITEST || env.JEST_WORKER_ID || env.NODE_ENV === 'test',
  );
  if (!hasCustomPluginHome && !runningInTestRunner) return false;

  const realDefaultSpiHome = path.join(os.homedir(), '.config', 'harness-spi');
  return path.resolve(resolveSpiHome(env)) === path.resolve(realDefaultSpiHome);
}

export function registerPluginLifecycleProvider({ env = process.env, enabled = true } = {}) {
  if (env.PLUGIN_FORGE_DISABLE_SPI_REGISTER === '1') {
    return { ok: true, skipped: true, reason: 'disabled-by-env' };
  }
  if (isIsolatedTestEnvironment(env) && env.PLUGIN_FORGE_FORCE_SPI_REGISTER !== '1') {
    return { ok: true, skipped: true, reason: 'isolated-test-home-without-spi-home' };
  }

  const file = path.join(spiContractDir(PLUGIN_LIFECYCLE_CONTRACT, env), 'providers', `${PLUGIN_LIFECYCLE_ID}.json`);
  const execScript = path.join(PLUGIN_ROOT, 'scripts', 'spi-plugin-lifecycle.mjs');
  const descriptor = {
    spiVersion: SPI_VERSION,
    contract: PLUGIN_LIFECYCLE_CONTRACT,
    contractVersion: PLUGIN_LIFECYCLE_VERSION,
    id: PLUGIN_LIFECYCLE_ID,
    name: 'Plugin Forge Lifecycle Provider',
    version: PLUGIN_PKG.version,
    enabled: Boolean(enabled),
    priority: 100,
    stage: 'default',
    features: ['audit', 'validate-deploy', 'scaffold', 'configure-deploy', 'bump-version', 'vendor'],
    transport: 'exec',
    exec: {
      command: process.execPath,
      args: [execScript],
      timeoutMs: 15000,
    },
    health: {
      mode: 'file-exists',
      path: execScript,
    },
    metadata: {
      registeredBy: `ryanhelms/plugin-forge@${PLUGIN_PKG.version}`,
      registeredAt: new Date().toISOString(),
    },
  };

  writeJsonAtomic(file, descriptor);
  return { ok: true, file, descriptor };
}

export function unregisterPluginLifecycleProvider({ env = process.env } = {}) {
  if (isIsolatedTestEnvironment(env) && env.PLUGIN_FORGE_FORCE_SPI_REGISTER !== '1') {
    return { ok: true, skipped: true, removed: false, file: '' };
  }
  const file = path.join(spiContractDir(PLUGIN_LIFECYCLE_CONTRACT, env), 'providers', `${PLUGIN_LIFECYCLE_ID}.json`);
  if (!fs.existsSync(file)) {
    return { ok: true, removed: false, file };
  }
  fs.unlinkSync(file);
  return { ok: true, removed: true, file };
}

export function getPluginLifecycleProviderStatus({ env = process.env } = {}) {
  const spiHome = resolveSpiHome(env);
  const descriptorPath = path.join(spiContractDir(PLUGIN_LIFECYCLE_CONTRACT, env), 'providers', `${PLUGIN_LIFECYCLE_ID}.json`);
  const descriptor = readJsonSafe(descriptorPath);
  return {
    ok: true,
    contract: PLUGIN_LIFECYCLE_CONTRACT,
    providerId: PLUGIN_LIFECYCLE_ID,
    spiHome,
    descriptorPath,
    registered: Boolean(descriptor),
    descriptor,
  };
}
