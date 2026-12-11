// Zero-dependency Harness SPI v0.1 IoC Consumer Port (harness-discovery@1) & Provider Registration (policy-guard@1).
// Rulebook NEVER references any concrete discovery plugin; any provider conforming to harness-discovery@1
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

export const SPI_VERSION = '0.1';
export const HARNESS_DISCOVERY_CONTRACT = 'harness-discovery@1';
export const POLICY_GUARD_CONTRACT = 'policy-guard@1';
const BIND_ENV_VAR = 'HARNESS_SPI_BIND_HARNESS_DISCOVERY_V1';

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

function resolveDiscoveryCandidate({ env = process.env, workspaceRoot = null, provider = null } = {}) {
  // Tier 1: Programmatic Constructor DI
  if (provider && typeof provider === 'object') {
    return {
      tier: 'injected',
      directive: provider.id || 'injected-provider',
      winner: { kind: 'injected', id: provider.id || 'injected-provider', provider },
      candidates: [{ id: provider.id || 'injected-provider', status: 'selected', tier: 'injected', transport: 'injected' }],
    };
  }

  // Tier 2: Environment override
  const envVal = env[BIND_ENV_VAR] ? String(env[BIND_ENV_VAR]).trim() : null;
  if (envVal === 'builtin' || envVal === 'disabled') {
    return { tier: 'env', directive: envVal, winner: null, candidates: [{ id: envVal, status: 'directive', tier: 'env' }] };
  }

  // Tier 3 & 4: Workspace (ID-only) & User bindings
  const wsBindFile = workspaceRoot ? readJsonSafe(path.join(path.resolve(workspaceRoot), '.harness-spi.json')) : null;
  const wsBind = wsBindFile?.bindings?.[HARNESS_DISCOVERY_CONTRACT] || null;
  const userBindings = readJsonSafe(path.join(resolveSpiHome(env), 'bindings.json'));
  const userBind = userBindings?.contracts?.[HARNESS_DISCOVERY_CONTRACT] || null;
  const disabledSet = new Set([...(userBind?.disabled || []), ...(wsBind?.disabled || [])]);

  // Tier 5: Auto-discover registered providers under ~/.config/harness-spi/contracts/harness-discovery@1/providers/
  const dir = path.join(spiContractDir(HARNESS_DISCOVERY_CONTRACT, env), 'providers');
  const eligible = [];
  const candidates = [];

  if (fs.existsSync(dir)) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!ent.isFile() || !ent.name.endsWith('.json')) continue;
      const file = path.join(dir, ent.name);
      const desc = readJsonSafe(file);
      if (!desc || !desc.id || desc.contract !== HARNESS_DISCOVERY_CONTRACT) continue;

      if (desc.enabled === false) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'disabled-in-descriptor', transport: desc.transport });
        continue;
      }
      if (disabledSet.has(desc.id)) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'disabled-by-binding', transport: desc.transport });
        continue;
      }
      const perms = checkDescriptorPerms(file);
      if (!perms.ok && ['exec', 'ipc', 'hybrid'].includes(desc.transport)) {
        candidates.push({ id: desc.id, status: 'skipped', reason: perms.reason, transport: desc.transport });
        continue;
      }
      const stateCfg = getTransportCfg(desc, 'state');
      const staticCfg = getTransportCfg(desc, 'static');
      const execCfg = getTransportCfg(desc, 'exec');
      if (desc.transport === 'state' && stateCfg?.registryFile && !fs.existsSync(expandTilde(stateCfg.registryFile, env))) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'stale', transport: 'state' });
        continue;
      }
      if (!stateCfg && !staticCfg && !execCfg) {
        candidates.push({ id: desc.id, status: 'skipped', reason: 'unsupported-sync-transport', transport: desc.transport });
        continue;
      }
      eligible.push({ kind: 'registry', id: desc.id, file, descriptor: desc });
      candidates.push({ id: desc.id, status: 'eligible', priority: Number(desc.priority ?? 100), transport: desc.transport });
    }
  }

  eligible.sort((a, b) => {
    const p = Number(b.descriptor.priority ?? 100) - Number(a.descriptor.priority ?? 100);
    return p !== 0 ? p : a.id.localeCompare(b.id);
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
      const adapter = h?.rulebookAdapter || h?.adapter || id;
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

export function explainHarnessDiscovery({ env = process.env, workspaceRoot = null, provider = null } = {}) {
  const plan = resolveDiscoveryCandidate({ env, workspaceRoot, provider });
  return {
    ok: true,
    contract: HARNESS_DISCOVERY_CONTRACT,
    spiHome: resolveSpiHome(env),
    winningTier: plan.tier,
    directive: plan.directive,
    winner: plan.winner
      ? {
          id: plan.winner.id,
          transport: plan.winner.kind === 'injected' ? 'injected' : plan.winner.descriptor.transport,
          features: plan.winner.kind === 'injected' ? plan.winner.provider.features || [] : plan.winner.descriptor.features || [],
        }
      : { id: 'builtin-marker-discovery', transport: 'builtin', features: ['detect', 'resolve-homes'] },
    candidates: plan.candidates,
  };
}

// Register Rulebook's event subscription directly under the neutral contract directory (provider-independent!).
export function registerDiscoverySubscription({ env = process.env, enabled = true } = {}) {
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
  const file = path.join(spiContractDir(POLICY_GUARD_CONTRACT, env), 'providers', 'rulebook-execpolicy.json');
  const guardScript = path.join(RULEBOOK_PLUGIN_ROOT, 'scripts', 'spi-policy-guard.mjs');
  const descriptor = {
    spiVersion: SPI_VERSION,
    contract: POLICY_GUARD_CONTRACT,
    id: 'rulebook-execpolicy',
    name: 'Rulebook Canonical Policy Guard',
    version: RULEBOOK_PKG.version,
    enabled: Boolean(enabled),
    priority: 100,
    stage: 'policy',
    features: ['evaluate-command', 'evaluate-network', 'compound-shell'],
    transport: 'exec',
    exec: {
      command: process.execPath,
      args: [guardScript],
      timeoutMs: 2500,
    },
    health: {
      mode: 'file-exists',
      path: guardScript,
    },
    metadata: {
      registeredBy: `ryanhelms/rulebook@${RULEBOOK_PKG.version}`,
      registeredAt: new Date().toISOString(),
    },
  };
  writeJsonAtomic(file, descriptor);
  return { ok: true, file, descriptor };
}
