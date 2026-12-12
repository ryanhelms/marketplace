// Zero-dependency Harness SPI v0.2 IoC Consumer & Pipeline Port (harness-discovery@1, policy-guard@1)
// and Provider Registration (policy-guard@1).
// Rulebook NEVER references any concrete discovery or guard plugin; any provider conforming to the contract
// (static JSON, state projection, exec CLI in any language, hybrid, or in-process DI mock) plugs in seamlessly.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORE_HARNESSES, VALID_HARNESSES } from './frontmatter.mjs';

const RULEBOOK_PLUGIN_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const RULEBOOK_PKG = JSON.parse(fs.readFileSync(path.join(RULEBOOK_PLUGIN_ROOT, 'package.json'), 'utf8'));

export const SPI_VERSION = '0.2';
export const HARNESS_DISCOVERY_CONTRACT = 'harness-discovery@1';
export const HARNESS_DISCOVERY_CONTRACT_RANGE = '^1.0.0';
export const POLICY_GUARD_CONTRACT = 'policy-guard@1';
export const POLICY_GUARD_CONTRACT_VERSION = '1.0.0';
export const POLICY_GUARD_CONTRACT_RANGE = '^1.0.0';
export const RULEBOOK_ENGINE_CONTRACT = 'rulebook-engine@0.1';
export const RULEBOOK_ENGINE_CONTRACT_VERSION = '0.1.0';
export const CONTEXT_PROVIDER_CONTRACT = 'context-provider@1';
export const CONTEXT_PROVIDER_CONTRACT_VERSION = '1.0.0';
const BIND_ENV_VAR = 'HARNESS_SPI_BIND_HARNESS_DISCOVERY_V1';
const POLICY_GUARD_BIND_ENV_VAR = 'HARNESS_SPI_BIND_POLICY_GUARD_V1';
const DECISION_RANK = Object.freeze({ allow: 0, ask: 1, deny: 2 });
const BUILTIN_POLICY_GUARD_ID = 'rulebook-execpolicy';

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
      if (!m) { ok = false; break; }
      const op = m[1] || '=';
      const tv = parseSemverLite(m[2]);
      if (!tv) { ok = false; break; }
      if (tv.pre.length > 0 && tv.major === sv.major && tv.minor === sv.minor && tv.patch === sv.patch) preMatch = true;
      if (op === '^') {
        const upper = tv.major > 0 ? { major: tv.major + 1, minor: 0, patch: 0, pre: [] } : tv.minor > 0 ? { major: 0, minor: tv.minor + 1, patch: 0, pre: [] } : { major: 0, minor: 0, patch: tv.patch + 1, pre: [] };
        if (cmpSemverLite(sv, tv) < 0 || cmpSemverLite(sv, upper) >= 0) ok = false;
      } else if (op === '~') {
        const upper = { major: tv.major, minor: tv.minor + 1, patch: 0, pre: [] };
        if (cmpSemverLite(sv, tv) < 0 || cmpSemverLite(sv, upper) >= 0) ok = false;
      } else {
        const cmp = cmpSemverLite(sv, tv);
        if ((op === '=' && cmp !== 0) || (op === '>' && cmp <= 0) || (op === '>=' && cmp < 0) || (op === '<' && cmp >= 0) || (op === '<=' && cmp > 0)) ok = false;
      }
      if (!ok) break;
    }
    if (ok && (sv.pre.length === 0 || preMatch)) return true;
  }
  return false;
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

function expandTilde(val, env = process.env) {
  if (typeof val !== 'string') return val;
  const home = path.resolve(env.HOME || env.USERPROFILE || os.homedir());
  if (val === '~') return home;
  if (val.startsWith('~/') || val.startsWith('~\\')) return path.join(home, val.slice(2));
  return val;
}

function deepExpandTilde(obj, env = process.env) {
  if (typeof obj === 'string') return expandTilde(obj, env);
  if (Array.isArray(obj)) return obj.map((x) => deepExpandTilde(x, env));
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = deepExpandTilde(v, env);
    return out;
  }
  return obj;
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
      // ignore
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

function getTransportCfg(desc, kind) {
  if (desc.transport === kind && desc[kind]) return desc[kind];
  if (desc.transports && desc.transports[kind]) return desc.transports[kind];
  return null;
}

function discoverContractCandidates({
  contractId,
  env = process.env,
  workspaceRoot = null,
  contractRange = '^1.0.0',
  requiredFeatures = [],
  optionalFeatureCheck = null,
  bindEnvVar = null,
  requireSyncDiscoveryTransport = false,
} = {}) {
  const envVal = bindEnvVar && env[bindEnvVar] ? String(env[bindEnvVar]).trim() : null;
  const wsBindFile = workspaceRoot ? readJsonSafe(path.join(path.resolve(workspaceRoot), '.harness-spi.json')) : null;
  const wsBind = wsBindFile?.bindings?.[contractId] || null;
  const userBindings = readJsonSafe(path.join(resolveSpiHome(env), 'bindings.json'));
  const userBind = userBindings?.contracts?.[contractId] || null;
  const disabledSet = new Set([...(userBind?.disabled || []), ...(wsBind?.disabled || [])]);
  const activeRanges = [contractRange, wsBind?.contractRange, userBind?.contractRange].filter(Boolean);
  const expectedMajor = Number(String(contractId).split('@')[1]?.split('.')[0] || 1);

  const dir = path.join(spiContractDir(contractId, env), 'providers');
  const eligible = [];
  const candidates = [];

  if (fs.existsSync(dir)) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
      const file = path.join(dir, ent.name);
      const desc = readJsonSafe(file);
      if (!desc || !desc.id || desc.contract !== contractId) continue;

      const effectiveVer = desc.contractVersion ? String(desc.contractVersion).trim() : `${expectedMajor}.0.0`;
      const parsedVer = parseSemverLite(effectiveVer);
      if (!parsedVer || parsedVer.major !== expectedMajor) {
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
          candidates.push({ id: desc.id, status: 'skipped', reason: 'missing-feature', detail: missing.join(', '), contractVersion: effectiveVer, transport: desc.transport });
          continue;
        }
      }
      if (optionalFeatureCheck && Array.isArray(desc.features) && !desc.features.includes(optionalFeatureCheck)) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'missing-feature', detail: optionalFeatureCheck, contractVersion: effectiveVer, transport: desc.transport });
        continue;
      }
      if (requireSyncDiscoveryTransport) {
        const stateCfg = getTransportCfg(desc, 'state');
        const staticCfg = getTransportCfg(desc, 'static');
        const execCfg = getTransportCfg(desc, 'exec');
        if (desc.transport === 'state' && stateCfg?.registryFile && !fs.existsSync(expandTilde(stateCfg.registryFile, env))) {
          candidates.push({ id: desc.id, status: 'skipped', reason: 'stale', contractVersion: effectiveVer, transport: 'state' });
          continue;
        }
        if (!stateCfg && !staticCfg && !execCfg) {
          candidates.push({ id: desc.id, status: 'skipped', reason: 'unsupported-sync-transport', contractVersion: effectiveVer, transport: desc.transport });
          continue;
        }
      }
      eligible.push({ kind: 'registry', id: desc.id, file, descriptor: desc, contractVersion: effectiveVer, parsedVer });
      candidates.push({ id: desc.id, status: 'eligible', contractVersion: effectiveVer, priority: Number(desc.priority ?? 100), transport: desc.transport });
    }
  }

  eligible.sort((a, b) => {
    const p = Number(b.descriptor.priority ?? 100) - Number(a.descriptor.priority ?? 100);
    if (p !== 0) return p;
    const v = cmpSemverLite(b.parsedVer, a.parsedVer);
    return v !== 0 ? v : a.id.localeCompare(b.id);
  });

  return { envVal, wsBind, userBind, disabledSet, activeRanges, eligible, candidates };
}

