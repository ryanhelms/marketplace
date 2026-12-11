// Guarded Claude Opus subprocess bridge for the `designer` role.
// Decoupled via Harness SPI:
// - `harness-discovery@1` for Claude home/binary detection (with clean CLI fallback when zero providers exist)
// - `agent-invocation@0.1` for Claude Opus turn execution (with clean CLI fallback when zero providers exist)
// - `dlp-sanitizer@0.1` pipeline for egress/ingress secret scrubbing (fail-closed on external stage error)
// - Recursion guard via `CREW_OPUS_DELEGATE=1` + strict `--json-schema` validation.

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CrewFacade } from '../core/facade.mts';
import {
  DlpSanitizerPipeline,
  redactTextWithBuiltinRegex,
  scanTextForDlpFindings,
  scrubSecrets,
} from '../core/pipeline.mts';
import type {
  AgentInvokeTurnParams,
  AgentInvokeTurnResult,
  AgentListTargetsParams,
  AgentListTargetsResult,
  HarnessDiscoveryDetectParams,
  HarnessDiscoveryDetectResult,
  HarnessDiscoveryGetHarnessParams,
  HarnessDiscoveryGetHarnessResult,
  HarnessDiscoveryHarnessInfo,
} from '../core/spi-contracts.mts';
import type {
  DesignerBriefEnvelope,
  DesignerDelegationOptions,
  DesignerOutputEnvelope,
  RuleDocument,
  WorkspaceSnapshot,
} from '../core/types.mts';
import {
  createRuntimeDlpSanitizerPort,
  createSpiClientContainer,
  expandSpiTilde,
  type DlpFallbackEngine,
  type SpiClientContainer,
} from './spi-port.mts';

export const OPUS_DELEGATE_ENV_FLAG = 'CREW_OPUS_DELEGATE';
export const DEFAULT_OPUS_TIMEOUT_MS = 180_000;

export interface OpusSpawnRequest {
  readonly command: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly stdin: string;
  readonly env: NodeJS.ProcessEnv;
  readonly timeoutMs: number;
}

export interface OpusSpawnResult {
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

export type OpusSpawner = (request: OpusSpawnRequest) => Promise<OpusSpawnResult>;

const BUILTIN_DLP_FALLBACK: DlpFallbackEngine = {
  scanText: (text: string, channel?: string | null) => scanTextForDlpFindings(text, channel),
  redactText: (text: string, replacement: string) => redactTextWithBuiltinRegex(text, replacement),
};

export function buildClaudeOpusArgs(brief: DesignerBriefEnvelope, workspaceDir: string): readonly string[] {
  return [
    '-p',
    '--model',
    'opus',
    '--effort',
    brief.effort,
    '--output-format',
    'json',
    '--json-schema',
    JSON.stringify(brief.outputJsonSchema),
    '--permission-mode',
    brief.permissionMode,
    '--no-session-persistence',
    '--max-budget-usd',
    String(brief.maxBudgetUsd),
    '--add-dir',
    path.resolve(workspaceDir),
    '--append-system-prompt',
    brief.systemPromptAppend,
  ];
}

export const defaultOpusSpawner: OpusSpawner = (request) =>
  new Promise<OpusSpawnResult>((resolve) => {
    const child = spawn(request.command, [...request.args], {
      cwd: request.cwd,
      env: request.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, request.timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ exitCode: 1, stdout, stderr: `${stderr}\n${err.message}`.trim(), timedOut });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code, stdout, stderr, timedOut });
    });

    child.stdin.write(request.stdin);
    child.stdin.end();
  });

export interface DesignerEnvironmentStatus {
  readonly claudeCliAvailable: boolean;
  readonly claudeVersion: string | null;
  readonly mobbinConfiguredInClaude: boolean;
  readonly frontendDesignInstalledInClaude: boolean;
  readonly hallmarkSkillInstalled: boolean;
  readonly claudeConfigDir?: string | null | undefined;
  readonly discoveryProvider?: string | null | undefined;
  readonly invocationProvider?: string | null | undefined;
  readonly agentTargets?: readonly string[] | undefined;
}

