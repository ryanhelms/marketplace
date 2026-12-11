// Fast, fail-open prompt hook runners for:
// 1. Claude Code `UserPromptSubmit` (`hooks/hooks.json`)
// 2. Google Antigravity `PreInvocation` (root `hooks.json`, gated on invocationNum === 0 + dedupe state)

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CrewFacade } from '../core/facade.mts';
import type {
  AntigravityPreInvocationHookOutput,
  ClaudeUserPromptHookOutput,
} from '../core/hook-formatter.mts';
import { OPUS_DELEGATE_ENV_FLAG } from './opus-bridge.mts';
import { probeWorkspace } from './repo-probe.mts';

export const MAX_HOOK_INPUT_BYTES = 65_536;

interface HookDedupeState {
  readonly conversations: Record<string, string>;
}

function readDedupeState(stateFile: string): HookDedupeState {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const convs = (parsed as Record<string, unknown>)['conversations'];
      if (convs && typeof convs === 'object' && !Array.isArray(convs)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(convs as Record<string, unknown>)) {
          if (typeof v === 'string') clean[k] = v;
        }
        return { conversations: clean };
      }
    }
  } catch {
    // ignore missing/corrupt state file
  }
  return { conversations: {} };
}

function writeDedupeState(stateFile: string, state: HookDedupeState): void {
  try {
    const entries = Object.entries(state.conversations).slice(-50);
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(
      stateFile,
      `${JSON.stringify({ conversations: Object.fromEntries(entries) }, null, 2)}\n`,
      'utf8',
    );
  } catch {
    // fail open on unwritable scratch path
  }
}

function computePromptFingerprint(cwd: string, prompt: string): string {
  return crypto.createHash('sha256').update(`${cwd}\n${prompt.trim()}`).digest('hex').slice(0, 16);
}

export function handleClaudeUserPromptHook(
  rawStdin: string,
  env: NodeJS.ProcessEnv = process.env,
): ClaudeUserPromptHookOutput {
  if (env[OPUS_DELEGATE_ENV_FLAG] === '1') return {};
  if (!rawStdin.trim() || Buffer.byteLength(rawStdin, 'utf8') > MAX_HOOK_INPUT_BYTES) return {};

  try {
    const parsed: unknown = JSON.parse(rawStdin);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const event = parsed as Record<string, unknown>;
    const prompt = typeof event['prompt'] === 'string' ? event['prompt'] : '';
    if (!prompt.trim()) return {};
    const cwd = typeof event['cwd'] === 'string' && event['cwd'] ? event['cwd'] : process.cwd();

    const workspace = probeWorkspace(cwd, { includeGitStatus: true });
    const facade = new CrewFacade();
    return facade.formatClaudeHook(prompt, workspace);
  } catch {
    return {};
  }
}

export function handleAntigravityPreInvocationHook(
  rawStdin: string,
  env: NodeJS.ProcessEnv = process.env,
): AntigravityPreInvocationHookOutput {
  if (env[OPUS_DELEGATE_ENV_FLAG] === '1') return {};
  if (!rawStdin.trim() || Buffer.byteLength(rawStdin, 'utf8') > MAX_HOOK_INPUT_BYTES) return {};

  try {
    const parsed: unknown = JSON.parse(rawStdin);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const event = parsed as Record<string, unknown>;

    const invocationNum = typeof event['invocationNum'] === 'number' ? event['invocationNum'] : 0;
    if (invocationNum !== 0) return {};

    const prompt = typeof event['lastUserInput'] === 'string' ? event['lastUserInput'] : '';
    if (!prompt.trim()) return {};

    const workspacePaths = Array.isArray(event['workspacePaths'])
      ? event['workspacePaths'].filter((p): p is string => typeof p === 'string' && p.length > 0)
      : [];
    const cwd =
      typeof event['cwd'] === 'string' && event['cwd']
        ? event['cwd']
        : workspacePaths[0] ?? process.cwd();

    const conversationId =
      typeof event['conversationId'] === 'string' && event['conversationId']
        ? event['conversationId']
        : null;
    const artifactDir =
      typeof event['artifactDirectoryPath'] === 'string' && event['artifactDirectoryPath']
        ? event['artifactDirectoryPath']
        : null;

    const fingerprint = computePromptFingerprint(cwd, prompt);
    const stateFile =
      conversationId && artifactDir
        ? path.join(artifactDir, 'scratch', '.crew_hook_state.json')
        : null;

    if (stateFile && conversationId) {
      const state = readDedupeState(stateFile);
      if (state.conversations[conversationId] === fingerprint) {
        return {};
      }
      writeDedupeState(stateFile, {
        conversations: { ...state.conversations, [conversationId]: fingerprint },
      });
    }

    const workspace = probeWorkspace(cwd, { includeGitStatus: true });
    const facade = new CrewFacade();
    return facade.formatAntigravityHook(prompt, workspace, { invocationNum: 0, alreadyInjected: false });
  } catch {
    return {};
  }
}