function resolveDiscoveryCandidate({ env = process.env, workspaceRoot = null, provider = null, contractRange = HARNESS_DISCOVERY_CONTRACT_RANGE } = {}) {
  // Tier 1: Programmatic Constructor DI
  if (provider && typeof provider === 'object') {
    const ver = provider.contractVersion || '1.0.0';
    return {
      tier: 'injected',
      directive: provider.id || 'injected-provider',
      winner: { kind: 'injected', id: provider.id || 'injected-provider', contractVersion: ver, provider },
      candidates: [{ id: provider.id || 'injected-provider', status: 'selected', tier: 'injected', contractVersion: ver, transport: 'injected' }],
    };
  }

  // Tier 2: Environment override directive
  const envRaw = env[BIND_ENV_VAR] ? String(env[BIND_ENV_VAR]).trim() : null;
  if (envRaw === 'builtin' || envRaw === 'disabled') {
    return { tier: 'env', directive: envRaw, winner: null, candidates: [{ id: envRaw, status: 'directive', tier: 'env' }] };
  }

  const { envVal, wsBind, userBind, eligible, candidates } = discoverContractCandidates({
    contractId: HARNESS_DISCOVERY_CONTRACT,
    env,
    workspaceRoot,
    contractRange,
    bindEnvVar: BIND_ENV_VAR,
    requireSyncDiscoveryTransport: true,
  });

  if (envVal) {
    const hit = eligible.find((e) => e.id === envVal);
    if (hit) return { tier: 'env', directive: envVal, winner: hit, candidates };
  }
  if (wsBind) {
    const pref = Array.isArray(wsBind.preferred) ? wsBind.preferred : wsBind.provider ? [wsBind.provider] : [];
    for (const id of pref) {
      if (id === 'builtin' || id === 'disabled') return { tier: 'workspace', directive: id, winner: null, candidates };
      const hit = eligible.find((e) => e.id === id);
      if (hit) return { tier: 'workspace', directive: id, winner: hit, candidates };
    }
  }
  if (userBind?.provider) {
    if (userBind.provider === 'builtin' || userBind.provider === 'disabled') {
      return { tier: 'user-binding', directive: userBind.provider, winner: null, candidates };
    }
    const hit = eligible.find((e) => e.id === userBind.provider);
    if (hit) return { tier: 'user-binding', directive: userBind.provider, winner: hit, candidates };
  }
  if (eligible.length > 0) {
    return { tier: 'auto-priority', directive: eligible[0].id, winner: eligible[0], candidates };
  }
  return { tier: 'fallback', directive: 'builtin', winner: null, candidates };
}

