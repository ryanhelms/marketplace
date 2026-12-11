// Guarded Claude Opus subprocess bridge for the `designer` role.
// Enforces:
// - Fail-closed `--model opus` (never silent downgrade, never `--bare` so OAuth, Mobbin MCP,
//   frontend-design, and Hallmark remain active)
// - Recursion guard via `CREW_OPUS_DELEGATE=1`
// - Strict `--json-schema` + `--output-format json` + secret scrubbing + budget/timeout caps.

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { CrewFacade } from '../core/facade.mts';
import { scrubSecrets } from '../core/pipeline.mts';
import type {
  DesignerBriefEnvelope,
  DesignerDelegationOptions,
  DesignerOutputEnvelope,
  RuleDocument,
  WorkspaceSnapshot,
} from '../core/types.mts';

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
}

export function probeDesignerEnvironment(env: NodeJS.ProcessEnv = process.env): DesignerEnvironmentStatus {
  let claudeCliAvailable = false;
  let claudeVersion: string | null = null;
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
    claudeCliAvailable = false;
  }

  const home = os.homedir();
  const claudeConfigDir = env['CLAUDE_CONFIG_DIR'] || path.join(home, '.claude');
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
    claudeCliAvailable,
    claudeVersion,
    mobbinConfiguredInClaude,
    frontendDesignInstalledInClaude,
    hallmarkSkillInstalled,
  };
}

export type DesignerDelegationResult =
  | {
      readonly ok: true;
      readonly brief: DesignerBriefEnvelope;
      readonly output: DesignerOutputEnvelope;
      readonly warnings: readonly string[];
      readonly cliArgsPreview: readonly string[];
    }
  | {
      readonly ok: false;
      readonly code: 'RECURSION_BLOCKED' | 'TIMEOUT' | 'PROCESS_FAILED' | 'INVALID_SCHEMA';
      readonly error: string;
      readonly brief?: DesignerBriefEnvelope | undefined;
    };

export async function delegateDesignerToOpus(input: {
  readonly facade: CrewFacade;
  readonly prompt: string;
  readonly workspaceDir: string;
  readonly workspace: WorkspaceSnapshot;
  readonly extraRules?: readonly RuleDocument[] | undefined;
  readonly options?: DesignerDelegationOptions | undefined;
  readonly correlationId?: string | undefined;
  readonly env?: NodeJS.ProcessEnv | undefined;
  readonly spawner?: OpusSpawner | undefined;
}): Promise<DesignerDelegationResult> {
  const env = input.env ?? process.env;
  if (env[OPUS_DELEGATE_ENV_FLAG] === '1') {
    const error = 'Blocked recursive Crew designer delegation (CREW_OPUS_DELEGATE=1 already active).';
    input.facade.dlq.record('designer:opus', 'RECURSION_BLOCKED', error, input.correlationId ?? 'opus');
    return { ok: false, code: 'RECURSION_BLOCKED', error };
  }

  const brief = input.facade.prepareDesignerDelegation({
    prompt: input.prompt,
    workspace: input.workspace,
    extraRules: input.extraRules,
    options: input.options,
    correlationId: input.correlationId,
  });

  const absWorkspace = path.resolve(input.workspaceDir);
  const args = buildClaudeOpusArgs(brief, absWorkspace);
  const timeoutMs = input.options?.timeoutMs ?? DEFAULT_OPUS_TIMEOUT_MS;
  const spawner = input.spawner ?? defaultOpusSpawner;

  const childEnv: NodeJS.ProcessEnv = {
    ...env,
    [OPUS_DELEGATE_ENV_FLAG]: '1',
  };

  const spawned = await spawner({
    command: 'claude',
    args,
    cwd: absWorkspace,
    stdin: brief.userPrompt,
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

  const validated = input.facade.validateDesignerResponse(spawned.stdout, brief.correlationId);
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
  };
}
