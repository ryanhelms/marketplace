// Pure zero-dependency Harness SPI v0.2 consumer library (no I/O, no node:* imports).
// Implements strict contract typing, SemVer Option C range matching, 6-tier singleton resolution,
// state/static evaluators, wire request/response codecs, and CloudEvents subscription helpers.

import { sha256, toHex, utf8 } from './sign'

export const SPI_VERSION = '0.2' as const

export type SpiVersion = '0.1' | '0.2'
export type SpiTransportKind = 'static' | 'state' | 'exec' | 'ipc' | 'hybrid' | 'injected'
export type SpiResolutionTier = 'injected' | 'env' | 'workspace' | 'user-binding' | 'auto-priority' | 'fallback'

export type SpiErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_PARAMS'
  | 'UNSUPPORTED_OP'
  | 'TIMEOUT'
  | 'UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'SCHEMA_MISMATCH'
  | 'INTERNAL'

export interface SpiError {
  readonly code: SpiErrorCode
  readonly message: string
  readonly retryable?: boolean
}

export interface SpiOperationDef<TParams, TResult> {
  readonly params: TParams
  readonly result: TResult
}

export interface SpiContractDef<
  TId extends string = string,
  TOps extends Record<string, SpiOperationDef<object, unknown>> = Record<string, SpiOperationDef<object, unknown>>,
  TEvents extends Record<string, object> = Record<string, object>,
> {
  readonly id: TId
  readonly operations: TOps
  readonly events: TEvents
}

// ---- Contract 1: agent-messaging@1 ------------------------------------------

export interface AgentMessagingStatusParams {
  readonly identity?: string | null
}

export interface AgentMessagingStatusResult {
  readonly connected: boolean
  readonly identity?: string | null
  readonly transport?: string
  readonly maxBodyBytes?: number | null
}

export interface AgentMessagingSendParams {
  readonly to: string
  readonly room?: string | null
  readonly body: string
  readonly correlationId?: string | null
}

export interface AgentMessagingSendResult {
  readonly delivered: boolean
  readonly messageId?: string | null
}

export interface AgentMessagingInboxParams {
  readonly limit?: number
  readonly identity?: string | null
}

export interface AgentMessagingMessage {
  readonly id: string
  readonly from: string
  readonly to?: string
  readonly room?: string | null
  readonly body?: string
  readonly correlationId?: string | null
  readonly timestamp?: string
  readonly marker?: string
  readonly subject?: string
  readonly reply_to?: string
  readonly ts?: string
  readonly handled?: boolean
}

export interface AgentMessagingInboxResult {
  readonly messages: readonly AgentMessagingMessage[]
}

export interface AgentMessagingAckParams {
  readonly messageId: string
  readonly identity?: string | null
  readonly status?: 'handled' | 'rejected' | 'deferred'
  readonly note?: string | null
}

export interface AgentMessagingAckResult {
  readonly acknowledged: boolean
  readonly messageId: string
  readonly acknowledgedAt?: string | null
}

export interface AgentMessagingPeersParams {
  readonly room?: string | null
  readonly status?: 'online' | 'idle' | 'offline' | 'all'
  readonly limit?: number
}

export interface AgentMessagingPeer {
  readonly id: string
  readonly name?: string | null
  readonly harness?: string | null
  readonly status?: 'online' | 'idle' | 'offline' | 'unknown'
}

export interface AgentMessagingPeersResult {
  readonly peers: readonly AgentMessagingPeer[]
}

export interface AgentMessagingRoomsParams {
  readonly includeArchived?: boolean
  readonly limit?: number
}

export interface AgentMessagingRoom {
  readonly id: string
  readonly name?: string | null
  readonly topic?: string | null
  readonly memberCount?: number | null
}

export interface AgentMessagingRoomsResult {
  readonly rooms: readonly AgentMessagingRoom[]
}

export interface AgentMessagingReceivedEventData {
  readonly id: string
  readonly from: string
  readonly room?: string
  readonly body?: string
  readonly marker?: string
  readonly subject?: string
  readonly reply_to?: string
  readonly correlationId?: string | null
  readonly ts?: string
  readonly handled?: boolean
}

export interface AgentMessagingContract
  extends SpiContractDef<
    'agent-messaging@1',
    {
      readonly status: SpiOperationDef<AgentMessagingStatusParams, AgentMessagingStatusResult>
      readonly send: SpiOperationDef<AgentMessagingSendParams, AgentMessagingSendResult>
      readonly inbox: SpiOperationDef<AgentMessagingInboxParams, AgentMessagingInboxResult>
      readonly ack: SpiOperationDef<AgentMessagingAckParams, AgentMessagingAckResult>
      readonly peers: SpiOperationDef<AgentMessagingPeersParams, AgentMessagingPeersResult>
      readonly rooms: SpiOperationDef<AgentMessagingRoomsParams, AgentMessagingRoomsResult>
    },
    {
      readonly 'message.received': AgentMessagingReceivedEventData
    }
  > {}

// ---- Contract 2: harness-discovery@1 ----------------------------------------

export interface HarnessDiscoveryMetadata {
  readonly processPatterns?: readonly string[]
  readonly binaries?: readonly string[]
  readonly displayName?: string
}

