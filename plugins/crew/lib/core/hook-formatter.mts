// Pure prompt-hook output formatters for Claude Code (UserPromptSubmit) and
// Google Antigravity (PreInvocation — strict protojson PreInvocationHookResult).
// 100% browser-native strict TypeScript — zero Node imports.

import type { TaskEnvelope } from './types.mts';

export interface ClaudeUserPromptHookOutput {
  readonly hookSpecificOutput?: {
    readonly hookEventName: 'UserPromptSubmit';
    readonly additionalContext: string;
  };
}

export interface AntigravityPreInvocationHookOutput {
  readonly injectSteps?: readonly {
    readonly systemMessage: {
      readonly systemMessage: string;
    };
  }[];
  readonly terminationBehavior?: '' | 'terminate';
}

const LOW_SIGNAL_PROMPT = /^(?:ok|okay|yes|no|y|n|thanks|thank you|thx|proceed|continue|looks good|lgtm|done|approve[d]?|go ahead)[.!\s]*$/i;

export function isLowSignalPrompt(prompt: string): boolean {
  const trimmed = prompt.trim();
  return trimmed.length < 6 || LOW_SIGNAL_PROMPT.test(trimmed);
}

/** Formats a compact, <= 600-char context-driven routing slip line for prompt hooks. */
export function formatCompactRoutingNotice(envelope: TaskEnvelope): string {
  const slip = envelope.routingSlip;
  const rolesChain = slip.steps
    .map((s) => (s.backend === 'claude-opus-delegate' ? `${s.role}(opus)` : s.role))
    .join(' -> ');
  const skillHint = slip.steps[0] ? `crew-${slip.steps[0].role}` : 'crew-route';
  const packs = slip.activePacks.slice(0, 3).join(', ');
  const designerNote = slip.steps.some((s) => s.role === 'designer')
    ? ` | Designer mode=${slip.designMode} (use crew_delegate_designer -> Claude Opus)`
    : '';

  const line = `[crew] Routing slip: ${rolesChain} | primary=${slip.primaryRole} | packs=[${packs}]${designerNote} | Start with ${skillHint} / crew_brief.`;
  return line.length <= 600 ? line : `${line.slice(0, 597)}...`;
}

export function formatClaudeUserPromptHook(envelope: TaskEnvelope): ClaudeUserPromptHookOutput {
  if (isLowSignalPrompt(envelope.prompt)) {
    return {};
  }
  return {
    hookSpecificOutput: {
      hookEventName: 'UserPromptSubmit',
      additionalContext: formatCompactRoutingNotice(envelope),
    },
  };
}

export function formatAntigravityPreInvocationHook(
  envelope: TaskEnvelope,
  options: { readonly invocationNum?: number | undefined; readonly alreadyInjected?: boolean | undefined } = {},
): AntigravityPreInvocationHookOutput {
  if ((options.invocationNum ?? 0) !== 0 || options.alreadyInjected || isLowSignalPrompt(envelope.prompt)) {
    return {};
  }
  return {
    injectSteps: [
      {
        systemMessage: {
          systemMessage: formatCompactRoutingNotice(envelope),
        },
      },
    ],
    terminationBehavior: '',
  };
}
