import type { EngineInterface } from 'claude-code'

import {
  buildMessageReceivedSubscription,
  buildWireRequestEnvelope,
  contractProvidersDir,
  contractSubscriptionsDir,
  evaluateStateDiscovery,
  evaluateStaticOperation,
  expandTildePath,
  extractTransportConfig,
  parseProviderDescriptor,
  parseUserBindings,
  parseWireResponse,
  parseWorkspaceBindings,
  resolveSpiHomePath,
  resolveSpiSingleton,
  spiBindingsPath,
  workspaceHash,
  type SpiContractId,
  type SpiExecTransportConfig,
  type SpiInvokeOutcome,
  type SpiOpName,
  type SpiOpParams,
  type SpiOpResult,
  type SpiPort,
  type SpiProviderRecord,
  type SpiResolveResult,
  type SpiStateTransportConfig,
  type SpiUserBindingsFile,
  type SpiWorkspaceBindingsFile,
} from '../lib/spi'
import { readText, type SpiCache, type SpiCachedHome, type State } from './state'

// EngineInterface ($) adapter for zero-dependency Harness SPI consumption.
// All helper functions taking `$` are top-level function declarations so `claude plugin validate --strict`
// traces capability and environment variable usage accurately.

const EXEC_MAX_READS = 64
const SPI_HOME_TTL_MS = 60 * 60 * 1000
const SPI_FS_TTL_MS = 60 * 1000
const SPI_ABSENT_TTL_MS = 30 * 60 * 1000

export type SpiEnvironment = {
  readonly home?: string
  readonly xdgConfigHome?: string
  readonly spiHome?: string
  readonly path?: string
  readonly bindMessaging?: string
  readonly bindDiscovery?: string
  readonly bindInvocation?: string
}

export type SpiResolveOptions = {
  readonly requiredFeatures?: readonly string[]
  readonly contractRange?: string | null
  readonly workspaceRoot?: string | null
  readonly now?: number
}

function spiCacheOf(state: State): SpiCache {
  const spi = (state.spi ??= {})
  return (spi.cache ??= {
    binds: {},
    bindsInFlight: {},
    wsBindings: new Map(),
    wsBindingsInFlight: new Map(),
    providers: new Map(),
    providersInFlight: new Map(),
  })
}

function isFreshCache(at: number, now: number, ttlMs: number): boolean {
  return now >= at && now - at < ttlMs
}

/**
 * Synchronous fast-path check: returns true when `state.spi.cache` already knows
 * within TTL that no provider exists for `contractId` and no injected provider
 * is registered, so hot scan loops can skip `await invokeSpi(...)` completely.
 */
export function hasCachedNoSpiProvider(state: State, contractId: SpiContractId, now: number): boolean {
  if (state.spi?.injected?.[contractId] !== undefined) return false
  const cache = state.spi?.cache
  if (!cache?.home || !isFreshCache(cache.home.at, now, SPI_HOME_TTL_MS)) return false
  const spiHome = cache.home.spiHome
  if (spiHome === undefined) return true
  const existsHit = cache.spiHomeExists
  if (!existsHit || existsHit.spiHome !== spiHome) return false
  if (!isFreshCache(existsHit.at, now, existsHit.exists ? SPI_FS_TTL_MS : SPI_ABSENT_TTL_MS)) return false
  if (!existsHit.exists) return true
  const providersHit = cache.providers.get(contractId)
  if (!providersHit || providersHit.spiHome !== spiHome || providersHit.records.length > 0) return false
  return isFreshCache(providersHit.at, now, SPI_ABSENT_TTL_MS)
}

export async function readSpiEnv($: EngineInterface): Promise<SpiEnvironment> {
  const [home, xdgConfigHome, explicitSpiHome, bindMessaging, bindDiscovery, bindInvocation] = await Promise.all([
    $.env.get('HOME').catch(() => undefined),
    $.env.get('XDG_CONFIG_HOME').catch(() => undefined),
    $.env.get('HARNESS_SPI_HOME').catch(() => undefined),
    $.env.get('HARNESS_SPI_BIND_AGENT_MESSAGING_V1').catch(() => undefined),
    $.env.get('HARNESS_SPI_BIND_HARNESS_DISCOVERY_V1').catch(() => undefined),
    $.env.get('HARNESS_SPI_BIND_AGENT_INVOCATION_V0_1').catch(() => undefined),
  ])
  const spiHome = resolveSpiHomePath({ HARNESS_SPI_HOME: explicitSpiHome, XDG_CONFIG_HOME: xdgConfigHome, HOME: home })
  return { home, xdgConfigHome, spiHome, bindMessaging, bindDiscovery, bindInvocation }
}