function invokeDiscoverySync(winner, op, params, env) {
  if (!winner) return null;
  if (winner.kind === 'injected') {
    const fn = winner.provider.invoke || winner.provider[op];
    if (typeof fn !== 'function') return null;
    const result = winner.provider.invoke ? winner.provider.invoke(op, params) : fn(params);
    return { ok: true, provider: winner.id, transport: 'injected', result };
  }

  const desc = winner.descriptor;
  const route =
    desc.transport === 'hybrid'
      ? desc.opRouting?.[op] || Object.keys(desc.transports || {})
      : [desc.transport];

  for (const kind of route) {
    if (kind === 'state') {
      const cfg = getTransportCfg(desc, 'state');
      const regFile = cfg?.registryFile ? expandTilde(cfg.registryFile, env) : null;
      const reg = regFile ? readJsonSafe(regFile) : null;
      if (!reg) continue;
      const harnesses = deepExpandTilde(reg.harnesses || {}, env);
      if (op === 'detect') {
        const detected = new Set(Array.isArray(reg.detectedIds) ? reg.detectedIds : []);
        if (params.scope === 'project' && params.repoRoot && cfg.workspacesDir) {
          const h = crypto.createHash('sha256').update(path.resolve(params.repoRoot), 'utf8').digest('hex').slice(0, 12);
          const ws = readJsonSafe(path.join(expandTilde(cfg.workspacesDir, env), `${h}.json`));
          if (ws && Array.isArray(ws.detectedIds)) {
            for (const id of ws.detectedIds) detected.add(id);
            for (const [k, v] of Object.entries(ws.harnesses || {})) {
              harnesses[k] = { ...(harnesses[k] || {}), ...deepExpandTilde(v, env) };
            }
          }
        }
        return { ok: true, provider: desc.id, transport: 'state', result: { detectedIds: [...detected], harnesses, updatedAt: reg.updatedAt || null } };
      }
      if (op === 'resolve-homes') {
        const homes = {};
        for (const [k, v] of Object.entries(harnesses)) {
          if (v?.configDir) homes[k] = v.configDir;
        }
        return { ok: true, provider: desc.id, transport: 'state', result: { homes, updatedAt: reg.updatedAt || null } };
      }
    }

    if (kind === 'static') {
      const cfg = getTransportCfg(desc, 'static');
      if (!cfg) continue;
      const exp = deepExpandTilde(cfg, env);
      if (op === 'detect' && exp.detect) {
        return { ok: true, provider: desc.id, transport: 'static', result: exp.detect };
      }
      if (op === 'resolve-homes') {
        if (exp['resolve-homes']) return { ok: true, provider: desc.id, transport: 'static', result: exp['resolve-homes'] };
        const homes = {};
        for (const [k, v] of Object.entries(exp.detect?.harnesses || {})) {
          if (v?.configDir) homes[k] = v.configDir;
        }
        return { ok: true, provider: desc.id, transport: 'static', result: { homes } };
      }
    }

    if (kind === 'exec') {
      const cfg = getTransportCfg(desc, 'exec');
      if (!cfg?.command) continue;
      const req = {
        spi: SPI_VERSION,
        id: `rb_${crypto.randomBytes(4).toString('hex')}`,
        contract: HARNESS_DISCOVERY_CONTRACT,
        contractVersion: winner.contractVersion || '1.0.0',
        op,
        params,
        context: { caller: `rulebook@${RULEBOOK_PKG.version}` },
      };
      const out = spawnSync(cfg.command, Array.isArray(cfg.args) ? cfg.args : [], {
        env: { ...env, ...(cfg.env || {}), HARNESS_SPI_VERSION: SPI_VERSION },
        input: `${JSON.stringify(req)}\n`,
        encoding: 'utf8',
        timeout: Math.max(250, Number(cfg.timeoutMs) || 3000),
        shell: false,
      });
      if (out.status === 0 && !out.error && out.stdout) {
        try {
          const lines = out.stdout.trim().split('\n').filter(Boolean);
          const parsed = JSON.parse(lines[lines.length - 1]);
          if (parsed?.ok === true && parsed.result) {
            return { ok: true, provider: desc.id, transport: 'exec', result: deepExpandTilde(parsed.result, env) };
          }
        } catch {
          // fall through to next transport or built-in fallback
        }
      }
    }
  }
  return null;
}

export function resolveHarnessHomesFromSpi({ env = process.env, workspaceRoot = null, provider = null } = {}) {
  const home = path.resolve(env.HOME || env.USERPROFILE || os.homedir());
  const plan = resolveDiscoveryCandidate({ env, workspaceRoot, provider });
  const invoked = invokeDiscoverySync(plan.winner, 'resolve-homes', {}, env);
  const spiHomes = invoked?.ok ? invoked.result?.homes || {} : {};
  const fromSpi = (id) => (spiHomes?.[id] ? path.resolve(expandTilde(spiHomes[id], env)) : null);

  return {
    claude: path.resolve(env.CLAUDE_CONFIG_DIR || fromSpi('claude') || path.join(home, '.claude')),
    codex: path.resolve(env.CODEX_HOME || fromSpi('codex') || path.join(home, '.codex')),
    antigravity: path.resolve(env.GEMINI_CONFIG_DIR || fromSpi('antigravity') || path.join(home, '.gemini', 'config')),
    cursor: path.resolve(env.CURSOR_CONFIG_DIR || fromSpi('cursor') || path.join(home, '.cursor')),
    copilot: path.resolve(env.COPILOT_CONFIG_DIR || fromSpi('copilot') || path.join(home, '.copilot')),
    windsurf: path.resolve(env.WINDSURF_CONFIG_DIR || fromSpi('windsurf') || path.join(home, '.codeium', 'windsurf')),
    provider: invoked?.ok ? invoked.provider : 'builtin-marker-discovery',
    tier: invoked?.ok ? plan.tier : 'fallback',
    transport: invoked?.ok ? invoked.transport : 'builtin',
    updatedAt: invoked?.result?.updatedAt || null,
  };
}

// Contract-bound harness discovery consumer with built-in fallback (zero concrete provider coupling).
export function detectActiveHarnesses({ scope = 'global', repoRoot = null, env = process.env, provider = null } = {}) {
  const plan = resolveDiscoveryCandidate({ env, workspaceRoot: repoRoot, provider });
  const detected = new Set();
  const sources = [];
  let activeProvider = 'builtin-marker-discovery';
  let activeTransport = 'builtin';
  let updatedAt = null;

  const invoked = invokeDiscoverySync(plan.winner, 'detect', { scope, repoRoot: repoRoot ? path.resolve(repoRoot) : null }, env);
  if (invoked?.ok && invoked.result) {
    activeProvider = invoked.provider;
    activeTransport = invoked.transport;
    updatedAt = invoked.result.updatedAt || null;
    sources.push(`spi:${invoked.provider}:${invoked.transport}`);
    const harnessesMap = invoked.result.harnesses || {};
    for (const id of invoked.result.detectedIds || []) {
      const h = harnessesMap[id];
      const adapter = h?.adapter || h?.rulebookAdapter || id;
      if (VALID_HARNESSES.includes(adapter)) detected.add(adapter);
    }
  } else {
    sources.push('builtin-marker-discovery');
    const homes = resolveHarnessHomesFromSpi({ env, workspaceRoot: repoRoot, provider: null });
    for (const id of VALID_HARNESSES) {
      if (homes[id] && fs.existsSync(homes[id])) detected.add(id);
    }
  }

  // Always augment project scope with direct repo markers so fresh clones work deterministically
  if (scope === 'project' && repoRoot) {
    const absRepo = path.resolve(repoRoot);
    const markerChecks = [
      ['claude', ['CLAUDE.md', '.claude']],
      ['codex', ['AGENTS.md', '.codex']],
      ['antigravity', ['.agents', 'GEMINI.md']],
      ['cursor', ['.cursor', '.cursorrules']],
      ['copilot', ['.github/copilot-instructions.md', '.github/instructions']],
      ['windsurf', ['.windsurf', '.windsurfrules']],
    ];
    for (const [id, markers] of markerChecks) {
      if (markers.some((m) => fs.existsSync(path.join(absRepo, m)))) detected.add(id);
    }
  }

  if (detected.size === 0) {
    for (const h of CORE_HARNESSES) detected.add(h);
  }

  const ordered = VALID_HARNESSES.filter((h) => detected.has(h));
  return {
    ok: true,
    scope,
    harnesses: ordered,
    sources,
    contract: HARNESS_DISCOVERY_CONTRACT,
    provider: activeProvider,
    tier: invoked?.ok ? plan.tier : 'fallback',
    transport: activeTransport,
    providerAvailable: Boolean(invoked?.ok),
    updatedAt,
    candidates: plan.candidates,
  };
}