export interface HarnessDiscoveryInfo {
  readonly id?: string
  readonly configDir?: string | null
  readonly adapter?: string | null
  readonly metadata?: HarnessDiscoveryMetadata | null
  readonly binaryVersion?: string | null
  readonly version?: string | null
  readonly detected?: boolean
}

export interface HarnessDiscoveryDetectParams {
  readonly scope?: 'global' | 'project'
  readonly repoRoot?: string | null
}

export interface HarnessDiscoveryDetectResult {
  readonly detectedIds: readonly string[]
  readonly harnesses: Readonly<Record<string, HarnessDiscoveryInfo>>
  readonly updatedAt?: string | null
}

export interface HarnessDiscoveryResolveHomesParams {}

export interface HarnessDiscoveryResolveHomesResult {
  readonly homes: Readonly<Record<string, string>>
  readonly updatedAt?: string | null
}

export interface HarnessDiscoveryGetHarnessParams {
  readonly id: string
}

export interface HarnessDiscoveryGetHarnessResult {
  readonly harness: HarnessDiscoveryInfo | null
}

export interface HarnessDiscoveryContract
  extends SpiContractDef<
    'harness-discovery@1',
    {
      readonly detect: SpiOperationDef<HarnessDiscoveryDetectParams, HarnessDiscoveryDetectResult>
      readonly 'resolve-homes': SpiOperationDef<HarnessDiscoveryResolveHomesParams, HarnessDiscoveryResolveHomesResult>
      readonly 'get-harness': SpiOperationDef<HarnessDiscoveryGetHarnessParams, HarnessDiscoveryGetHarnessResult>
    },
    {}
  > {}

// ---- Contract 3: agent-invocation@0.1 ---------------------------------------

export interface AgentInvocationTarget {
  readonly id: string
  readonly harness?: string
  readonly available?: boolean
}

export interface AgentInvocationListTargetsParams {}

export interface AgentInvocationListTargetsResult {
  readonly targets: readonly AgentInvocationTarget[]
}

export interface AgentInvocationSession {
  readonly sessionId?: string
  readonly id?: string
  readonly key?: string
  readonly target?: string
  readonly kind?: string
  readonly harness?: string
  readonly name?: string
  readonly cwd?: string
  readonly pid?: number
  readonly startedAt?: number | string
  readonly updatedAt?: string
  readonly status?: string
  readonly waitingFor?: string
  readonly background?: boolean
  readonly isBackground?: boolean
  readonly bg?: boolean
  readonly bgId?: string
  readonly model?: string
  readonly effort?: string
}

export interface AgentInvocationListSessionsParams {
  readonly target?: string | null
  readonly status?: 'active' | 'idle' | 'completed' | 'failed' | 'unknown'
  readonly limit?: number
}

export interface AgentInvocationListSessionsResult {
  readonly sessions: readonly AgentInvocationSession[]
  readonly updatedAt?: string | null
}

export interface AgentInvocationInvokeTurnParams {
  readonly target: string
  readonly prompt: string
  readonly cwd?: string | null
  readonly background?: boolean
}

export interface AgentInvocationInvokeTurnResult {
  readonly ok: boolean
  readonly sessionId?: string | null
  readonly bgId?: string | null
}

export interface AgentInvocationFanoutParams {
  readonly targets: readonly string[]
  readonly prompt: string
}

export interface AgentInvocationFanoutResult {
  readonly results: readonly { readonly target: string; readonly ok: boolean }[]
}

export interface AgentInvocationContract
  extends SpiContractDef<
    'agent-invocation@0.1',
    {
      readonly 'list-targets': SpiOperationDef<AgentInvocationListTargetsParams, AgentInvocationListTargetsResult>
      readonly 'list-sessions': SpiOperationDef<AgentInvocationListSessionsParams, AgentInvocationListSessionsResult>
      readonly 'invoke-turn': SpiOperationDef<AgentInvocationInvokeTurnParams, AgentInvocationInvokeTurnResult>
      readonly fanout: SpiOperationDef<AgentInvocationFanoutParams, AgentInvocationFanoutResult>
    },
    {}
  > {}

// ---- Typed Contract Registry & Generics -------------------------------------

export interface HarnessCoordinatorSpiRegistry {
  readonly 'agent-messaging@1': AgentMessagingContract
  readonly 'harness-discovery@1': HarnessDiscoveryContract
  readonly 'agent-invocation@0.1': AgentInvocationContract
}

export type SpiContractId = keyof HarnessCoordinatorSpiRegistry & string
export type SpiOpName<TContract extends SpiContractId> = keyof HarnessCoordinatorSpiRegistry[TContract]['operations'] & string
export type SpiOpParams<
  TContract extends SpiContractId,
  TOp extends SpiOpName<TContract>,
> = HarnessCoordinatorSpiRegistry[TContract]['operations'][TOp] extends SpiOperationDef<infer TParams, unknown>
  ? TParams
  : never
export type SpiOpResult<
  TContract extends SpiContractId,
  TOp extends SpiOpName<TContract>,
> = HarnessCoordinatorSpiRegistry[TContract]['operations'][TOp] extends SpiOperationDef<unknown, infer TResult>
  ? TResult
  : never

// ---- Provider Descriptor, Bindings & Injected Port Contracts ----------------

export interface SpiStateTransportConfig {
  readonly registryFile?: string
  readonly workspacesDir?: string
  readonly harnessesDir?: string
  readonly maxStalenessMs?: number
}