async function fetchBaseSpiEnv($: EngineInterface, now: number): Promise<SpiCachedHome> {
  const [home, xdgConfigHome, explicitSpiHome] = await Promise.all([
    $.env.get('HOME').catch(() => undefined),
    $.env.get('XDG_CONFIG_HOME').catch(() => undefined),
    $.env.get('HARNESS_SPI_HOME').catch(() => undefined),
  ])
  const spiHome = resolveSpiHomePath({ HARNESS_SPI_HOME: explicitSpiHome, XDG_CONFIG_HOME: xdgConfigHome, HOME: home })
  return { at: now, home, xdgConfigHome, spiHome }
}

async function cachedBaseSpiEnv($: EngineInterface, state: State, now: number): Promise<SpiCachedHome> {
  const cache = spiCacheOf(state)
  if (cache.home && isFreshCache(cache.home.at, now, SPI_HOME_TTL_MS)) return cache.home
  if (cache.homeInFlight) return cache.homeInFlight
  const pending = fetchBaseSpiEnv($, now).then(res => {
    cache.home = res
    return res
  })
  cache.homeInFlight = pending
  try {
    return await pending
  } finally {
    if (cache.homeInFlight === pending) cache.homeInFlight = undefined
  }
}

async function readContractBindEnv($: EngineInterface, contractId: SpiContractId): Promise<string | undefined> {
  if (contractId === 'agent-messaging@1') return $.env.get('HARNESS_SPI_BIND_AGENT_MESSAGING_V1').catch(() => undefined)
  if (contractId === 'harness-discovery@1') return $.env.get('HARNESS_SPI_BIND_HARNESS_DISCOVERY_V1').catch(() => undefined)
  return $.env.get('HARNESS_SPI_BIND_AGENT_INVOCATION_V0_1').catch(() => undefined)
}

async function cachedContractBindEnv($: EngineInterface, state: State, contractId: SpiContractId, now: number): Promise<string | undefined> {
  const cache = spiCacheOf(state)
  const hit = cache.binds[contractId]
  if (hit && hit.at === now) return hit.value
  const inflight = cache.bindsInFlight[contractId]
  if (inflight && inflight.at === now) return inflight.promise
  const pending = readContractBindEnv($, contractId).then(value => {
    cache.binds[contractId] = { at: now, value }
    return value
  })
  cache.bindsInFlight[contractId] = { at: now, promise: pending }
  try {
    return await pending
  } finally {
    if (cache.bindsInFlight[contractId]?.promise === pending) delete cache.bindsInFlight[contractId]
  }
}

async function checkSpiHomeExists($: EngineInterface, spiHome: string): Promise<boolean> {
  return $.fs.exists(spiHome).catch(() => false)
}

async function cachedSpiHomeExists($: EngineInterface, state: State, spiHome: string | undefined, now: number): Promise<boolean> {
  if (!spiHome) return false
  const cache = spiCacheOf(state)
  const hit = cache.spiHomeExists
  if (hit && hit.spiHome === spiHome && isFreshCache(hit.at, now, hit.exists ? SPI_FS_TTL_MS : SPI_ABSENT_TTL_MS)) {
    return hit.exists
  }
  const inflight = cache.spiHomeExistsInFlight
  if (inflight && inflight.spiHome === spiHome && inflight.at === now) return inflight.promise
  const pending = checkSpiHomeExists($, spiHome).then(exists => {
    cache.spiHomeExists = { at: now, spiHome, exists }
    return exists
  })
  cache.spiHomeExistsInFlight = { spiHome, at: now, promise: pending }
  try {
    return await pending
  } finally {
    if (cache.spiHomeExistsInFlight?.promise === pending) cache.spiHomeExistsInFlight = undefined
  }
}