export function explainHarnessDiscovery({ env = process.env, workspaceRoot = null, provider = null, contractRange = HARNESS_DISCOVERY_CONTRACT_RANGE } = {}) {
  const plan = resolveDiscoveryCandidate({ env, workspaceRoot, provider, contractRange });
  return {
    ok: true,
    contract: HARNESS_DISCOVERY_CONTRACT,
    contractRange,
    spiHome: resolveSpiHome(env),
    winningTier: plan.tier,
    directive: plan.directive,
    winner: plan.winner
      ? {
          id: plan.winner.id,
          contractVersion: plan.winner.contractVersion || '1.0.0',
          transport: plan.winner.kind === 'injected' ? 'injected' : plan.winner.descriptor.transport,
          features: plan.winner.kind === 'injected' ? plan.winner.provider.features || [] : plan.winner.descriptor.features || [],
        }
      : { id: 'builtin-marker-discovery', contractVersion: '1.0.0', transport: 'builtin', features: ['detect', 'resolve-homes'] },
    candidates: plan.candidates,
  };
}

export function checkSpiRegistrationIsolation(env = process.env) {
  if (env.RULEBOOK_FORCE_SPI_REGISTER === '1') {
    return { isolated: false, reason: null };
  }
  const hasCustomSpiHome = Boolean(env.HARNESS_SPI_HOME && String(env.HARNESS_SPI_HOME).trim());
  if (hasCustomSpiHome) {
    return { isolated: false, reason: null };
  }

  const realHome = path.resolve(os.homedir());
  const realRulebookHome = path.join(realHome, '.config', 'rulebook');
  const realSpiHome = path.join(realHome, '.config', 'harness-spi');
  const targetSpiHome = resolveSpiHome(env);

  const rawRbHome = env.RULEBOOK_HOME ? String(env.RULEBOOK_HOME).trim() : '';
  if (rawRbHome && path.resolve(rawRbHome) !== realRulebookHome) {
    return { isolated: true, reason: 'isolated-rulebook-home-without-spi-home' };
  }

  const rawHome = env.HOME ? String(env.HOME).trim() : '';
  const rawUserProfile = env.USERPROFILE ? String(env.USERPROFILE).trim() : '';
  const effectiveEnvHome = rawHome || rawUserProfile;
  if (effectiveEnvHome && path.resolve(effectiveEnvHome) !== realHome && targetSpiHome === realSpiHome) {
    return { isolated: true, reason: 'isolated-home-resolving-to-global-spi-home' };
  }

  return { isolated: false, reason: null };
}

function registerExecProviderDescriptor({
  contract,
  contractVersion,
  id,
  name,
  priority = 100,
  stage = 'default',
  features,
  scriptRelPath,
  timeoutMs = 5000,
  env = process.env,
  enabled = true,
} = {}) {
  const isolation = checkSpiRegistrationIsolation(env);
  if (isolation.isolated) {
    return { ok: true, skipped: true, reason: isolation.reason };
  }
  const file = path.join(spiContractDir(contract, env), 'providers', `${id}.json`);
  const scriptPath = path.join(RULEBOOK_PLUGIN_ROOT, ...scriptRelPath);
  const descriptor = {
    spiVersion: SPI_VERSION,
    contract,
    contractVersion,
    id,
    name,
    version: RULEBOOK_PKG.version,
    enabled: Boolean(enabled),
    priority,
    stage,
    features,
    transport: 'exec',
    exec: {
      command: process.execPath,
      args: [scriptPath],
      timeoutMs,
    },
    health: {
      mode: 'file-exists',
      path: scriptPath,
    },
    metadata: {
      registeredBy: `ryanhelms/rulebook@${RULEBOOK_PKG.version}`,
      registeredAt: new Date().toISOString(),
    },
  };
  writeJsonAtomic(file, descriptor);
  return { ok: true, file, descriptor };
}

// Register Rulebook's event subscription directly under the neutral contract directory (provider-independent!).
export function registerDiscoverySubscription({ env = process.env, enabled = true } = {}) {
  const isolation = checkSpiRegistrationIsolation(env);
  if (isolation.isolated) {
    return { ok: true, skipped: true, reason: isolation.reason };
  }
  const subFile = path.join(spiContractDir(HARNESS_DISCOVERY_CONTRACT, env), 'subscriptions', 'rulebook.json');
  const entryScript = path.join(RULEBOOK_PLUGIN_ROOT, 'scripts', 'rulebook.mjs');
  const payload = {
    spiVersion: SPI_VERSION,
    id: 'rulebook',
    contract: HARNESS_DISCOVERY_CONTRACT,
    enabled: Boolean(enabled),
    description: 'Auto-absorb external edits to native harness instruction/rule/policy files into canonical Rulebook',
    events: ['instruction.changed', 'policy.changed'],
    filter: {
      scopes: ['global', 'project'],
      harnesses: VALID_HARNESSES,
    },
    delivery: {
      transport: 'exec',
      command: process.execPath,
      args: [entryScript, 'absorb', '--from-spi-event'],
      timeoutMs: 15000,
    },
    debounceMs: 500,
    cooldownMs: 2000,
    registeredAt: new Date().toISOString(),
  };
  writeJsonAtomic(subFile, payload);
  return { ok: true, file: subFile, subscription: payload };
}