export interface SpiExecTransportConfig {
  readonly command: string
  readonly args?: readonly string[]
  readonly timeoutMs?: number
  readonly env?: Readonly<Record<string, string>>
}

export interface SpiIpcTransportConfig {
  readonly protocol: 'unix' | 'pipe' | 'http' | 'https' | 'mcp-bridge'
  readonly socketPath?: string
  readonly endpoint?: string
  readonly timeoutMs?: number
}

export interface SpiProviderMetadata {
  readonly maxBodyBytes?: number
}

export interface SpiProviderDescriptor {
  readonly spiVersion?: SpiVersion
  readonly contract: string
  readonly contractVersion?: string
  readonly id: string
  readonly name?: string
  readonly version?: string
  readonly enabled?: boolean
  readonly priority?: number
  readonly stage?: string
  readonly features?: readonly string[]
  readonly transport: SpiTransportKind
  readonly static?: Readonly<Record<string, unknown>>
  readonly state?: SpiStateTransportConfig
  readonly exec?: SpiExecTransportConfig
  readonly ipc?: SpiIpcTransportConfig
  readonly transports?: {
    readonly static?: Readonly<Record<string, unknown>>
    readonly state?: SpiStateTransportConfig
    readonly exec?: SpiExecTransportConfig
    readonly ipc?: SpiIpcTransportConfig
  }
  readonly opRouting?: Readonly<Record<string, readonly string[]>>
  readonly metadata?: SpiProviderMetadata
}

export interface SpiProviderRecord {
  readonly descriptor: SpiProviderDescriptor
  readonly file: string
}

export interface SpiUserContractBinding {
  readonly provider?: string
  readonly contractRange?: string
  readonly disabled?: readonly string[]
}

export interface SpiUserBindingsFile {
  readonly spiVersion?: SpiVersion
  readonly contracts?: Readonly<Record<string, SpiUserContractBinding>>
}

export interface SpiWorkspaceContractBinding {
  readonly preferred?: readonly string[]
  readonly provider?: string
  readonly contractRange?: string
  readonly disabled?: readonly string[]
}

export interface SpiWorkspaceBindingsFile {
  readonly spiVersion?: SpiVersion
  readonly bindings?: Readonly<Record<string, SpiWorkspaceContractBinding>>
}

export interface SpiInjectedProvider<TContract extends SpiContractId> {
  readonly id: string
  readonly contractVersion?: string
  readonly priority?: number
  readonly features?: readonly string[]
  readonly metadata?: SpiProviderMetadata
  invoke<TOp extends SpiOpName<TContract>>(
    op: TOp,
    params: SpiOpParams<TContract, TOp>,
  ): Promise<SpiOpResult<TContract, TOp>> | SpiOpResult<TContract, TOp>
}

export type SpiInjectedProvidersMap = {
  readonly [K in SpiContractId]?: SpiInjectedProvider<K> | readonly SpiInjectedProvider<K>[]
}

export interface SpiResolutionCandidate {
  readonly id: string
  readonly status: 'eligible' | 'skipped'
  readonly reason?: string
  readonly contractVersion: string
  readonly priority: number
  readonly transport: SpiTransportKind
}

export interface SpiResolvedFileProvider {
  readonly kind: 'file'
  readonly descriptor: SpiProviderDescriptor
  readonly file: string
  readonly contractVersion: string
  readonly features: readonly string[]
  readonly transport: SpiTransportKind
}

export interface SpiResolvedInjectedProvider<TContract extends SpiContractId> {
  readonly kind: 'injected'
  readonly provider: SpiInjectedProvider<TContract>
  readonly contractVersion: string
  readonly features: readonly string[]
}

export type SpiResolvedProvider<TContract extends SpiContractId> =
  | SpiResolvedFileProvider
  | SpiResolvedInjectedProvider<TContract>

export interface SpiResolveResult<TContract extends SpiContractId> {
  readonly provider: SpiResolvedProvider<TContract> | null
  readonly tier: SpiResolutionTier
  readonly directive: string
  readonly candidates: readonly SpiResolutionCandidate[]
}

export interface SpiInvokeSuccess<TResult> {
  readonly ok: true
  readonly provider: string
  readonly contractVersion: string
  readonly tier: SpiResolutionTier
  readonly transport: SpiTransportKind
  readonly features: readonly string[]
  readonly metadata?: SpiProviderMetadata
  readonly result: TResult
}

export interface SpiInvokeFailure {
  readonly ok: false
  readonly provider: string | null
  readonly tier: SpiResolutionTier
  readonly transport?: SpiTransportKind
  readonly error: SpiError
}

export type SpiInvokeOutcome<TResult> = SpiInvokeSuccess<TResult> | SpiInvokeFailure

// ---- EIP Wire & CloudEvents Envelopes ---------------------------------------

export interface SpiWireRequestContext {
  readonly caller?: string
  readonly workspace?: string | null
  readonly deadlineMs?: number
  readonly contractRange?: string | null
}

export interface SpiWireRequestEnvelope<TParams> {
  readonly spi: SpiVersion
  readonly id: string
  readonly contract: string
  readonly contractVersion?: string
  readonly op: string
  readonly params: TParams
  readonly context?: SpiWireRequestContext
}