async function readUserBindingsCached(
  $: EngineInterface,
  state: State,
  spiHome: string | undefined,
  spiHomePresent: boolean,
  now: number,
): Promise<SpiUserBindingsFile | undefined> {
  if (!spiHome || !spiHomePresent) return undefined
  const cache = spiCacheOf(state)
  const hit = cache.userBindings
  if (hit && hit.spiHome === spiHome && isFreshCache(hit.at, now, hit.value ? SPI_FS_TTL_MS : SPI_ABSENT_TTL_MS)) {
    return hit.value
  }
  const inflight = cache.userBindingsInFlight
  if (inflight && inflight.spiHome === spiHome && inflight.at === now) return inflight.promise
  const pending = readText($, spiBindingsPath(spiHome)).then(raw => {
    const value = parseUserBindings(raw)
    cache.userBindings = { at: now, spiHome, value }
    return value
  })
  cache.userBindingsInFlight = { spiHome, at: now, promise: pending }
  try {
    return await pending
  } finally {
    if (cache.userBindingsInFlight?.promise === pending) cache.userBindingsInFlight = undefined
  }
}

async function readWsBindingsCached(
  $: EngineInterface,
  state: State,
  wsRoot: string | null,
  now: number,
): Promise<SpiWorkspaceBindingsFile | undefined> {
  if (!wsRoot) return undefined
  const cleanRoot = wsRoot.replace(/\/+$/, '')
  const cache = spiCacheOf(state)
  const hit = cache.wsBindings.get(cleanRoot)
  if (hit && isFreshCache(hit.at, now, hit.value ? SPI_FS_TTL_MS : SPI_ABSENT_TTL_MS)) {
    return hit.value
  }
  const inflight = cache.wsBindingsInFlight.get(cleanRoot)
  if (inflight && inflight.at === now) return inflight.promise
  const pending = readText($, `${cleanRoot}/.harness-spi.json`).then(raw => {
    const value = parseWorkspaceBindings(raw)
    cache.wsBindings.set(cleanRoot, { at: now, value })
    return value
  })
  cache.wsBindingsInFlight.set(cleanRoot, { at: now, promise: pending })
  try {
    return await pending
  } finally {
    if (cache.wsBindingsInFlight.get(cleanRoot)?.promise === pending) cache.wsBindingsInFlight.delete(cleanRoot)
  }
}

export async function listSpiProviders($: EngineInterface, spiHome: string | undefined, contractId: SpiContractId): Promise<SpiProviderRecord[]> {
  if (!spiHome) return []
  const dir = contractProvidersDir(spiHome, contractId)
  if (!dir) return []
  const entries = await $.fs.list(dir).catch(() => [])
  const jsonFiles = entries
    .filter(entry => entry.kind === 'file' && entry.name.endsWith('.json'))
    .sort((a, b) => a.name.localeCompare(b.name))
  const out: SpiProviderRecord[] = []
  for (const entry of jsonFiles) {
    const file = `${dir}/${entry.name}`
    const descriptor = parseProviderDescriptor(await readText($, file), contractId)
    if (descriptor) out.push({ descriptor, file })
  }
  return out
}

async function listSpiProvidersCached(
  $: EngineInterface,
  state: State,
  spiHome: string | undefined,
  spiHomePresent: boolean,
  contractId: SpiContractId,
  now: number,
): Promise<readonly SpiProviderRecord[]> {
  if (!spiHome || !spiHomePresent) return []
  const cache = spiCacheOf(state)
  const hit = cache.providers.get(contractId)
  if (hit && hit.spiHome === spiHome && isFreshCache(hit.at, now, hit.records.length > 0 ? SPI_FS_TTL_MS : SPI_ABSENT_TTL_MS)) {
    return hit.records
  }
  const inflight = cache.providersInFlight.get(contractId)
  if (inflight && inflight.spiHome === spiHome && inflight.at === now) return inflight.promise
  const pending = listSpiProviders($, spiHome, contractId).then(records => {
    cache.providers.set(contractId, { at: now, spiHome, records })
    return records
  })
  cache.providersInFlight.set(contractId, { spiHome, at: now, promise: pending })
  try {
    return await pending
  } finally {
    if (cache.providersInFlight.get(contractId)?.promise === pending) cache.providersInFlight.delete(contractId)
  }
}