export interface ProbeDesignerOptions {
  readonly env?: NodeJS.ProcessEnv | undefined;
  readonly spi?: SpiClientContainer | undefined;
}

function isProbeOptions(value: ProbeDesignerOptions | NodeJS.ProcessEnv | undefined): value is ProbeDesignerOptions {
  if (!value) return false;
  return 'env' in value || 'spi' in value;
}

function inspectClaudePluginsAndSkills(
  claudeConfigDir: string,
  home: string,
): {
  readonly mobbinConfiguredInClaude: boolean;
  readonly frontendDesignInstalledInClaude: boolean;
  readonly hallmarkSkillInstalled: boolean;
} {
  const claudeJsonPath = path.join(home, '.claude.json');
  let mobbinConfiguredInClaude = false;
  if (fs.existsSync(claudeJsonPath)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(claudeJsonPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const mcpServers = (parsed as Record<string, unknown>)['mcpServers'];
        mobbinConfiguredInClaude = Boolean(
          mcpServers && typeof mcpServers === 'object' && 'mobbin' in (mcpServers as Record<string, unknown>),
        );
      }
    } catch {
      mobbinConfiguredInClaude = false;
    }
  }

  const installedPluginsPath = path.join(claudeConfigDir, 'plugins', 'installed_plugins.json');
  let frontendDesignInstalledInClaude = false;
  if (fs.existsSync(installedPluginsPath)) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(installedPluginsPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const plugins = (parsed as Record<string, unknown>)['plugins'];
        if (plugins && typeof plugins === 'object') {
          frontendDesignInstalledInClaude = Object.keys(plugins as Record<string, unknown>).some((k) =>
            k.startsWith('frontend-design@'),
          );
        }
      }
    } catch {
      frontendDesignInstalledInClaude = false;
    }
  }

  const hallmarkSkillInstalled =
    fs.existsSync(path.join(home, '.agents', 'skills', 'hallmark', 'SKILL.md')) ||
    fs.existsSync(path.join(claudeConfigDir, 'skills', 'hallmark', 'SKILL.md'));

  return {
    mobbinConfiguredInClaude,
    frontendDesignInstalledInClaude,
    hallmarkSkillInstalled,
  };
}

async function discoverClaudeViaSpi(
  spi: SpiClientContainer,
  env: NodeJS.ProcessEnv,
): Promise<{
  readonly provider: string | null;
  readonly info: HarnessDiscoveryHarnessInfo | null;
}> {
  const getRes = await spi.invokeSingleton<HarnessDiscoveryGetHarnessParams, HarnessDiscoveryGetHarnessResult>(
    'harness-discovery@1',
    'get-harness',
    { id: 'claude' },
    { requiredFeatures: ['get-harness'], contractRange: '^1.0.0' },
  );
  if (getRes.ok && getRes.result.harness) {
    return { provider: getRes.provider, info: getRes.result.harness };
  }

  const detectRes = await spi.invokeSingleton<HarnessDiscoveryDetectParams, HarnessDiscoveryDetectResult>(
    'harness-discovery@1',
    'detect',
    { scope: 'global' },
    { requiredFeatures: ['detect'], contractRange: '^1.0.0' },
  );
  if (detectRes.ok) {
    const info = detectRes.result.harnesses['claude'] ?? null;
    return {
      provider: detectRes.provider,
      info:
        info ??
        (detectRes.result.detectedIds.includes('claude')
          ? { id: 'claude', detected: true }
          : null),
    };
  }

  // Fallback to resolve-homes if only that was available
  void env;
  return { provider: null, info: null };
}