export interface SpiWireResponseEnvelope<TResult> {
  readonly spi?: SpiVersion
  readonly id?: string
  readonly ok: boolean
  readonly provider?: string
  readonly result?: TResult
  readonly error?: SpiError
}

export interface SpiEventEnvelope<TData> {
  readonly spi?: SpiVersion
  readonly id: string
  readonly contract: string
  readonly contractVersion?: string
  readonly type: string
  readonly source: string
  readonly time: string
  readonly subject: string | null
  readonly correlationId: string | null
  readonly data: TData
}

export interface SpiEventSubscription {
  readonly spiVersion: SpiVersion
  readonly id: string
  readonly contract: string
  readonly enabled: boolean
  readonly description: string
  readonly events: readonly string[]
  readonly filter: Readonly<Record<string, unknown>>
  readonly delivery: {
    readonly transport: 'exec'
    readonly command: string
    readonly args: readonly string[]
    readonly timeoutMs: number
  }
  readonly debounceMs: number
  readonly cooldownMs: number
  readonly registeredAt: string
}

// ---- GoF Port & Adapter Interfaces ------------------------------------------

export interface SpiPort<TContract extends SpiContractId> {
  resolve(requiredFeatures?: readonly string[], contractRange?: string | null): Promise<SpiResolveResult<TContract>>
  invoke<TOp extends SpiOpName<TContract>>(
    op: TOp,
    params: SpiOpParams<TContract, TOp>,
    requiredFeatures?: readonly string[],
    contractRange?: string | null,
  ): Promise<SpiInvokeOutcome<SpiOpResult<TContract, TOp>>>
}

// ---- Pure SemVer & Path Helpers ---------------------------------------------

export interface SpiSemver {
  readonly major: number
  readonly minor: number
  readonly patch: number
  readonly pre: readonly string[]
}

const CONTRACT_RE =
  /^(?:(?:@[a-z0-9][a-z0-9-]{0,38}|local|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+)\/)?[a-z][a-z0-9-]{1,62}@(?:[1-9][0-9]*|0\.(?:0|[1-9][0-9]*))$/
const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

export function parseSemver(raw: unknown): SpiSemver | null {
  const m = SEMVER_RE.exec(String(raw ?? '').trim())
  if (!m) return null
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ? m[4].split('.') : [] }
}

export function compareSemver(a: SpiSemver, b: SpiSemver): number {
  if (a.major !== b.major) return a.major - b.major
  if (a.minor !== b.minor) return a.minor - b.minor
  if (a.patch !== b.patch) return a.patch - b.patch
  if (a.pre.length === 0 && b.pre.length === 0) return 0
  if (a.pre.length === 0) return 1
  if (b.pre.length === 0) return -1
  const len = Math.max(a.pre.length, b.pre.length)
  for (let i = 0; i < len; i++) {
    const ai = a.pre[i]
    const bi = b.pre[i]
    if (ai === undefined) return -1
    if (bi === undefined) return 1
    if (ai === bi) continue
    const an = /^\d+$/.test(ai)
    const bn = /^\d+$/.test(bi)
    if (an && bn) return Number(ai) - Number(bi)
    if (an) return -1
    if (bn) return 1
    return ai < bi ? -1 : 1
  }
  return 0
}

export function defaultContractVersion(contractId: string): string {
  const epoch = contractId.slice(contractId.lastIndexOf('@') + 1)
  return epoch.startsWith('0.') ? `${epoch}.0` : `${epoch}.0.0`
}

export function matchesContractEpoch(contractId: string, sv: SpiSemver): boolean {
  const epoch = contractId.slice(contractId.lastIndexOf('@') + 1)
  if (epoch.startsWith('0.')) return sv.major === 0 && sv.minor === Number(epoch.slice(2))
  return sv.major === Number(epoch)
}

export function satisfiesSemver(version: string | SpiSemver, range?: string | null): boolean {
  if (!range || range === '*') return true
  const sv = typeof version === 'string' ? parseSemver(version) : version
  if (!sv) return false
  for (const branch of String(range).split('||')) {
    const tokens = branch.trim().split(/\s+/).filter(Boolean)
    if (tokens.length === 0) continue
    let ok = true
    let preMatch = false
    for (const tok of tokens) {
      if (tok === '*' || tok === 'x' || tok === 'X') continue
      const m = /^(<=|>=|<|>|=|\^|~)?(.+)$/.exec(tok)
      if (!m) {
        ok = false
        break
      }
      const op = m[1] || '='
      const tv = parseSemver(m[2])
      if (!tv) {
        ok = false
        break
      }
      if (tv.pre.length > 0 && tv.major === sv.major && tv.minor === sv.minor && tv.patch === sv.patch) preMatch = true
      if (op === '^') {
        const upper: SpiSemver =
          tv.major > 0
            ? { major: tv.major + 1, minor: 0, patch: 0, pre: [] }
            : tv.minor > 0
              ? { major: 0, minor: tv.minor + 1, patch: 0, pre: [] }
              : { major: 0, minor: 0, patch: tv.patch + 1, pre: [] }
        if (compareSemver(sv, tv) < 0 || compareSemver(sv, upper) >= 0) ok = false
      } else if (op === '~') {
        const upper: SpiSemver = { major: tv.major, minor: tv.minor + 1, patch: 0, pre: [] }
        if (compareSemver(sv, tv) < 0 || compareSemver(sv, upper) >= 0) ok = false
      } else {
        const cmp = compareSemver(sv, tv)
        if (
          (op === '=' && cmp !== 0) ||
          (op === '>' && cmp <= 0) ||
          (op === '>=' && cmp < 0) ||
          (op === '<' && cmp >= 0) ||
          (op === '<=' && cmp > 0)
        ) {
          ok = false
        }
      }
      if (!ok) break
    }
    if (ok && (sv.pre.length === 0 || preMatch)) return true
  }
  return false
}