export async function resolveSpi<TContract extends SpiContractId>(
  $: EngineInterface,
  state: State,
  contractId: TContract,
  options: SpiResolveOptions = {},
): Promise<{ readonly env: SpiEnvironment; readonly resolution: SpiResolveResult<TContract> }> {
  const now = options.now ?? (await $.clock.now())
  const cache = spiCacheOf(state)
  const wsRoot = options.workspaceRoot ?? (state.cwd || null)
  const cleanRoot = wsRoot ? wsRoot.replace(/\/+$/, '') : null
  const injected = state.spi?.injected?.[contractId]

  // Fast path: when base env, absent spiHome, and workspace bindings are all fresh in cache
  // and no injected provider exists, avoid spawning async FS/Promise.all work on hot scan ticks.
  const cachedHome = cache.home && isFreshCache(cache.home.at, now, SPI_HOME_TTL_MS) ? cache.home : undefined
  const cachedExists =
    cachedHome?.spiHome &&
    cache.spiHomeExists &&
    cache.spiHomeExists.spiHome === cachedHome.spiHome &&
    isFreshCache(cache.spiHomeExists.at, now, cache.spiHomeExists.exists ? SPI_FS_TTL_MS : SPI_ABSENT_TTL_MS)
      ? cache.spiHomeExists
      : undefined
  const cachedWs = cleanRoot ? cache.wsBindings.get(cleanRoot) : undefined
  const wsFresh = !cleanRoot || (cachedWs !== undefined && isFreshCache(cachedWs.at, now, cachedWs.value ? SPI_FS_TTL_MS : SPI_ABSENT_TTL_MS))
  if (cachedHome && (cachedHome.spiHome === undefined || (cachedExists && !cachedExists.exists)) && wsFresh && injected === undefined) {
    return {
      env: { home: cachedHome.home, xdgConfigHome: cachedHome.xdgConfigHome, spiHome: cachedHome.spiHome },
      resolution: resolveSpiSingleton(contractId, [], {
        workspaceBinding: cachedWs?.value?.bindings?.[contractId] ?? null,
        requiredFeatures: options.requiredFeatures,
        contractRange: options.contractRange,
      }),
    }
  }

  const baseEnv = cachedHome ?? (await cachedBaseSpiEnv($, state, now))
  const spiHomePresent = await cachedSpiHomeExists($, state, baseEnv.spiHome, now)
  const [userBindings, wsBindings, records] = await Promise.all([
    readUserBindingsCached($, state, baseEnv.spiHome, spiHomePresent, now),
    readWsBindingsCached($, state, wsRoot, now),
    listSpiProvidersCached($, state, baseEnv.spiHome, spiHomePresent, contractId, now),
  ])
  const hasCandidates = records.length > 0 || injected !== undefined
  const bindDirective = hasCandidates ? await cachedContractBindEnv($, state, contractId, now) : undefined
  const env: SpiEnvironment = {
    home: baseEnv.home,
    xdgConfigHome: baseEnv.xdgConfigHome,
    spiHome: baseEnv.spiHome,
    ...(contractId === 'agent-messaging@1'
      ? { bindMessaging: bindDirective }
      : contractId === 'harness-discovery@1'
        ? { bindDiscovery: bindDirective }
        : { bindInvocation: bindDirective }),
  }
  const resolution = resolveSpiSingleton(contractId, records, {
    envDirective: bindDirective,
    userBinding: userBindings?.contracts?.[contractId] ?? null,
    workspaceBinding: wsBindings?.bindings?.[contractId] ?? null,
    injected,
    requiredFeatures: options.requiredFeatures,
    contractRange: options.contractRange,
  })
  return { env, resolution }
}

