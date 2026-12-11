// GoF Facade: CrewFacade unifies all browser-native core collaborators
// (ContextRoleRouter, PolicyAggregator, HandoffAdmissionPipeline, DelegationDeadLetterChannel,
// DesignerContract Translator, HookFormatters, HandoffCaretaker, and CrewEventBus/WireTap)
// for the Node 24 CLI/MCP/hooks runtime AND the browser React+Vite Workbench (site/).

import {
  buildDesignerBrief,
  parseDesignerOutput,
  resolveDesignConflictStrategy,
  type DesignerValidationResult,
} from './designer-contract.mts';
import { AuditWireTap, CrewEventBus } from './event-bus.mts';
import {
  formatAntigravityPreInvocationHook,
  formatClaudeUserPromptHook,
  type AntigravityPreInvocationHookOutput,
  type ClaudeUserPromptHookOutput,
} from './hook-formatter.mts';
import { HandoffCaretaker } from './memento.mts';
import {
  ContextSignalPipeline,
  DelegationDeadLetterChannel,
  HandoffAdmissionPipeline,
  type HandoffAuditInput,
} from './pipeline.mts';
import type { DlpSanitizerPort } from './spi-contracts.mts';
import {
  ContextRoleRouter,
  ROLE_REGISTRY,
  advanceRoutingSlip,
  listRoleDefinitions,
  type RoleDefinition,
  type RouteTaskOptions,
  type RoutingScorePayload,
} from './router.mts';
import { PolicyAggregator } from './rules-compiler.mts';
import type {
  CompiledRolePolicy,
  DesignConflictResolution,
  DesignMode,
  DesignerBriefEnvelope,
  DesignerDelegationOptions,
  HandoffAuditResult,
  HandoffMemento,
  RoleBriefing,
  RoleId,
  RoleRoutingSlip,
  RoutingSlipStatus,
  RuleDocument,
  TaskEnvelope,
  WorkspaceSnapshot,
} from './types.mts';

export class CrewFacade {
  readonly bus: CrewEventBus;
  readonly wireTap: AuditWireTap;
  readonly dlq: DelegationDeadLetterChannel;
  readonly handoffs: HandoffCaretaker;
  readonly #router: ContextRoleRouter;
  readonly #compiler: PolicyAggregator;
  readonly #admission: HandoffAdmissionPipeline;