function cleanTrailingSlash(p: string): string {
  const trimmed = p.replace(/\/+$/, '')
  return trimmed || '/'
}

export function resolveSpiHomePath(env: { readonly HARNESS_SPI_HOME?: string; readonly XDG_CONFIG_HOME?: string; readonly HOME?: string }): string | undefined {
  const explicit = env.HARNESS_SPI_HOME?.trim()
  if (explicit) return cleanTrailingSlash(explicit)
  const xdg = env.XDG_CONFIG_HOME?.trim()
  if (xdg) return `${cleanTrailingSlash(xdg)}/harness-spi`
  const home = env.HOME?.trim()
  if (home) return `${cleanTrailingSlash(home)}/.config/harness-spi`
  return undefined
}

export function expandTildePath(value: string, home?: string): string {
  if (!home) return value
  const base = cleanTrailingSlash(home)
  if (value === '~') return base
  if (value.startsWith('~/') || value.startsWith('~\\')) return `${base}/${value.slice(2)}`
  return value
}

export function deepExpandTildeValue<T>(value: T, home?: string): T {
  if (!home) return value
  if (typeof value === 'string') return expandTildePath(value, home) as T
  if (Array.isArray(value)) return value.map(item => deepExpandTildeValue(item, home)) as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = deepExpandTildeValue(v, home)
    return out as T
  }
  return value
}