async function runExecTransport<TResult>(
  $: EngineInterface,
  execConfig: SpiExecTransportConfig,
  envelope: object,
): Promise<{ readonly ok: true; readonly result: TResult } | { readonly ok: false; readonly error: { readonly code: 'UNAVAILABLE' | 'SCHEMA_MISMATCH' | 'INTERNAL' | 'INVALID_REQUEST' | 'INVALID_PARAMS' | 'UNSUPPORTED_OP' | 'TIMEOUT' | 'PERMISSION_DENIED'; readonly message: string; readonly retryable?: boolean } }> {
  const opened = await $.process.open({ argv: [execConfig.command, ...(execConfig.args ?? [])] }).catch(() => undefined)
  if (!opened) {
    return { ok: false, error: { code: 'UNAVAILABLE', message: `Unable to start SPI provider "${execConfig.command}"`, retryable: true } }
  }
  try {
    const sent = await $.process.send({ token: opened.token, text: `${JSON.stringify(envelope)}\n` }).then(
      () => true,
      () => false,
    )
    if (!sent) {
      return { ok: false, error: { code: 'UNAVAILABLE', message: `Failed writing SPI request to "${execConfig.command}"`, retryable: true } }
    }
    let buffer = ''
    for (let i = 0; i < EXEC_MAX_READS; i++) {
      const piece = await $.process.read({ token: opened.token }).catch(() => undefined)
      if (!piece || !('text' in piece) || typeof piece.text !== 'string') break
      buffer += piece.text
      const nl = buffer.indexOf('\n')
      if (nl !== -1) {
        const line = buffer.slice(0, nl).trim()
        if (line) return parseWireResponse<TResult>(line)
        buffer = buffer.slice(nl + 1)
      }
    }
    if (buffer.trim()) return parseWireResponse<TResult>(buffer.trim())
    return { ok: false, error: { code: 'INTERNAL', message: `SPI provider "${execConfig.command}" returned empty output` } }
  } finally {
    await $.process.close({ token: opened.token }).catch(() => undefined)
  }
}