// Write a contract-scoped echo-loop suppression token BEFORE Rulebook projects native harness files.
export function writeDiscoverySuppression(paths = [], { ttlMs = 3500, env = process.env } = {}) {
  try {
    if (checkSpiRegistrationIsolation(env).isolated) return false;
    const file = path.join(spiContractDir(HARNESS_DISCOVERY_CONTRACT, env), 'suppressions', 'rulebook.json');
    const now = Date.now();
    const payload = {
      spiVersion: SPI_VERSION,
      contract: HARNESS_DISCOVERY_CONTRACT,
      owner: 'rulebook',
      createdAt: now,
      expiresAt: now + Math.max(500, Number(ttlMs) || 3500),
      eventTypes: ['instruction.changed', 'policy.changed'],
      subjects: paths.map((p) => path.resolve(p)),
    };
    writeJsonAtomic(file, payload);
    return true;
  } catch {
    return false;
  }
}

// Register Rulebook itself as a policy-guard@1 SPI pipeline provider so sibling plugins/hooks can compose it!
export function registerPolicyGuardProvider({ env = process.env, enabled = true } = {}) {
  return registerExecProviderDescriptor({
    contract: POLICY_GUARD_CONTRACT,
    contractVersion: POLICY_GUARD_CONTRACT_VERSION,
    id: 'rulebook-execpolicy',
    name: 'Rulebook Canonical Policy Guard',
    priority: 100,
    stage: 'policy',
    features: ['evaluate-command', 'evaluate-network', 'evaluate-file-write', 'compound-shell'],
    scriptRelPath: ['scripts', 'spi-policy-guard.mjs'],
    timeoutMs: 2500,
    env,
    enabled,
  });
}

// Register Rulebook as the canonical rulebook-engine@0.1 SPI provider.
export function registerRulebookEngineProvider({ env = process.env, enabled = true } = {}) {
  return registerExecProviderDescriptor({
    contract: RULEBOOK_ENGINE_CONTRACT,
    contractVersion: RULEBOOK_ENGINE_CONTRACT_VERSION,
    id: 'rulebook',
    name: 'Rulebook Canonical Engine',
    priority: 100,
    stage: 'default',
    features: ['status', 'effective-rules', 'sync', 'subscribe', 'explain'],
    scriptRelPath: ['scripts', 'spi-provider.mjs'],
    timeoutMs: 10000,
    env,
    enabled,
  });
}

// Register Rulebook as a context-provider@1 SPI collection contributor.
export function registerContextProvider({ env = process.env, enabled = true } = {}) {
  return registerExecProviderDescriptor({
    contract: CONTEXT_PROVIDER_CONTRACT,
    contractVersion: CONTEXT_PROVIDER_CONTRACT_VERSION,
    id: 'rulebook',
    name: 'Rulebook Effective Rules Context',
    priority: 85,
    stage: 'default',
    features: ['collect', 'budget-aware'],
    scriptRelPath: ['scripts', 'spi-provider.mjs'],
    timeoutMs: 3000,
    env,
    enabled,
  });
}

function normalizeWirePolicyDecision(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (s === 'deny' || s === 'forbidden') return 'deny';
  if (s === 'ask' || s === 'prompt') return 'ask';
  if (s === 'allow') return 'allow';
  return null;
}

function buildPolicyWireRequest(op, params, contractVersion = POLICY_GUARD_CONTRACT_VERSION, env = process.env) {
  return {
    spi: SPI_VERSION,
    id: `rb_${crypto.randomBytes(4).toString('hex')}`,
    contract: POLICY_GUARD_CONTRACT,
    contractVersion,
    op,
    params,
    context: {
      caller: `rulebook@${RULEBOOK_PKG.version}`,
      workspace: params?.cwd || null,
      spiHome: resolveSpiHome(env),
    },
  };
}

function invokePolicyExecCommand(command, args, { env, extraEnv = {}, timeoutMs = 2500, req, providerId }) {
  if (!command) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: { code: 'UNAVAILABLE', message: `Provider "${providerId}" missing exec.command` },
    };
  }
  const out = spawnSync(command, Array.isArray(args) ? args : [], {
    env: { ...env, ...extraEnv, HARNESS_SPI_VERSION: SPI_VERSION },
    input: `${JSON.stringify(req)}\n`,
    encoding: 'utf8',
    timeout: Math.max(100, Number(timeoutMs) || 2500),
    shell: false,
  });

  if (out.error) {
    const isTimeout = out.error.code === 'ETIMEDOUT' || out.signal === 'SIGTERM';
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: {
        code: isTimeout ? 'TIMEOUT' : 'UNAVAILABLE',
        message: out.error.message || `Exec failed for "${providerId}"`,
      },
    };
  }
  if (out.signal) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: {
        code: out.signal === 'SIGTERM' ? 'TIMEOUT' : 'INTERNAL',
        message: `Provider "${providerId}" terminated by signal ${out.signal}`,
      },
    };
  }
  if (out.status !== 0) {
    const stderr = (out.stderr || '').trim();
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: {
        code: 'INTERNAL',
        message: stderr ? `Provider "${providerId}" exited ${out.status}: ${stderr}` : `Provider "${providerId}" exited with status ${out.status}`,
      },
    };
  }

  const rawOut = String(out.stdout || '').trim();
  if (!rawOut) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: { code: 'SCHEMA_MISMATCH', message: `Provider "${providerId}" produced empty stdout` },
    };
  }

  let parsed;
  try {
    const lines = rawOut.split('\n').map((l) => l.trim()).filter(Boolean);
    parsed = JSON.parse(lines[lines.length - 1]);
  } catch (err) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: { code: 'SCHEMA_MISMATCH', message: `Provider "${providerId}" emitted invalid JSON: ${err.message}` },
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: { code: 'SCHEMA_MISMATCH', message: `Provider "${providerId}" response must be a JSON object` },
    };
  }
  if (parsed.ok !== true) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: parsed.error && typeof parsed.error === 'object'
        ? parsed.error
        : { code: 'INTERNAL', message: `Provider "${providerId}" returned ok: false` },
    };
  }

  const result = parsed.result;
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: { code: 'SCHEMA_MISMATCH', message: `Provider "${providerId}" missing result object` },
    };
  }
  const decision = normalizeWirePolicyDecision(result.decision);
  if (!decision) {
    return {
      ok: false,
      provider: providerId,
      transport: 'exec',
      error: { code: 'SCHEMA_MISMATCH', message: `Provider "${providerId}" returned invalid decision "${result.decision}"` },
    };
  }

  return {
    ok: true,
    provider: providerId,
    transport: 'exec',
    result: {
      decision,
      reason: result.reason ? String(result.reason) : result.justification ? String(result.justification) : null,
      ruleId: result.ruleId ? String(result.ruleId) : null,
    },
  };
}