export function contractSlug(contractId: string): string | undefined {
  return CONTRACT_RE.test(contractId) ? contractId.replace(/\//g, '__') : undefined
}

export function spiBindingsPath(spiHome: string): string {
  return `${cleanTrailingSlash(spiHome)}/bindings.json`
}

export function contractProvidersDir(spiHome: string, contractId: string): string | undefined {
  const slug = contractSlug(contractId)
  return slug ? `${cleanTrailingSlash(spiHome)}/contracts/${slug}/providers` : undefined
}

export function contractSubscriptionsDir(spiHome: string, contractId: string): string | undefined {
  const slug = contractSlug(contractId)
  return slug ? `${cleanTrailingSlash(spiHome)}/contracts/${slug}/subscriptions` : undefined
}

export function workspaceHash(repoRoot: string): string {
  return toHex(sha256(utf8(cleanTrailingSlash(repoRoot)))).slice(0, 12)
}

// ---- Descriptor & Bindings Parsers ------------------------------------------

export function parseProviderDescriptor(text: string | undefined, expectedContract: string): SpiProviderDescriptor | undefined {
  if (!text) return undefined
  try {
    const parsed = JSON.parse(text) as Partial<SpiProviderDescriptor> | null
    if (!parsed || typeof parsed !== 'object') return undefined
    if (typeof parsed.id !== 'string' || !parsed.id.trim()) return undefined
    if (parsed.contract !== expectedContract) return undefined
    if (typeof parsed.transport !== 'string' || !parsed.transport.trim()) return undefined
    return parsed as SpiProviderDescriptor
  } catch {
    return undefined
  }
}

export function parseUserBindings(text: string | undefined): SpiUserBindingsFile | undefined {
  if (!text) return undefined
  try {
    const parsed = JSON.parse(text) as SpiUserBindingsFile | null
    return parsed && typeof parsed === 'object' ? parsed : undefined
  } catch {
    return undefined
  }
}

export function parseWorkspaceBindings(text: string | undefined): SpiWorkspaceBindingsFile | undefined {
  if (!text) return undefined
  try {
    const parsed = JSON.parse(text) as SpiWorkspaceBindingsFile | null
    return parsed && typeof parsed === 'object' ? parsed : undefined
  } catch {
    return undefined
  }
}

export function extractTransportConfig<TConfig>(
  descriptor: SpiProviderDescriptor,
  kind: 'static' | 'state' | 'exec' | 'ipc',
): TConfig | undefined {
  const direct = descriptor[kind]
  if (descriptor.transport === kind && direct !== undefined) return direct as TConfig
  const hybrid = descriptor.transports?.[kind]
  if (hybrid !== undefined) return hybrid as TConfig
  return undefined
}

// ---- 6-Tier Singleton Resolution --------------------------------------------

export interface SpiResolveInput<TContract extends SpiContractId> {
  readonly envDirective?: string | null
  readonly workspaceBinding?: SpiWorkspaceContractBinding | null
  readonly userBinding?: SpiUserContractBinding | null
  readonly injected?: SpiInjectedProvider<TContract> | readonly SpiInjectedProvider<TContract>[]
  readonly requiredFeatures?: readonly string[]
  readonly contractRange?: string | null
  readonly executableTransports?: ReadonlySet<SpiTransportKind>
}

const DEFAULT_SUPPORTED: ReadonlySet<SpiTransportKind> = new Set(['static', 'state', 'exec', 'hybrid', 'injected'])

function firstExecutableTransport(
  descriptor: SpiProviderDescriptor,
  supported: ReadonlySet<SpiTransportKind>,
): SpiTransportKind | undefined {
  if (descriptor.transport === 'hybrid') {
    if (supported.has('state') && extractTransportConfig(descriptor, 'state')) return 'state'
    if (supported.has('static') && extractTransportConfig(descriptor, 'static')) return 'static'
    if (supported.has('exec') && extractTransportConfig(descriptor, 'exec')) return 'exec'
    if (supported.has('ipc') && extractTransportConfig(descriptor, 'ipc')) return 'ipc'
    return undefined
  }
  const kind = descriptor.transport
  if (!supported.has(kind)) return undefined
  if (kind === 'static' || kind === 'state' || kind === 'exec' || kind === 'ipc') {
    return extractTransportConfig(descriptor, kind) ? kind : undefined
  }
  return undefined
}

export function resolveSpiSingleton<TContract extends SpiContractId>(
  contractId: TContract,
  records: readonly SpiProviderRecord[],
  input: SpiResolveInput<TContract> = {},
): SpiResolveResult<TContract> {
  const candidates: SpiResolutionCandidate[] = []
  const requiredFeatures = input.requiredFeatures ?? []
  const supported = input.executableTransports ?? DEFAULT_SUPPORTED
  const activeRanges = [input.contractRange, input.workspaceBinding?.contractRange, input.userBinding?.contractRange].filter(
    (r): r is string => Boolean(r && r.trim()),
  )
  const disabled = new Set<string>([...(input.userBinding?.disabled ?? []), ...(input.workspaceBinding?.disabled ?? [])])

  // Tier 1: Injected test/host providers
  const injectedList = input.injected ? (Array.isArray(input.injected) ? input.injected : [input.injected]) : []
  const eligibleInjected: Array<{
    readonly provider: SpiInjectedProvider<TContract>
    readonly contractVersion: string
    readonly parsedVer: SpiSemver
    readonly features: readonly string[]
    readonly priority: number
  }> = []
  for (const inj of injectedList) {
    const ver = inj.contractVersion?.trim() || defaultContractVersion(contractId)
    const parsedVer = parseSemver(ver)
    if (!parsedVer || !matchesContractEpoch(contractId, parsedVer)) continue
    if (disabled.has(inj.id)) continue
    if (activeRanges.some(r => !satisfiesSemver(parsedVer, r))) continue
    const features = inj.features ?? []
    if (requiredFeatures.some(f => !features.includes(f))) continue
    eligibleInjected.push({ provider: inj, contractVersion: ver, parsedVer, features, priority: inj.priority ?? 100 })
  }
  eligibleInjected.sort(
    (a, b) => b.priority - a.priority || compareSemver(b.parsedVer, a.parsedVer) || a.provider.id.localeCompare(b.provider.id),
  )

  const envVal = input.envDirective?.trim() || null
  if (envVal === 'builtin' || envVal === 'disabled') {
    return { provider: null, tier: 'env', directive: envVal, candidates }
  }
  if (eligibleInjected.length > 0 && (!envVal || eligibleInjected.some(e => e.provider.id === envVal))) {
    const chosen = (envVal ? eligibleInjected.find(e => e.provider.id === envVal) : eligibleInjected[0]) ?? eligibleInjected[0]!
    return {
      provider: {
        kind: 'injected',
        provider: chosen.provider,
        contractVersion: chosen.contractVersion,
        features: chosen.features,
      },
      tier: 'injected',
      directive: chosen.provider.id,
      candidates: [
        {
          id: chosen.provider.id,
          status: 'eligible',
          contractVersion: chosen.contractVersion,
          priority: chosen.priority,
          transport: 'injected',
        },
      ],
    }
  }

  // Tiers 2-5: File-registered descriptors
  const eligible: Array<{
    readonly descriptor: SpiProviderDescriptor
    readonly file: string
    readonly contractVersion: string
    readonly parsedVer: SpiSemver
    readonly priority: number
    readonly features: readonly string[]
    readonly transport: SpiTransportKind
  }> = []

  for (const { descriptor, file } of records) {
    const ver = descriptor.contractVersion?.trim() || defaultContractVersion(contractId)
    const parsedVer = parseSemver(ver)
    const priority = Number(descriptor.priority ?? 0)
    if (!parsedVer || !matchesContractEpoch(contractId, parsedVer)) {
      candidates.push({ id: descriptor.id, status: 'skipped', reason: 'invalid-contract-version', contractVersion: ver, priority, transport: descriptor.transport })
      continue
    }
    if (descriptor.enabled === false) {
      candidates.push({ id: descriptor.id, status: 'skipped', reason: 'disabled-in-descriptor', contractVersion: ver, priority, transport: descriptor.transport })
      continue
    }
    if (disabled.has(descriptor.id)) {
      candidates.push({ id: descriptor.id, status: 'skipped', reason: 'disabled-by-binding', contractVersion: ver, priority, transport: descriptor.transport })
      continue
    }
    const failedRange = activeRanges.find(r => !satisfiesSemver(parsedVer, r))
    if (failedRange) {
      candidates.push({ id: descriptor.id, status: 'skipped', reason: `version-mismatch:${ver}!~${failedRange}`, contractVersion: ver, priority, transport: descriptor.transport })
      continue
    }
    const features = Array.isArray(descriptor.features) ? descriptor.features : []
    const missing = requiredFeatures.filter(f => !features.includes(f))
    if (missing.length > 0) {
      candidates.push({ id: descriptor.id, status: 'skipped', reason: `missing-feature:${missing.join(',')}`, contractVersion: ver, priority, transport: descriptor.transport })
      continue
    }
    const transport = firstExecutableTransport(descriptor, supported)
    if (!transport) {
      candidates.push({ id: descriptor.id, status: 'skipped', reason: `unsupported-transport:${descriptor.transport}`, contractVersion: ver, priority, transport: descriptor.transport })
      continue
    }
    eligible.push({ descriptor, file, contractVersion: ver, parsedVer, priority, features, transport })
    candidates.push({ id: descriptor.id, status: 'eligible', contractVersion: ver, priority, transport })
  }

  eligible.sort((a, b) => b.priority - a.priority || compareSemver(b.parsedVer, a.parsedVer) || a.descriptor.id.localeCompare(b.descriptor.id))

  const pickFile = (hit: (typeof eligible)[number]): SpiResolvedFileProvider => ({
    kind: 'file',
    descriptor: hit.descriptor,
    file: hit.file,
    contractVersion: hit.contractVersion,
    features: hit.features,
    transport: hit.transport,
  })

  if (envVal) {
    const hit = eligible.find(item => item.descriptor.id === envVal)
    if (hit) return { provider: pickFile(hit), tier: 'env', directive: envVal, candidates }
  }

  const wsBind = input.workspaceBinding
  if (wsBind) {
    const preferred = wsBind.preferred ?? (wsBind.provider ? [wsBind.provider] : [])
    for (const id of preferred) {
      if (id === 'builtin' || id === 'disabled') return { provider: null, tier: 'workspace', directive: id, candidates }
      const hit = eligible.find(item => item.descriptor.id === id)
      if (hit) return { provider: pickFile(hit), tier: 'workspace', directive: id, candidates }
    }
  }

  const userProv = input.userBinding?.provider
  if (userProv) {
    if (userProv === 'builtin' || userProv === 'disabled') return { provider: null, tier: 'user-binding', directive: userProv, candidates }
    const hit = eligible.find(item => item.descriptor.id === userProv)
    if (hit) return { provider: pickFile(hit), tier: 'user-binding', directive: userProv, candidates }
  }

  if (eligible.length > 0) {
    const first = eligible[0]!
    return { provider: pickFile(first), tier: 'auto-priority', directive: first.descriptor.id, candidates }
  }

  return { provider: null, tier: 'fallback', directive: 'builtin', candidates }
}

// ---- Wire Codecs & Static/State Evaluators ----------------------------------

export function buildWireRequestEnvelope<TParams>(
  contract: string,
  op: string,
  params: TParams,
  options: { readonly id: string; readonly contractVersion?: string; readonly context?: SpiWireRequestContext },
): SpiWireRequestEnvelope<TParams> {
  return {
    spi: SPI_VERSION,
    id: options.id,
    contract,
    ...(options.contractVersion ? { contractVersion: options.contractVersion } : {}),
    op,
    params,
    ...(options.context ? { context: options.context } : {}),
  }
}

export function parseWireResponse<TResult>(raw: string): { readonly ok: true; readonly result: TResult } | { readonly ok: false; readonly error: SpiError } {
  let parsed: SpiWireResponseEnvelope<TResult> | null = null
  try {
    parsed = JSON.parse(raw) as SpiWireResponseEnvelope<TResult> | null
  } catch (err) {
    return { ok: false, error: { code: 'SCHEMA_MISMATCH', message: err instanceof Error ? err.message : String(err) } }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: { code: 'SCHEMA_MISMATCH', message: 'Response envelope is not an object' } }
  }
  if (parsed.ok === false) {
    return { ok: false, error: parsed.error ?? { code: 'INTERNAL', message: 'Provider returned ok:false' } }
  }
  if (parsed.ok !== true) {
    return { ok: false, error: { code: 'SCHEMA_MISMATCH', message: 'Response envelope missing boolean "ok"' } }
  }
  return { ok: true, result: parsed.result as TResult }
}