  constructor() {
    this.bus = new CrewEventBus();
    this.wireTap = new AuditWireTap(this.bus, 120);
    this.dlq = new DelegationDeadLetterChannel(this.bus);
    this.handoffs = new HandoffCaretaker({ maxEntries: 30, bus: this.bus });
    this.#router = new ContextRoleRouter({
      signalPipeline: new ContextSignalPipeline(),
      bus: this.bus,
    });
    this.#compiler = new PolicyAggregator(this.bus);
    this.#admission = new HandoffAdmissionPipeline({ bus: this.bus, dlq: this.dlq });
  }

  listRoles(): readonly RoleDefinition[] {
    return listRoleDefinitions();
  }

  routeTask(prompt: string, workspace: WorkspaceSnapshot, options: RouteTaskOptions = {}): TaskEnvelope<RoutingScorePayload> {
    return this.#router.route(prompt, workspace, options);
  }

  advanceSlip(slip: RoleRoutingSlip, role: RoleId, status: RoutingSlipStatus): RoleRoutingSlip {
    return advanceRoutingSlip(slip, role, status);
  }

  compileRolePolicy(
    role: RoleId,
    workspace: WorkspaceSnapshot,
    options: {
      readonly extraRules?: readonly RuleDocument[] | undefined;
      readonly touchedPaths?: readonly string[] | undefined;
      readonly correlationId?: string | undefined;
    } = {},
  ): CompiledRolePolicy {
    return this.#compiler.compile(role, workspace, options);
  }

  createRoleBrief(input: {
    readonly role: RoleId;
    readonly prompt: string;
    readonly workspace: WorkspaceSnapshot;
    readonly extraRules?: readonly RuleDocument[] | undefined;
    readonly correlationId?: string | undefined;
  }): RoleBriefing {
    const def = ROLE_REGISTRY[input.role];
    const correlationId = input.correlationId ?? `brief-${input.role}-${Date.now()}`;
    const policy = this.#compiler.compile(input.role, input.workspace, {
      extraRules: input.extraRules,
      correlationId,
    });
    const priorMementos = this.handoffs.list(correlationId);
    const inheritedArtifacts = priorMementos.map((m) => `[${m.fromRole}] ${m.summary}`);

    const designResolution =
      input.role === 'designer'
        ? resolveDesignConflictStrategy(input.prompt, input.workspace)
        : undefined;

    const briefing: RoleBriefing = {
      role: input.role,
      title: def.title,
      backend: def.backend,
      objective: input.prompt,
      policy,
      inheritedArtifacts,
      requiredDeliverables: def.requiredOutputs,
      verificationCommands: def.verificationCommands,
      ...(designResolution ? { designMode: designResolution.mode } : {}),
    };

    this.bus.emit('brief.created', correlationId, `Prepared ${input.role} briefing (${policy.rules.length} rules)`, {
      role: input.role,
      backend: def.backend,
    });

    return briefing;
  }

  resolveDesignConflict(
    prompt: string,
    workspace: WorkspaceSnapshot,
    mode?: DesignMode,
  ): DesignConflictResolution {
    return resolveDesignConflictStrategy(prompt, workspace, mode);
  }

  prepareDesignerDelegation(input: {
    readonly prompt: string;
    readonly workspace: WorkspaceSnapshot;
    readonly extraRules?: readonly RuleDocument[] | undefined;
    readonly options?: DesignerDelegationOptions | undefined;
    readonly correlationId?: string | undefined;
  }): DesignerBriefEnvelope {
    const correlationId = input.correlationId ?? `design-${Date.now()}`;
    const policy = this.#compiler.compile('designer', input.workspace, {
      extraRules: input.extraRules,
      touchedPaths: input.options?.targetPaths ?? input.workspace.touchedPaths,
      correlationId,
    });
    const brief = buildDesignerBrief({
      correlationId,
      prompt: input.prompt,
      workspace: input.workspace,
      policy,
      options: input.options,
    });

    this.bus.emit(
      'designer.prepared',
      correlationId,
      `Prepared Claude Opus designer brief (mode=${brief.mode}, permission=${brief.permissionMode}, budget=$${brief.maxBudgetUsd.toFixed(2)})`,
      { mode: brief.mode, permissionMode: brief.permissionMode, effort: brief.effort },
    );

    return brief;
  }

  validateDesignerResponse(
    raw: unknown,
    correlationId = 'design-validate',
  ): DesignerValidationResult {
    const parsed = parseDesignerOutput(raw);
    if (!parsed.ok) {
      this.dlq.record('designer:opus', parsed.error, typeof raw === 'string' ? raw : JSON.stringify(raw), correlationId);
      return parsed;
    }
    this.bus.emit('designer.validated', correlationId, `Validated designer output (mode=${parsed.output.mode})`, {
      warningCount: parsed.warnings.length,
    });
    return parsed;
  }

  auditHandoff(input: HandoffAuditInput): HandoffAuditResult {
    return this.#admission.audit(input);
  }

  auditHandoffWithDlp(input: HandoffAuditInput, dlpPort?: DlpSanitizerPort): Promise<HandoffAuditResult> {
    return this.#admission.auditWithDlp(input, dlpPort);
  }

  captureHandoff(input: {
    readonly correlationId: string;
    readonly fromRole: RoleId;
    readonly toRole?: RoleId | null | undefined;
    readonly summary: string;
    readonly artifacts: Readonly<Record<string, unknown>>;
  }): HandoffMemento {
    return this.handoffs.capture(input);
  }

  formatClaudeHook(prompt: string, workspace: WorkspaceSnapshot): ClaudeUserPromptHookOutput {
    const envelope = this.routeTask(prompt, workspace, { sourceHarness: 'claude' });
    return formatClaudeUserPromptHook(envelope);
  }

  formatAntigravityHook(
    prompt: string,
    workspace: WorkspaceSnapshot,
    options: { readonly invocationNum?: number | undefined; readonly alreadyInjected?: boolean | undefined } = {},
  ): AntigravityPreInvocationHookOutput {
    if ((options.invocationNum ?? 0) !== 0 || options.alreadyInjected) {
      return {};
    }
    const envelope = this.routeTask(prompt, workspace, { sourceHarness: 'antigravity' });
    return formatAntigravityPreInvocationHook(envelope, options);
  }
}