export async function invokeSpi<TContract extends SpiContractId, TOp extends SpiOpName<TContract>>(
  $: EngineInterface,
  state: State,
  contractId: TContract,
  op: TOp,
  params: SpiOpParams<TContract, TOp>,
  options: SpiResolveOptions = {},
): Promise<SpiInvokeOutcome<SpiOpResult<TContract, TOp>>> {
  const now = options.now ?? (await $.clock.now())
  const { env, resolution } = await resolveSpi($, state, contractId, { ...options, now })
  const chosen = resolution.provider
  if (!chosen) {
    return {
      ok: false,
      provider: null,
      tier: resolution.tier,
      error: { code: 'UNAVAILABLE', message: `No ${contractId} provider available (${resolution.directive})`, retryable: true },
    }
  }

  if (chosen.kind === 'injected') {
    try {
      const result = await chosen.provider.invoke(op, params)
      return {
        ok: true,
        provider: chosen.provider.id,
        contractVersion: chosen.contractVersion,
        tier: resolution.tier,
        transport: 'injected',
        features: chosen.features,
        metadata: chosen.provider.metadata,
        result,
      }
    } catch (err) {
      return {
        ok: false,
        provider: chosen.provider.id,
        tier: resolution.tier,
        transport: 'injected',
        error: { code: 'INTERNAL', message: err instanceof Error ? err.message : String(err) },
      }
    }
  }

  const { descriptor, contractVersion, features, transport } = chosen
  if (transport === 'static') {
    const out = evaluateStaticOperation<SpiOpResult<TContract, TOp>>(descriptor, op, params as Readonly<Record<string, unknown>>, env.home)
    return out.ok
      ? { ok: true, provider: descriptor.id, contractVersion, tier: resolution.tier, transport: 'static', features, metadata: descriptor.metadata, result: out.result }
      : { ok: false, provider: descriptor.id, tier: resolution.tier, transport: 'static', error: out.error }
  }

  if (transport === 'state') {
    const stateCfg = extractTransportConfig<SpiStateTransportConfig>(descriptor, 'state')
    const regFile = stateCfg?.registryFile ? expandTildePath(stateCfg.registryFile, env.home) : undefined
    const regText = regFile ? await readText($, regFile) : undefined
    if (regText) {
      const p = params as { readonly scope?: string; readonly repoRoot?: string | null; readonly id?: string }
      let workspaceText: string | undefined
      if (p.scope === 'project' && p.repoRoot && stateCfg?.workspacesDir) {
        const wsDir = expandTildePath(stateCfg.workspacesDir, env.home)
        workspaceText = await readText($, `${wsDir}/${workspaceHash(p.repoRoot)}.json`)
      }
      let detailText: string | undefined
      if (op === 'get-harness' && p.id && stateCfg?.harnessesDir) {
        const hDir = expandTildePath(stateCfg.harnessesDir, env.home)
        detailText = await readText($, `${hDir}/${p.id}.json`)
      }
      if (contractId === 'harness-discovery@1') {
        const evaluated = evaluateStateDiscovery(regText, op, p, { home: env.home, workspaceText, detailText })
        if (evaluated.ok) {
          return {
            ok: true,
            provider: descriptor.id,
            contractVersion,
            tier: resolution.tier,
            transport: 'state',
            features,
            metadata: descriptor.metadata,
            result: evaluated.result as SpiOpResult<TContract, TOp>,
          }
        }
      }
    }
    // Hybrid provider fallback to exec when state file is absent or op is not served by state.
    const execFallback = extractTransportConfig<SpiExecTransportConfig>(descriptor, 'exec')
    if (!execFallback) {
      return {
        ok: false,
        provider: descriptor.id,
        tier: resolution.tier,
        transport: 'state',
        error: { code: 'UNAVAILABLE', message: `State file missing or unsupported op "${op}"`, retryable: true },
      }
    }
    const envelope = buildWireRequestEnvelope(contractId, op, params, {
      id: `hc-${now}-${op}`,
      contractVersion,
      context: { caller: 'harness-coordinator', workspace: state.cwd || null, deadlineMs: execFallback.timeoutMs ?? 15000, contractRange: options.contractRange ?? null },
    })
    const ran = await runExecTransport<SpiOpResult<TContract, TOp>>($, execFallback, envelope)
    return ran.ok
      ? { ok: true, provider: descriptor.id, contractVersion, tier: resolution.tier, transport: 'exec', features, metadata: descriptor.metadata, result: ran.result }
      : { ok: false, provider: descriptor.id, tier: resolution.tier, transport: 'exec', error: ran.error }
  }

  if (transport === 'exec') {
    const execCfg = extractTransportConfig<SpiExecTransportConfig>(descriptor, 'exec')
    if (!execCfg?.command) {
      return {
        ok: false,
        provider: descriptor.id,
        tier: resolution.tier,
        transport: 'exec',
        error: { code: 'UNAVAILABLE', message: 'exec transport not configured' },
      }
    }
    const envelope = buildWireRequestEnvelope(contractId, op, params, {
      id: `hc-${now}-${op}`,
      contractVersion,
      context: { caller: 'harness-coordinator', workspace: state.cwd || null, deadlineMs: execCfg.timeoutMs ?? 15000, contractRange: options.contractRange ?? null },
    })
    const ran = await runExecTransport<SpiOpResult<TContract, TOp>>($, execCfg, envelope)
    return ran.ok
      ? { ok: true, provider: descriptor.id, contractVersion, tier: resolution.tier, transport: 'exec', features, metadata: descriptor.metadata, result: ran.result }
      : { ok: false, provider: descriptor.id, tier: resolution.tier, transport: 'exec', error: ran.error }
  }

  return {
    ok: false,
    provider: descriptor.id,
    tier: resolution.tier,
    transport,
    error: { code: 'UNAVAILABLE', message: `Unsupported SPI transport "${transport}" in plugin runtime` },
  }
}

export function messagingSpoolPath(stateDir: string): string {
  return `${stateDir}/events/message-received.jsonl`
}

export async function ensureMessagingSubscription($: EngineInterface, state: State, nowArg?: number): Promise<void> {
  if (!state.dir) return
  const now = nowArg ?? (await $.clock.now())
  const env = await cachedBaseSpiEnv($, state, now)
  if (!env.spiHome) return
  const subsDir = contractSubscriptionsDir(env.spiHome, 'agent-messaging@1')
  if (!subsDir) return
  const subPath = `${subsDir}/harness-coordinator.json`
  const spoolPath = messagingSpoolPath(state.dir)
  if (state.spi?.subscribedMessaging === subPath) return
  const payload = buildMessageReceivedSubscription({
    spoolPath,
    registeredAt: new Date(now).toISOString(),
  })
  await $.fs.write(subPath, `${JSON.stringify(payload, null, 2)}\n`).catch(() => undefined)
  state.spi = { ...(state.spi ?? {}), subscribedMessaging: subPath }
}
