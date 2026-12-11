// Strict TypeScript contract declarations for plugin-forge's zero-dependency Harness SPI v0.2 port.

export type SpiVersion = '0.2';
export type SpiTransport = 'static' | 'state' | 'exec' | 'ipc' | 'hybrid' | 'injected' | 'builtin';
export type SpiErrorCode =
  | 'INVALID_PARAMS'
  | 'INVALID_REQUEST'
  | 'PERMISSION_DENIED'
  | 'UNSUPPORTED_OP'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'SCHEMA_MISMATCH'
  | 'INTERNAL';

export interface SpiErrorDetail {
  readonly code: SpiErrorCode | string;
  readonly message: string;
  readonly retryable?: boolean;
}

export interface SpiWireContext {
  readonly caller: string;
  readonly workspace: string | null;
  readonly spiHome: string;
}

export interface SpiWireRequest<TParams extends object> {
  readonly spi: SpiVersion;
  readonly id: string;
  readonly contract: string;
  readonly contractVersion: string;
  readonly op: string;
  readonly params: TParams;
  readonly context: SpiWireContext;
}

export interface SpiWireSuccess<TResult> {
  readonly spi?: string;
  readonly id?: string;
  readonly provider?: string;
  readonly ok: true;
  readonly result: TResult;
}

export interface SpiWireFailure {
  readonly spi?: string;
  readonly id?: string;
  readonly provider?: string;
  readonly ok: false;
  readonly error: SpiErrorDetail;
}

export type SpiWireResponse<TResult> = SpiWireSuccess<TResult> | SpiWireFailure;

export interface SpiPortInvokeSuccess<TResult> {
  readonly ok: true;
  readonly contract: string;
  readonly provider: string;
  readonly tier: string;
  readonly transport: SpiTransport;
  readonly result: TResult;
}

export interface SpiPortInvokeFailure {
  readonly ok: false;
  readonly contract: string;
  readonly provider: string | null;
  readonly tier: string;
  readonly transport: SpiTransport | null;
  readonly error: SpiErrorDetail;
}

export type SpiPortInvokeResult<TResult> = SpiPortInvokeSuccess<TResult> | SpiPortInvokeFailure;

export interface SpiExecTransportConfig {
  readonly command: string;
  readonly args?: readonly string[];
  readonly timeoutMs?: number;
  readonly env?: Readonly<Record<string, string>>;
}

export interface SpiStateTransportConfig {
  readonly registryFile?: string;
}

export interface SpiProviderDescriptor {
  readonly spiVersion: string;
  readonly contract: string;
  readonly contractVersion?: string;
  readonly id: string;
  readonly name?: string;
  readonly version?: string;
  readonly enabled?: boolean;
  readonly priority?: number;
  readonly stage?: string;
  readonly features?: readonly string[];
  readonly transport: SpiTransport;
  readonly exec?: SpiExecTransportConfig;
  readonly state?: SpiStateTransportConfig;
  readonly static?: Readonly<Record<string, unknown>>;
  readonly transports?: Readonly<{
    readonly exec?: SpiExecTransportConfig;
    readonly state?: SpiStateTransportConfig;
    readonly static?: Readonly<Record<string, unknown>>;
  }>;
  readonly health?: Readonly<{
    readonly mode: string;
    readonly path?: string;
  }>;
  readonly metadata?: Readonly<Record<string, string>>;
}

export interface SpiInjectedProvider<TParams extends object = object, TResult = unknown> {
  readonly id?: string;
  readonly contractVersion?: string;
  readonly features?: readonly string[];
  readonly invoke?: (op: string, params: TParams) => TResult | SpiWireResponse<TResult>;
}

export interface SpiCandidateRecord {
  readonly id: string;
  readonly status: 'selected' | 'skipped' | 'directive';
  readonly reason?: string;
  readonly detail?: string;
  readonly contractVersion?: string;
  readonly transport?: string;
  readonly priority?: number;
  readonly tier?: string;
}

export interface SpiResolutionSummary {
  readonly ok: true;
  readonly contract: string;
  readonly contractRange: string;
  readonly spiHome: string;
  readonly winningTier: string;
  readonly directive: string | null;
  readonly winner: {
    readonly id: string;
    readonly contractVersion: string;
    readonly transport: SpiTransport;
    readonly features: readonly string[];
  } | null;
  readonly candidates: readonly SpiCandidateRecord[];
}

export interface SpiPortOptions<TParams extends object = object, TResult = unknown> {
  readonly env?: NodeJS.ProcessEnv;
  readonly workspaceRoot?: string | null;
  readonly contractRange?: string;
  readonly requiredFeatures?: readonly string[];
  readonly provider?: SpiInjectedProvider<TParams, TResult> | string | null;
}

export interface RulebookRuleSummary {
  readonly id: string;
  readonly scope: string;
  readonly title: string;
  readonly severity: 'error' | 'warn' | 'info';
  readonly source?: string | null;
  readonly tags?: readonly string[];
}

export interface RulebookStatusParams {
  readonly repoRoot?: string | null;
}

export interface RulebookStatusResult {
  readonly initialized: boolean;
  readonly configPath?: string | null;
  readonly hubSource?: string | null;
  readonly inSync: boolean;
  readonly ruleCount: number;
  readonly updatedAt?: string | null;
}

export interface RulebookEffectiveRulesParams {
  readonly repoRoot?: string | null;
  readonly harness?: string | null;
  readonly scope?: 'global' | 'project' | 'merged';
}

export interface RulebookEffectiveRulesResult {
  readonly scope: string;
  readonly harness?: string | null;
  readonly rules: readonly RulebookRuleSummary[];
  readonly renderedMarkdown?: string | null;
  readonly hash?: string | null;
}