export function parseSpiEventEnvelope<TData extends object>(line: string): SpiEventEnvelope<TData> | undefined {
  const trimmed = line.trim()
  if (!trimmed) return undefined
  try {
    const parsed = JSON.parse(trimmed) as Partial<SpiEventEnvelope<TData>> | null
    if (!parsed || typeof parsed !== 'object') return undefined
    if (typeof parsed.id !== 'string' || typeof parsed.contract !== 'string' || typeof parsed.type !== 'string') return undefined
    if (!parsed.data || typeof parsed.data !== 'object') return undefined
    return {
      spi: parsed.spi,
      id: parsed.id,
      contract: parsed.contract,
      contractVersion: parsed.contractVersion,
      type: parsed.type,
      source: typeof parsed.source === 'string' ? parsed.source : 'unknown',
      time: typeof parsed.time === 'string' ? parsed.time : '',
      subject: typeof parsed.subject === 'string' ? parsed.subject : null,
      correlationId: typeof parsed.correlationId === 'string' ? parsed.correlationId : null,
      data: parsed.data,
    }
  } catch {
    return undefined
  }
}

export function buildMessageReceivedSubscription(options: {
  readonly spoolPath: string
  readonly registeredAt: string
}): SpiEventSubscription {
  return {
    spiVersion: SPI_VERSION,
    id: 'harness-coordinator',
    contract: 'agent-messaging@1',
    enabled: true,
    description: 'Subscribe harness-coordinator sessions to inbound agent-messaging@1 message.received CloudEvents.',
    events: ['message.received'],
    filter: {},
    delivery: {
      transport: 'exec',
      command: 'tee',
      args: ['-a', options.spoolPath],
      timeoutMs: 5000,
    },
    debounceMs: 250,
    cooldownMs: 500,
    registeredAt: options.registeredAt,
  }
}

