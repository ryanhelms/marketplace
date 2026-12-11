// Browser-native Harness SPI v0.2 contract schemas and generic port types for Crew.
// 100% browser-native strict TypeScript — zero Node imports, zero `any`.

export const CREW_SPI_VERSION = '0.2' as const;

export type SpiContractChannel =
  | 'rulebook-engine@0.1'
  | 'harness-discovery@1'
  | 'agent-invocation@0.1'
  | 'dlp-sanitizer@0.1'
  | 'context-provider@1';

export type SpiErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_PARAMS'
  | 'UNSUPPORTED_OP'
  | 'PERMISSION_DENIED'
  | 'UNAVAILABLE'
  | 'TIMEOUT'
  | 'SCHEMA_MISMATCH'
  | 'INTERNAL';

export interface SpiError {
  readonly code: SpiErrorCode;
  readonly message: string;
  readonly retryable?: boolean | undefined;
}

export type SpiTransportKind = 'static' | 'state' | 'exec' | 'ipc' | 'hybrid' | 'injected' | 'builtin';

export type SpiResolutionTier =
  | 'injected'
  | 'env'
  | 'workspace'
  | 'user-binding'
  | 'auto-priority'
  | 'fallback';

export type SpiSingletonOutcome<TResult> =
  | {
      readonly ok: true;
      readonly provider: string;
      readonly contractVersion: string;
      readonly tier: SpiResolutionTier;
      readonly transport: SpiTransportKind;
      readonly features: readonly string[];
      readonly result: TResult;
    }
  | {
      readonly ok: false;
      readonly disabled?: boolean | undefined;
      readonly provider: string | null;
      readonly tier: SpiResolutionTier;
      readonly error: SpiError;
    };

export interface SpiPipelineStageOutcome<TResult> {
  readonly provider: string;
  readonly ok: boolean;
  readonly transport: SpiTransportKind;
  readonly result?: TResult | undefined;
  readonly error?: SpiError | undefined;
  readonly durationMs?: number | undefined;
}

export interface SpiPipelineOutcome<TResult> {
  readonly ok: boolean;
  readonly contract: SpiContractChannel;
  readonly tier: SpiResolutionTier;
  readonly disabled?: boolean | undefined;
  readonly shortCircuited: boolean;
  readonly failClosed: boolean;
  readonly stages: readonly SpiPipelineStageOutcome<TResult>[];
  readonly verdict: TResult;
}

export interface SpiInvocationContext {
  readonly op: string;
  readonly contract: SpiContractChannel;
  readonly workspaceRoot?: string | null | undefined;
  readonly env?: Readonly<Record<string, string | undefined>> | undefined;
}

export interface SpiInjectedProvider<TParams, TResult> {
  readonly id: string;
  readonly contractVersion?: string | undefined;
  readonly priority?: number | undefined;
  readonly stage?: string | undefined;
  readonly features?: readonly string[] | undefined;
  invoke(op: string, params: TParams, context: SpiInvocationContext): Promise<TResult> | TResult;
}

// --- rulebook-engine@0.1 ---

export type RulebookRuleSeverity = 'error' | 'warn' | 'info';

export interface RulebookRuleSummary {
  readonly id: string;
  readonly scope: string;
  readonly title: string;
  readonly severity: RulebookRuleSeverity;
  readonly source?: string | null | undefined;
  readonly tags?: readonly string[] | undefined;
}

export interface RulebookStatusParams {
  readonly repoRoot?: string | null | undefined;
}

export interface RulebookStatusResult {
  readonly initialized: boolean;
  readonly configPath?: string | null | undefined;
  readonly hubSource?: string | null | undefined;
  readonly inSync: boolean;
  readonly ruleCount: number;
  readonly updatedAt?: string | null | undefined;
}

export interface RulebookEffectiveRulesParams {
  readonly repoRoot?: string | null | undefined;
  readonly harness?: string | null | undefined;
  readonly scope?: 'global' | 'project' | 'merged' | undefined;
}

export interface RulebookEffectiveRulesResult {
  readonly scope: string;
  readonly harness?: string | null | undefined;
  readonly rules: readonly RulebookRuleSummary[];
  readonly renderedMarkdown?: string | null | undefined;
  readonly hash?: string | null | undefined;
}

// --- harness-discovery@1 ---

export interface HarnessDiscoveryMetadata {
  readonly [key: string]: string | number | boolean | null | readonly string[] | Readonly<Record<string, unknown>> | undefined;
}

export interface HarnessDiscoveryHarnessInfo {
  readonly id?: string | undefined;
  readonly configDir?: string | null | undefined;
  readonly adapter?: string | null | undefined;
  readonly metadata?: HarnessDiscoveryMetadata | null | undefined;
  readonly binaryVersion?: string | null | undefined;
  readonly version?: string | null | undefined;
  readonly detected?: boolean | undefined;
}