export interface RulebookSyncParams {
  readonly repoRoot?: string | null;
  readonly checkOnly?: boolean;
  readonly fetch?: boolean;
}

export interface RulebookSyncResult {
  readonly synced: boolean;
  readonly updatedFiles: readonly string[];
  readonly warnings?: readonly string[];
}

export interface RulebookSubscribeParams {
  readonly source: string;
  readonly repoRoot?: string | null;
  readonly rules?: readonly string[];
}

export interface RulebookSubscribeResult {
  readonly subscribed: boolean;
  readonly source: string;
  readonly addedRules?: readonly string[];
}

export type SecretBackendHealth = 'healthy' | 'locked' | 'unreachable' | 'unconfigured';

export interface SecretHealthParams {
  readonly namespace?: string | null;
}

export interface SecretHealthResult {
  readonly ok: boolean;
  readonly status: SecretBackendHealth;
  readonly backend: string;
  readonly detail?: string | null;
}

export interface SecretResolveEnvParams {
  readonly names: readonly string[];
  readonly namespace?: string | null;
  readonly environment?: string | null;
  readonly repoRoot?: string | null;
}

export interface SecretResolveEnvResult {
  readonly env: Readonly<Record<string, string>>;
  readonly resolvedNames: readonly string[];
  readonly missingNames?: readonly string[];
  readonly backend: string;
}

export interface SecretListNamesParams {
  readonly namespace?: string | null;
  readonly environment?: string | null;
  readonly prefix?: string | null;
}

export interface SecretListNamesResult {
  readonly names: readonly string[];
  readonly namespace?: string | null;
  readonly backend: string;
}

export interface SecretProvisionParams {
  readonly names: readonly string[];
  readonly target: string;
  readonly namespace?: string | null;
  readonly environment?: string | null;
  readonly dryRun?: boolean;
}

export interface SecretProvisionResult {
  readonly provisioned: boolean;
  readonly names: readonly string[];
  readonly target: string;
  readonly message?: string | null;
}

export interface ProviderRegistrationResult {
  readonly ok: boolean;
  readonly skipped?: boolean;
  readonly reason?: string;
  readonly file?: string;
  readonly descriptor?: SpiProviderDescriptor;
}

export interface ProviderStatusResult {
  readonly ok: true;
  readonly contract: string;
  readonly providerId: string;
  readonly spiHome: string;
  readonly descriptorPath: string;
  readonly registered: boolean;
  readonly descriptor: SpiProviderDescriptor | null;
}

export declare const SPI_VERSION: SpiVersion;
export declare const RULEBOOK_ENGINE_CONTRACT: 'rulebook-engine@0.1';
export declare const SECRET_PROVIDER_CONTRACT: 'secret-provider@0.1';
export declare const PLUGIN_LIFECYCLE_CONTRACT: 'plugin-lifecycle@0.1';

export declare function resolveSpiHome(env?: NodeJS.ProcessEnv): string;
export declare function isIsolatedTestEnvironment(env?: NodeJS.ProcessEnv): boolean;
export declare function registerPluginLifecycleProvider(opts?: {
  readonly env?: NodeJS.ProcessEnv;
  readonly enabled?: boolean;
}): ProviderRegistrationResult;
export declare function unregisterPluginLifecycleProvider(opts?: {
  readonly env?: NodeJS.ProcessEnv;
}): { readonly ok: boolean; readonly removed: boolean; readonly file: string };
export declare function getPluginLifecycleProviderStatus(opts?: {
  readonly env?: NodeJS.ProcessEnv;
}): ProviderStatusResult;

export declare class SpiSingletonPort<TParams extends object = object, TResult = unknown> {
  constructor(config: {
    readonly contractId: string;
    readonly contractVersion: string;
    readonly contractRange: string;
    readonly bindEnvVar: string;
    readonly requiredFeatures?: readonly string[];
    readonly env?: NodeJS.ProcessEnv;
    readonly workspaceRoot?: string | null;
    readonly provider?: SpiInjectedProvider<TParams, TResult> | string | null;
  });
  hasProvider(): boolean;
  resolvedProviderId(): string | null;
  explain(): SpiResolutionSummary;
  invoke(op: string, params?: TParams): SpiPortInvokeResult<TResult>;
}

export declare class RulebookEnginePort {
  constructor(opts?: SpiPortOptions);
  hasProvider(): boolean;
  resolvedProviderId(): string | null;
  explainResolution(): SpiResolutionSummary;
  status(params?: RulebookStatusParams): SpiPortInvokeResult<RulebookStatusResult>;
  effectiveRules(params?: RulebookEffectiveRulesParams): SpiPortInvokeResult<RulebookEffectiveRulesResult>;
  sync(params?: RulebookSyncParams): SpiPortInvokeResult<RulebookSyncResult>;
  subscribe(params: RulebookSubscribeParams): SpiPortInvokeResult<RulebookSubscribeResult>;
}

export declare class SecretProviderPort {
  constructor(opts?: SpiPortOptions);
  hasProvider(): boolean;
  resolvedProviderId(): string | null;
  explainResolution(): SpiResolutionSummary;
  health(params?: SecretHealthParams): SpiPortInvokeResult<SecretHealthResult>;
  resolveEnv(params: SecretResolveEnvParams): SpiPortInvokeResult<SecretResolveEnvResult>;
  listNames(params?: SecretListNamesParams): SpiPortInvokeResult<SecretListNamesResult>;
  provision(params: SecretProvisionParams): SpiPortInvokeResult<SecretProvisionResult>;
}