export function evaluateStaticOperation<TResult>(
  descriptor: SpiProviderDescriptor,
  op: string,
  params: Readonly<Record<string, unknown>>,
  home?: string,
): { readonly ok: true; readonly result: TResult } | { readonly ok: false; readonly error: SpiError } {
  const rawStatic = extractTransportConfig<Readonly<Record<string, unknown>>>(descriptor, 'static')
  if (!rawStatic) {
    return { ok: false, error: { code: 'UNAVAILABLE', message: 'static transport not configured' } }
  }
  const expanded = deepExpandTildeValue(rawStatic, home)
  if (Object.prototype.hasOwnProperty.call(expanded, op)) {
    return { ok: true, result: expanded[op] as TResult }
  }
  if (descriptor.contract === 'harness-discovery@1') {
    const detectBlock = expanded.detect as { readonly harnesses?: Readonly<Record<string, HarnessDiscoveryInfo>>; readonly updatedAt?: string } | undefined
    if (op === 'resolve-homes' && detectBlock?.harnesses) {
      const homes: Record<string, string> = {}
      for (const [k, v] of Object.entries(detectBlock.harnesses)) {
        if (typeof v?.configDir === 'string') homes[k] = v.configDir
      }
      return { ok: true, result: { homes, updatedAt: detectBlock.updatedAt ?? null } as TResult }
    }
    if (op === 'get-harness' && detectBlock?.harnesses) {
      const id = String(params.id ?? '')
      return { ok: true, result: { harness: detectBlock.harnesses[id] ?? null } as TResult }
    }
  }
  return { ok: false, error: { code: 'UNSUPPORTED_OP', message: `Static provider "${descriptor.id}" has no entry for op "${op}"` } }
}

export function evaluateStateDiscovery(
  regText: string,
  op: string,
  params: { readonly scope?: string; readonly repoRoot?: string | null; readonly id?: string },
  options: { readonly home?: string; readonly workspaceText?: string; readonly detailText?: string } = {},
): { readonly ok: true; readonly result: unknown } | { readonly ok: false; readonly error: SpiError } {
  let parsed: { readonly detectedIds?: unknown; readonly harnesses?: unknown; readonly updatedAt?: unknown } | null = null
  try {
    parsed = JSON.parse(regText) as { readonly detectedIds?: unknown; readonly harnesses?: unknown; readonly updatedAt?: unknown } | null
  } catch {
    return { ok: false, error: { code: 'INTERNAL', message: 'Invalid JSON in state registry file' } }
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: { code: 'INTERNAL', message: 'Invalid state registry object' } }
  }
  const harnesses = deepExpandTildeValue(
    (parsed.harnesses && typeof parsed.harnesses === 'object' ? parsed.harnesses : {}) as Record<string, HarnessDiscoveryInfo>,
    options.home,
  )
  const updatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null

  if (op === 'detect') {
    const detected = new Set<string>(Array.isArray(parsed.detectedIds) ? parsed.detectedIds.filter((x): x is string => typeof x === 'string') : [])
    if (params.scope === 'project' && options.workspaceText) {
      try {
        const ws = JSON.parse(options.workspaceText) as { readonly detectedIds?: unknown; readonly harnesses?: unknown } | null
        if (ws && Array.isArray(ws.detectedIds)) {
          for (const id of ws.detectedIds) if (typeof id === 'string') detected.add(id)
          if (ws.harnesses && typeof ws.harnesses === 'object') {
            for (const [k, v] of Object.entries(ws.harnesses as Record<string, HarnessDiscoveryInfo>)) {
              harnesses[k] = { ...(harnesses[k] ?? {}), ...deepExpandTildeValue(v, options.home) }
            }
          }
        }
      } catch {
        // Ignore malformed workspace projection.
      }
    }
    return { ok: true, result: { detectedIds: [...detected], harnesses, updatedAt } }
  }
  if (op === 'resolve-homes') {
    const homes: Record<string, string> = {}
    for (const [id, info] of Object.entries(harnesses)) {
      if (typeof info?.configDir === 'string') homes[id] = info.configDir
    }
    return { ok: true, result: { homes, updatedAt } }
  }
  if (op === 'get-harness') {
    const targetId = typeof params.id === 'string' ? params.id : ''
    let detail: HarnessDiscoveryInfo | null = null
    if (options.detailText) {
      try {
        detail = deepExpandTildeValue(JSON.parse(options.detailText) as HarnessDiscoveryInfo, options.home)
      } catch {
        detail = null
      }
    }
    return { ok: true, result: { harness: detail ?? harnesses[targetId] ?? null } }
  }
  return { ok: false, error: { code: 'UNSUPPORTED_OP', message: `State transport cannot satisfy op "${op}"` } }
}