export async function probeDesignerEnvironment(
  optionsOrEnv: ProbeDesignerOptions | NodeJS.ProcessEnv = process.env,
): Promise<DesignerEnvironmentStatus> {
  const opts: ProbeDesignerOptions = isProbeOptions(optionsOrEnv) ? optionsOrEnv : { env: optionsOrEnv };
  const env = opts.env ?? process.env;
  const spi = opts.spi ?? createSpiClientContainer({ env });
  const home = path.resolve(env['HOME'] || env['USERPROFILE'] || os.homedir());

  const discovered = await discoverClaudeViaSpi(spi, env);
  const targetsRes = await spi.invokeSingleton<AgentListTargetsParams, AgentListTargetsResult>(
    'agent-invocation@0.1',
    'list-targets',
    { harness: 'claude', includeUnavailable: false },
    { requiredFeatures: ['list-targets'], contractRange: '^0.1.0' },
  );

  const readyClaudeTargets = targetsRes.ok
    ? targetsRes.result.targets.filter((t) => t.harness === 'claude' && t.status === 'ready')
    : [];

  let claudeCliAvailable = false;
  let claudeVersion: string | null = null;
  let claudeConfigDir = env['CLAUDE_CONFIG_DIR'] || path.join(home, '.claude');

  if (discovered.provider !== null) {
    if (discovered.info?.configDir) {
      claudeConfigDir = expandSpiTilde(discovered.info.configDir, env);
    }
    claudeVersion = discovered.info?.binaryVersion ?? discovered.info?.version ?? null;
    claudeCliAvailable = Boolean(
      discovered.info?.detected ?? (discovered.info?.configDir || claudeVersion || readyClaudeTargets.length > 0),
    );
  } else {
    // Zero-provider CLI fallback when no harness-discovery@1 provider exists
    try {
      const out = execFileSync('claude', ['--version'], {
        encoding: 'utf8',
        timeout: 3000,
        stdio: ['ignore', 'pipe', 'ignore'],
        env,
      });
      claudeCliAvailable = true;
      claudeVersion = out.trim();
    } catch {
      claudeCliAvailable = readyClaudeTargets.length > 0;
    }
  }

  const inspected = inspectClaudePluginsAndSkills(claudeConfigDir, home);

  return {
    claudeCliAvailable,
    claudeVersion,
    mobbinConfiguredInClaude: inspected.mobbinConfiguredInClaude,
    frontendDesignInstalledInClaude: inspected.frontendDesignInstalledInClaude,
    hallmarkSkillInstalled: inspected.hallmarkSkillInstalled,
    claudeConfigDir,
    discoveryProvider: discovered.provider,
    invocationProvider: targetsRes.ok ? targetsRes.provider : null,
    agentTargets: readyClaudeTargets.map((t) => t.id),
  };
}

export type DesignerDelegationResult =
  | {
      readonly ok: true;
      readonly brief: DesignerBriefEnvelope;
      readonly output: DesignerOutputEnvelope;
      readonly warnings: readonly string[];
      readonly cliArgsPreview: readonly string[];
      readonly invocationProvider?: string | null | undefined;
      readonly invocationTarget?: string | null | undefined;
    }
  | {
      readonly ok: false;
      readonly code: 'RECURSION_BLOCKED' | 'TIMEOUT' | 'PROCESS_FAILED' | 'INVALID_SCHEMA' | 'DLP_BLOCKED';
      readonly error: string;
      readonly brief?: DesignerBriefEnvelope | undefined;
    };

export interface DelegateDesignerInput {
  readonly facade: CrewFacade;
  readonly prompt: string;
  readonly workspaceDir: string;
  readonly workspace: WorkspaceSnapshot;
  readonly extraRules?: readonly RuleDocument[] | undefined;
  readonly options?: DesignerDelegationOptions | undefined;
  readonly correlationId?: string | undefined;
  readonly env?: NodeJS.ProcessEnv | undefined;
  readonly spawner?: OpusSpawner | undefined;
  readonly spi?: SpiClientContainer | undefined;
}