// GoF Chain of Responsibility / Pipes-and-Filters stage contract for policy-guard@1.
class PolicyGuardStage {
  constructor({ id, contractVersion = POLICY_GUARD_CONTRACT_VERSION, transport, stage = 'policy', features = [] }) {
    this.id = id;
    this.contractVersion = contractVersion;
    this.transport = transport;
    this.stage = stage;
    this.features = features;
  }

  evaluate(_op, _params, _ctx) {
    throw new Error('PolicyGuardStage.evaluate() must be implemented by concrete stage');
  }
}

class InjectedPolicyGuardStage extends PolicyGuardStage {
  constructor(provider) {
    super({
      id: provider.id || 'injected-policy-guard',
      contractVersion: provider.contractVersion || POLICY_GUARD_CONTRACT_VERSION,
      transport: 'injected',
      stage: provider.stage || 'policy',
      features: Array.isArray(provider.features) ? provider.features : ['evaluate-command', 'evaluate-network'],
    });
    this.provider = provider;
  }

  evaluate(op, params) {
    try {
      const fn = this.provider.invoke || this.provider[op];
      if (typeof fn !== 'function') {
        return {
          ok: false,
          provider: this.id,
          transport: 'injected',
          error: { code: 'UNSUPPORTED_OP', message: `Injected provider "${this.id}" does not implement "${op}"` },
        };
      }
      const raw = this.provider.invoke ? this.provider.invoke(op, params) : fn(params);
      if (raw && typeof raw.then === 'function') {
        return {
          ok: false,
          provider: this.id,
          transport: 'injected',
          error: { code: 'INTERNAL', message: `Injected provider "${this.id}" returned an async Promise in sync pipeline` },
        };
      }
      const decision = normalizeWirePolicyDecision(raw?.decision);
      if (!decision) {
        return {
          ok: false,
          provider: this.id,
          transport: 'injected',
          error: { code: 'SCHEMA_MISMATCH', message: `Injected provider "${this.id}" returned invalid decision "${raw?.decision}"` },
        };
      }
      return {
        ok: true,
        provider: this.id,
        transport: 'injected',
        result: {
          decision,
          reason: raw?.reason ? String(raw.reason) : raw?.justification ? String(raw.justification) : null,
          ruleId: raw?.ruleId ? String(raw.ruleId) : null,
        },
      };
    } catch (err) {
      return {
        ok: false,
        provider: this.id,
        transport: 'injected',
        error: { code: 'INTERNAL', message: err?.message || String(err) },
      };
    }
  }
}

class ExecPolicyGuardStage extends PolicyGuardStage {
  constructor(candidate) {
    const desc = candidate.descriptor;
    super({
      id: candidate.id,
      contractVersion: candidate.contractVersion || POLICY_GUARD_CONTRACT_VERSION,
      transport: 'exec',
      stage: desc.stage || 'policy',
      features: Array.isArray(desc.features) ? desc.features : [],
    });
    this.execCfg = getTransportCfg(desc, 'exec');
  }

  evaluate(op, params, { env }) {
    const req = buildPolicyWireRequest(op, params, this.contractVersion, env);
    return invokePolicyExecCommand(this.execCfg?.command, this.execCfg?.args, {
      env,
      extraEnv: this.execCfg?.env || {},
      timeoutMs: this.execCfg?.timeoutMs ?? 2500,
      req,
      providerId: this.id,
    });
  }
}

class UnsupportedTransportPolicyGuardStage extends PolicyGuardStage {
  constructor(candidate) {
    super({
      id: candidate.id,
      contractVersion: candidate.contractVersion || POLICY_GUARD_CONTRACT_VERSION,
      transport: candidate.descriptor?.transport || 'unknown',
      stage: candidate.descriptor?.stage || 'policy',
      features: Array.isArray(candidate.descriptor?.features) ? candidate.descriptor.features : [],
    });
  }

  evaluate() {
    return {
      ok: false,
      provider: this.id,
      transport: this.transport,
      error: {
        code: 'UNAVAILABLE',
        message: `Provider "${this.id}" uses transport "${this.transport}" without an exec fallback`,
      },
    };
  }
}

class BuiltinPolicyGuardStage extends PolicyGuardStage {
  constructor(localEvaluator = null) {
    super({
      id: BUILTIN_POLICY_GUARD_ID,
      contractVersion: POLICY_GUARD_CONTRACT_VERSION,
      transport: localEvaluator ? 'builtin' : 'exec',
      stage: 'policy',
      features: ['evaluate-command', 'evaluate-network', 'evaluate-file-write', 'compound-shell'],
    });
    this.localEvaluator = localEvaluator;
  }