export interface HarnessDiscoveryDetectParams {
  readonly scope?: 'global' | 'project' | undefined;
  readonly repoRoot?: string | null | undefined;
}

export interface HarnessDiscoveryDetectResult {
  readonly detectedIds: readonly string[];
  readonly harnesses: Readonly<Record<string, HarnessDiscoveryHarnessInfo>>;
  readonly updatedAt?: string | null | undefined;
}

export interface HarnessDiscoveryResolveHomesResult {
  readonly homes: Readonly<Record<string, string>>;
  readonly updatedAt?: string | null | undefined;
}

export interface HarnessDiscoveryGetHarnessParams {
  readonly id: string;
}

export interface HarnessDiscoveryGetHarnessResult {
  readonly harness: HarnessDiscoveryHarnessInfo | null;
}

// --- agent-invocation@0.1 ---

export type AgentTargetStatus = 'ready' | 'unavailable' | 'degraded' | 'unknown';

export interface AgentTargetInfo {
  readonly id: string;
  readonly harness: string;
  readonly name?: string | null | undefined;
  readonly model?: string | null | undefined;
  readonly status: AgentTargetStatus;
  readonly capabilities?: readonly string[] | undefined;
}

export interface AgentListTargetsParams {
  readonly harness?: string | null | undefined;
  readonly includeUnavailable?: boolean | undefined;
}

export interface AgentListTargetsResult {
  readonly targets: readonly AgentTargetInfo[];
  readonly defaultTarget?: string | null | undefined;
}

export interface AgentInvokeTurnParams {
  readonly target?: string | null | undefined;
  readonly prompt: string;
  readonly cwd?: string | null | undefined;
  readonly sessionId?: string | null | undefined;
  readonly model?: string | null | undefined;
  readonly timeoutMs?: number | undefined;
  readonly readOnly?: boolean | undefined;
}

export interface AgentInvokeTurnResult {
  readonly ok: boolean;
  readonly target: string;
  readonly sessionId?: string | null | undefined;
  readonly output: string;
  readonly exitCode?: number | null | undefined;
  readonly durationMs?: number | null | undefined;
  readonly model?: string | null | undefined;
  readonly truncated?: boolean | undefined;
}

// --- dlp-sanitizer@0.1 ---

export type DlpDecision = 'allow' | 'ask' | 'deny';
export type DlpSeverity = 'low' | 'medium' | 'high' | 'critical';
export type DlpDirection = 'egress' | 'ingress' | 'internal';

export interface DlpFinding {
  readonly ruleId: string;
  readonly category: string;
  readonly severity: DlpSeverity;
  readonly path?: string | null | undefined;
  readonly matchPreview?: string | null | undefined;
  readonly message?: string | null | undefined;
}

export interface DlpScanPayloadParams {
  readonly text?: string | null | undefined;
  readonly payload?: Readonly<Record<string, unknown>> | null | undefined;
  readonly direction?: DlpDirection | undefined;
  readonly channel?: string | null | undefined;
  readonly failOnSeverity?: DlpSeverity | undefined;
}

export interface DlpScanPayloadResult {
  readonly decision: DlpDecision;
  readonly clean: boolean;
  readonly findings: readonly DlpFinding[];
  readonly findingCount: number;
  readonly reason?: string | null | undefined;
  readonly provider?: string | null | undefined;
  readonly failClosed?: boolean | undefined;
}

export interface DlpRedactPayloadParams {
  readonly text?: string | null | undefined;
  readonly payload?: Readonly<Record<string, unknown>> | null | undefined;
  readonly replacement?: string | undefined;
  readonly direction?: DlpDirection | undefined;
  readonly channel?: string | null | undefined;
}

export interface DlpRedactPayloadResult {
  readonly clean: boolean;
  readonly changed: boolean;
  readonly redactedText?: string | null | undefined;
  readonly redactedPayload?: Readonly<Record<string, unknown>> | null | undefined;
  readonly findings: readonly DlpFinding[];
  readonly findingCount: number;
  readonly provider?: string | null | undefined;
  readonly failClosed?: boolean | undefined;
  readonly error?: string | undefined;
}

/** Browser-native Strategy Port decoupling core pipelines from Node/SPI dlp-sanitizer@0.1 transport. */
export interface DlpSanitizerPort {
  scanPayload(params: DlpScanPayloadParams): Promise<SpiPipelineOutcome<DlpScanPayloadResult>>;
  redactPayload(params: DlpRedactPayloadParams): Promise<SpiPipelineOutcome<DlpRedactPayloadResult>>;
}

// --- context-provider@1 ---

export interface ContextProviderCollectParams {
  readonly repoRoot?: string | null | undefined;
  readonly harness?: string | null | undefined;
  readonly maxTokens?: number | undefined;
}

export interface ContextProviderItem {
  readonly id: string;
  readonly priority: number;
  readonly tokens: number;
  readonly markdown: string;
}

export interface ContextProviderCollectResult {
  readonly items: readonly ContextProviderItem[];
}