export async function delegateDesignerToOpus(input: DelegateDesignerInput): Promise<DesignerDelegationResult> {
  const env = input.env ?? process.env;
  if (env[OPUS_DELEGATE_ENV_FLAG] === '1') {
    const error = 'Blocked recursive Crew designer delegation (CREW_OPUS_DELEGATE=1 already active).';
    input.facade.dlq.record('designer:opus', 'RECURSION_BLOCKED', error, input.correlationId ?? 'opus');
    return { ok: false, code: 'RECURSION_BLOCKED', error };
  }

  const absWorkspace = path.resolve(input.workspaceDir);
  const childEnv: NodeJS.ProcessEnv = {
    ...env,
    [OPUS_DELEGATE_ENV_FLAG]: '1',
  };
  const spi = input.spi ?? createSpiClientContainer({ env: childEnv, workspaceRoot: absWorkspace });
  const dlpPipeline = new DlpSanitizerPipeline(createRuntimeDlpSanitizerPort(spi, BUILTIN_DLP_FALLBACK));

  const brief = input.facade.prepareDesignerDelegation({
    prompt: input.prompt,
    workspace: input.workspace,
    extraRules: input.extraRules,
    options: input.options,
    correlationId: input.correlationId,
  });

  // Route egress prompt through dlp-sanitizer@0.1 pipeline (fail-closed on external stage error)
  const egressRedact = await dlpPipeline.redact(brief.userPrompt, {
    direction: 'egress',
    channel: 'designer:opus',
  });
  if (!egressRedact.ok) {
    const error = egressRedact.reason ?? 'Egress DLP sanitization failed closed.';
    input.facade.dlq.record('designer:opus', 'DLP_BLOCKED', error, brief.correlationId);
    return { ok: false, code: 'DLP_BLOCKED', error, brief };
  }

  if (spi.hasProviders('dlp-sanitizer@0.1', ['scan-payload'])) {
    const egressScan = await dlpPipeline.scan(egressRedact.text, {
      direction: 'egress',
      channel: 'designer:opus',
    });
    if (egressScan.verdict.decision === 'deny') {
      const error = egressScan.verdict.reason ?? 'Egress DLP scan denied designer prompt.';
      input.facade.dlq.record('designer:opus', 'DLP_BLOCKED', error, brief.correlationId);
      return { ok: false, code: 'DLP_BLOCKED', error, brief };
    }
  }

  const sanitizedPrompt = egressRedact.text;
  const timeoutMs = input.options?.timeoutMs ?? DEFAULT_OPUS_TIMEOUT_MS;
  const args = buildClaudeOpusArgs(brief, absWorkspace);

  // Prefer `agent-invocation@0.1` SPI when available unless caller passed an explicit CLI `spawner` override without `spi`.
  const shouldUseSpiInvocation = Boolean(input.spi) || !input.spawner;
  if (shouldUseSpiInvocation) {
    const targetsRes = await spi.invokeSingleton<AgentListTargetsParams, AgentListTargetsResult>(
      'agent-invocation@0.1',
      'list-targets',
      { harness: 'claude', includeUnavailable: false },
      { requiredFeatures: ['list-targets'], contractRange: '^0.1.0' },
    );

    if (targetsRes.ok || spi.hasProviders('agent-invocation@0.1', ['invoke-turn'])) {
      const targetId = targetsRes.ok
        ? targetsRes.result.targets.find((t) => t.harness === 'claude' && t.status === 'ready')?.id ??
          targetsRes.result.defaultTarget ??
          null
        : null;

      const combinedPrompt = [
        brief.systemPromptAppend,
        '',
        sanitizedPrompt,
        '',
        `Required JSON Schema:\n${JSON.stringify(brief.outputJsonSchema)}`,
      ].join('\n');

      const invokeRes = await spi.invokeSingleton<AgentInvokeTurnParams, AgentInvokeTurnResult>(
        'agent-invocation@0.1',
        'invoke-turn',
        {
          target: targetId,
          prompt: combinedPrompt,
          cwd: absWorkspace,
          model: 'opus',
          timeoutMs,
          readOnly: brief.permissionMode === 'plan',
        },
        { requiredFeatures: ['invoke-turn'], contractRange: '^0.1.0' },
      );

      if (invokeRes.ok) {
        if (!invokeRes.result.ok) {
          const detail = scrubSecrets(invokeRes.result.output || 'agent-invocation returned ok:false').slice(0, 400);
          const error = `Agent invocation designer delegation failed closed (exit=${String(invokeRes.result.exitCode)}): ${detail}`;
          input.facade.dlq.record('designer:opus', 'PROCESS_FAILED', error, brief.correlationId);
          return { ok: false, code: 'PROCESS_FAILED', error, brief };
        }

        const ingressRedact = await dlpPipeline.redact(invokeRes.result.output, {
          direction: 'ingress',
          channel: 'designer:opus',
        });
        if (!ingressRedact.ok) {
          const error = ingressRedact.reason ?? 'Ingress DLP sanitization failed closed.';
          input.facade.dlq.record('designer:opus', 'DLP_BLOCKED', error, brief.correlationId);
          return { ok: false, code: 'DLP_BLOCKED', error, brief };
        }

        const validated = input.facade.validateDesignerResponse(ingressRedact.text, brief.correlationId);
        if (!validated.ok) {
          return { ok: false, code: 'INVALID_SCHEMA', error: validated.error, brief };
        }

        input.facade.captureHandoff({
          correlationId: brief.correlationId,
          fromRole: 'designer',
          toRole: 'coder',
          summary: validated.output.summary,
          artifacts: {
            mode: validated.output.mode,
            atomicComponentTree: validated.output.atomicComponentTree,
            tokensAndTheme: validated.output.tokensAndTheme,
          },
        });

        return {
          ok: true,
          brief,
          output: validated.output,
          warnings: validated.warnings,
          cliArgsPreview: args.filter((a) => !a.includes('\n')),
          invocationProvider: invokeRes.provider,
          invocationTarget: invokeRes.result.target,
        };
      }

      if (invokeRes.provider !== null) {
        if (invokeRes.error.code === 'TIMEOUT') {
          const error = `Claude Opus designer delegation timed out after ${timeoutMs}ms.`;
          input.facade.dlq.record('designer:opus', 'TIMEOUT', error, brief.correlationId);
          return { ok: false, code: 'TIMEOUT', error, brief };
        }
        if (invokeRes.error.code !== 'UNAVAILABLE') {
          const error = `Agent invocation designer delegation failed closed (${invokeRes.error.code}): ${invokeRes.error.message}`;
          input.facade.dlq.record('designer:opus', 'PROCESS_FAILED', error, brief.correlationId);
          return { ok: false, code: 'PROCESS_FAILED', error, brief };
        }
      }
    }
  }

  // Zero-provider clean CLI fallback
  const spawner = input.spawner ?? defaultOpusSpawner;
  const spawned = await spawner({
    command: 'claude',
    args,
    cwd: absWorkspace,
    stdin: sanitizedPrompt,
    env: childEnv,
    timeoutMs,
  });

  if (spawned.timedOut) {
    const error = `Claude Opus designer delegation timed out after ${timeoutMs}ms.`;
    input.facade.dlq.record('designer:opus', 'TIMEOUT', error, brief.correlationId);
    return { ok: false, code: 'TIMEOUT', error, brief };
  }

  if (spawned.exitCode !== 0) {
    const detail = scrubSecrets(spawned.stderr || spawned.stdout || 'Unknown claude CLI failure').slice(0, 400);
    const error = `Claude Opus designer delegation failed closed (exit=${String(spawned.exitCode)}): ${detail}`;
    input.facade.dlq.record('designer:opus', 'PROCESS_FAILED', error, brief.correlationId);
    return { ok: false, code: 'PROCESS_FAILED', error, brief };
  }

  const ingressRedact = await dlpPipeline.redact(spawned.stdout, {
    direction: 'ingress',
    channel: 'designer:opus',
  });
  if (!ingressRedact.ok) {
    const error = ingressRedact.reason ?? 'Ingress DLP sanitization failed closed.';
    input.facade.dlq.record('designer:opus', 'DLP_BLOCKED', error, brief.correlationId);
    return { ok: false, code: 'DLP_BLOCKED', error, brief };
  }

  const validated = input.facade.validateDesignerResponse(ingressRedact.text, brief.correlationId);
  if (!validated.ok) {
    return { ok: false, code: 'INVALID_SCHEMA', error: validated.error, brief };
  }

  input.facade.captureHandoff({
    correlationId: brief.correlationId,
    fromRole: 'designer',
    toRole: 'coder',
    summary: validated.output.summary,
    artifacts: {
      mode: validated.output.mode,
      atomicComponentTree: validated.output.atomicComponentTree,
      tokensAndTheme: validated.output.tokensAndTheme,
    },
  });

  return {
    ok: true,
    brief,
    output: validated.output,
    warnings: validated.warnings,
    cliArgsPreview: args.filter((a) => !a.includes('\n')),
    invocationProvider: null,
    invocationTarget: 'claude',
  };
}