  evaluate(op, params, { env }) {
    if (typeof this.localEvaluator === 'function') {
      try {
        const raw = this.localEvaluator(op, params);
        const decision = normalizeWirePolicyDecision(raw?.decision === 'default' ? 'allow' : raw?.decision);
        if (!decision) {
          return {
            ok: false,
            provider: this.id,
            transport: 'builtin',
            error: { code: 'SCHEMA_MISMATCH', message: `Local evaluator returned invalid decision "${raw?.decision}"` },
          };
        }
        return {
          ok: true,
          provider: this.id,
          transport: 'builtin',
          result: {
            decision,
            reason: raw?.reason ? String(raw.reason) : null,
            ruleId: raw?.ruleId ? String(raw.ruleId) : null,
          },
        };
      } catch (err) {
        return {
          ok: false,
          provider: this.id,
          transport: 'builtin',
          error: { code: 'INTERNAL', message: err?.message || String(err) },
        };
      }
    }

    const guardScript = path.join(RULEBOOK_PLUGIN_ROOT, 'scripts', 'spi-policy-guard.mjs');
    const req = buildPolicyWireRequest(op, params, this.contractVersion, env);
    return invokePolicyExecCommand(process.execPath, [guardScript], {
      env,
      timeoutMs: 2500,
      req,
      providerId: this.id,
    });
  }
}

// GoF Strategy: fail-fast-deny pipeline reducer with fail-closed semantics on stage errors.
class FailFastDenyPipelineStrategy {
  constructor({ failMode = 'fail-closed' } = {}) {
    this.failMode = failMode;
  }

  execute({ stages, op, params, tier, directive, env }) {
    const stageResults = [];
    let finalDecision = 'allow';
    let winningStage = null;

    for (const stage of stages) {
      const res = stage.evaluate(op, params, { env });
      if (!res.ok) {
        const decision = this.failMode === 'fail-closed' ? 'deny' : 'allow';
        const reason = `Stage "${stage.id}" failed (${this.failMode}): ${res.error?.message || 'unknown error'}`;
        stageResults.push({
          provider: stage.id,
          ok: false,
          transport: res.transport || stage.transport,
          error: res.error,
          decision,
          reason,
        });
        if (decision === 'deny') {
          return {
            ok: true,
            contract: POLICY_GUARD_CONTRACT,
            tier,
            directive,
            shortCircuited: true,
            failClosed: true,
            stages: stageResults,
            verdict: {
              decision: 'deny',
              reason,
              ruleId: null,
              provider: stage.id,
              failClosed: true,
            },
          };
        }
        continue;
      }

      const dec = res.result.decision;
      const st = {
        provider: stage.id,
        ok: true,
        transport: res.transport || stage.transport,
        decision: dec,
        result: res.result,
      };
      stageResults.push(st);

      if (DECISION_RANK[dec] > DECISION_RANK[finalDecision]) {
        finalDecision = dec;
        winningStage = st;
      }

      if (dec === 'deny') {
        return {
          ok: true,
          contract: POLICY_GUARD_CONTRACT,
          tier,
          directive,
          shortCircuited: true,
          failClosed: false,
          stages: stageResults,
          verdict: {
            decision: 'deny',
            reason: res.result.reason || `Denied by ${stage.id}`,
            ruleId: res.result.ruleId || null,
            provider: stage.id,
            failClosed: false,
          },
        };
      }
    }

    return {
      ok: true,
      contract: POLICY_GUARD_CONTRACT,
      tier,
      directive,
      shortCircuited: false,
      failClosed: false,
      stages: stageResults,
      verdict: {
        decision: finalDecision,
        reason: winningStage?.result?.reason || null,
        ruleId: winningStage?.result?.ruleId || null,
        provider: winningStage?.provider || null,
        failClosed: false,
      },
    };
  }
}

function createStageFromCandidate(candidate) {
  if (candidate.kind === 'builtin') return candidate.stage;
  const desc = candidate.descriptor;
  if (desc.transport === 'exec' || (desc.transport === 'hybrid' && getTransportCfg(desc, 'exec'))) {
    return new ExecPolicyGuardStage(candidate);
  }
  return new UnsupportedTransportPolicyGuardStage(candidate);
}

function resolvePolicyGuardPipeline({
  op = 'evaluate-command',
  env = process.env,
  workspaceRoot = null,
  providers = null,
  contractRange = POLICY_GUARD_CONTRACT_RANGE,
  includeLocalFallback = true,
  localEvaluator = null,
} = {}) {
  // Tier 1: Programmatic Constructor DI
  if (providers !== null && providers !== undefined) {
    const list = (Array.isArray(providers) ? providers : [providers]).filter(Boolean);
    const stages = [];
    const candidates = [];
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      const ver = p.contractVersion || POLICY_GUARD_CONTRACT_VERSION;
      const id = p.id || `injected-guard-${i}`;
      if (!satisfiesRangeLite(ver, contractRange)) {
        candidates.push({ id, status: 'skipped', tier: 'injected', reason: 'version-mismatch', contractVersion: ver, transport: 'injected' });
        continue;
      }
      if (op === 'evaluate-network' && Array.isArray(p.features) && !p.features.includes('evaluate-network')) {
        candidates.push({ id, status: 'skipped', tier: 'injected', reason: 'missing-feature', detail: 'evaluate-network', contractVersion: ver, transport: 'injected' });
        continue;
      }
      stages.push(new InjectedPolicyGuardStage(p));
      candidates.push({ id, status: 'selected', tier: 'injected', contractVersion: ver, transport: 'injected' });
    }
    return {
      tier: 'injected',
      directive: stages.map((s) => s.id).join(',') || 'none',
      disabled: false,
      stages,
      candidates,
    };
  }

  // Tier 2: Environment override directive
  const envRaw = env[POLICY_GUARD_BIND_ENV_VAR] ? String(env[POLICY_GUARD_BIND_ENV_VAR]).trim() : null;
  if (envRaw === 'disabled') {
    return {
      tier: 'env',
      directive: 'disabled',
      disabled: true,
      stages: [],
      candidates: [{ id: 'disabled', status: 'directive', tier: 'env' }],
    };
  }
  if (envRaw === 'builtin') {
    const builtinStage = new BuiltinPolicyGuardStage(localEvaluator);
    return {
      tier: 'env',
      directive: 'builtin',
      disabled: false,
      stages: includeLocalFallback === false ? [] : [builtinStage],
      candidates: [{ id: BUILTIN_POLICY_GUARD_ID, status: 'selected', tier: 'env', transport: builtinStage.transport }],
    };
  }

  const { envVal, wsBind, userBind, disabledSet, eligible, candidates } = discoverContractCandidates({
    contractId: POLICY_GUARD_CONTRACT,
    env,
    workspaceRoot,
    contractRange,
    requiredFeatures: op === 'evaluate-command' ? ['evaluate-command'] : [],
    optionalFeatureCheck: op === 'evaluate-network' ? 'evaluate-network' : null,
    bindEnvVar: POLICY_GUARD_BIND_ENV_VAR,
  });

  if (wsBind?.provider === 'disabled' || userBind?.provider === 'disabled') {
    const tier = wsBind?.provider === 'disabled' ? 'workspace' : 'user-binding';
    return {
      tier,
      directive: 'disabled',
      disabled: true,
      stages: [],
      candidates,
    };
  }

  if (wsBind?.provider === 'builtin' || userBind?.provider === 'builtin') {
    const tier = wsBind?.provider === 'builtin' ? 'workspace' : 'user-binding';
    const builtinStage = new BuiltinPolicyGuardStage(localEvaluator);
    return {
      tier,
      directive: 'builtin',
      disabled: false,
      stages: includeLocalFallback === false ? [] : [builtinStage],
      candidates,
    };
  }

  const explicitOrder = envVal
    ? envVal.split(',').map((s) => s.trim()).filter(Boolean)
    : Array.isArray(wsBind?.order) && wsBind.order.length > 0
      ? wsBind.order
      : Array.isArray(userBind?.order) && userBind.order.length > 0
        ? userBind.order
        : null;

  const pool = [...eligible];
  const builtinOnDiskOrDisabled =
    disabledSet.has(BUILTIN_POLICY_GUARD_ID) ||
    candidates.some((c) => c.id === BUILTIN_POLICY_GUARD_ID);

  if (includeLocalFallback !== false && !builtinOnDiskOrDisabled) {
    pool.push({
      kind: 'builtin',
      id: BUILTIN_POLICY_GUARD_ID,
      contractVersion: POLICY_GUARD_CONTRACT_VERSION,
      stage: new BuiltinPolicyGuardStage(localEvaluator),
    });
  }

  let ordered = pool;
  let tier = eligible.length > 0 ? 'auto-priority' : 'fallback';
  if (explicitOrder) {
    tier = envVal ? 'env' : wsBind?.order?.length ? 'workspace' : 'user-binding';
    const byId = new Map(pool.map((e) => [e.id, e]));
    const pinned = explicitOrder.map((id) => byId.get(id)).filter(Boolean);
    const pinnedIds = new Set(pinned.map((e) => e.id));
    const rest = pool.filter((e) => !pinnedIds.has(e.id));
    ordered = [...pinned, ...rest];
  }

  const stages = ordered.map(createStageFromCandidate);
  return {
    tier: stages.length > 0 ? (eligible.length > 0 || explicitOrder ? tier : 'fallback') : 'fallback',
    directive: stages.map((s) => s.id).join(',') || 'none',
    disabled: false,
    stages,
    candidates,
  };
}

export function evaluatePolicyGuardPipeline({
  op = 'evaluate-command',
  params = {},
  env = process.env,
  workspaceRoot = null,
  providers = null,
  contractRange = POLICY_GUARD_CONTRACT_RANGE,
  failMode = 'fail-closed',
  includeLocalFallback = true,
  localEvaluator = null,
} = {}) {
  if (op !== 'evaluate-command' && op !== 'evaluate-network') {
    return {
      ok: true,
      contract: POLICY_GUARD_CONTRACT,
      tier: 'validation',
      directive: 'invalid-op',
      shortCircuited: true,
      failClosed: true,
      stages: [],
      verdict: {
        decision: 'deny',
        reason: `Unsupported policy-guard@1 pipeline operation "${op}"`,
        ruleId: null,
        provider: null,
        failClosed: true,
      },
    };
  }

  const plan = resolvePolicyGuardPipeline({
    op,
    env,
    workspaceRoot,
    providers,
    contractRange,
    includeLocalFallback,
    localEvaluator,
  });

  if (plan.disabled) {
    return {
      ok: true,
      contract: POLICY_GUARD_CONTRACT,
      tier: plan.tier,
      directive: plan.directive,
      disabled: true,
      shortCircuited: false,
      failClosed: false,
      stages: [],
      verdict: {
        decision: 'allow',
        reason: null,
        ruleId: null,
        provider: null,
        failClosed: false,
      },
    };
  }

  if (plan.stages.length === 0) {
    const decision = failMode === 'fail-closed' ? 'deny' : 'allow';
    return {
      ok: true,
      contract: POLICY_GUARD_CONTRACT,
      tier: plan.tier,
      directive: plan.directive,
      shortCircuited: false,
      failClosed: failMode === 'fail-closed',
      stages: [],
      verdict: {
        decision,
        reason: failMode === 'fail-closed' ? 'No policy-guard@1 stages available (fail-closed)' : null,
        ruleId: null,
        provider: null,
        failClosed: failMode === 'fail-closed',
      },
    };
  }

  const strategy = new FailFastDenyPipelineStrategy({ failMode });
  return strategy.execute({
    stages: plan.stages,
    op,
    params,
    tier: plan.tier,
    directive: plan.directive,
    env,
  });
}

export function explainPolicyGuardPipeline({
  op = 'evaluate-command',
  env = process.env,
  workspaceRoot = null,
  providers = null,
  contractRange = POLICY_GUARD_CONTRACT_RANGE,
  includeLocalFallback = true,
} = {}) {
  const plan = resolvePolicyGuardPipeline({
    op,
    env,
    workspaceRoot,
    providers,
    contractRange,
    includeLocalFallback,
  });
  return {
    ok: true,
    contract: POLICY_GUARD_CONTRACT,
    contractRange,
    spiHome: resolveSpiHome(env),
    winningTier: plan.tier,
    directive: plan.directive,
    disabled: plan.disabled,
    stages: plan.stages.map((s) => ({
      id: s.id,
      contractVersion: s.contractVersion,
      transport: s.transport,
      stage: s.stage,
      features: s.features,
    })),
    candidates: plan.candidates,
  };
}
