// GoF Strategy (Helms System First vs Hallmark Bespoke First) + EIP Message Translator
// for guarded Claude Opus `designer` delegation — 100% browser-native strict TS.

import { scanTextForLeaks, scrubSecrets } from './pipeline.mts';
import { inferDesignMode } from './signals.mts';
import {
  isDesignMode,
  type CompiledRolePolicy,
  type DesignConflictResolution,
  type DesignMode,
  type DesignerBriefEnvelope,
  type DesignerDelegationOptions,
  type DesignerOutputEnvelope,
  type WorkspaceSnapshot,
} from './types.mts';

export const DEFAULT_OPUS_BUDGET_USD = 2.0;
export const DEFAULT_OPUS_EFFORT = 'high' as const;
export const DEFAULT_OPUS_PERMISSION_MODE = 'plan' as const;

export const DESIGNER_OUTPUT_JSON_SCHEMA: Readonly<Record<string, unknown>> = {
  type: 'object',
  additionalProperties: false,
  required: [
    'mode',
    'summary',
    'mobbinReferences',
    'designSystemNotes',
    'tokensAndTheme',
    'atomicComponentTree',
    'layoutWireframe',
    'accessibilityAndFloorChecklist',
    'implementationGuidance',
    'caveats',
  ],
  properties: {
    mode: { type: 'string', enum: ['helms-console', 'bespoke-hallmark', 'redesign', 'audit'] },
    summary: { type: 'string' },
    mobbinReferences: { type: 'array', items: { type: 'string' } },
    designSystemNotes: { type: 'array', items: { type: 'string' } },
    tokensAndTheme: { type: 'array', items: { type: 'string' } },
    atomicComponentTree: {
      type: 'object',
      additionalProperties: false,
      required: ['atoms', 'molecules', 'organisms', 'templates', 'pages'],
      properties: {
        atoms: { type: 'array', items: { type: 'string' } },
        molecules: { type: 'array', items: { type: 'string' } },
        organisms: { type: 'array', items: { type: 'string' } },
        templates: { type: 'array', items: { type: 'string' } },
        pages: { type: 'array', items: { type: 'string' } },
      },
    },
    layoutWireframe: { type: 'string' },
    accessibilityAndFloorChecklist: { type: 'array', items: { type: 'string' } },
    hallmarkPicks: { type: 'string' },
    sloplintStatus: { type: 'string' },
    implementationGuidance: { type: 'array', items: { type: 'string' } },
    caveats: { type: 'array', items: { type: 'string' } },
  },
};

const SHARED_FLOOR_INVARIANTS: readonly string[] = [
  'Token-only CSS past :root / @ryanhelms/tokens (no literal hex/rgb or font-family in component stylesheets).',
  'Never transition: all; never animate width, height, top, or left (animate transform/opacity only).',
  'overflow-x: clip on both html and body (never hidden or 100vw).',
  'Instant :focus-visible outline on every interactive element using var(--focus-ring).',
  'Full prefers-reduced-motion: reduce fallback; content visible without JS dependency.',
  'Never invent metrics, testimonials, logos, or placeholder social proof.',
  'Capped centered container (var(--max) / 1240px); hero headline, value sentence, and primary CTA visible at 1280x800.',
];

/** GoF Strategy resolving precedence between locked Helms design system and Hallmark v2.0.0. */
export function resolveDesignConflictStrategy(
  prompt: string,
  workspace: WorkspaceSnapshot,
  explicitMode?: DesignMode,
): DesignConflictResolution {
  const mode = explicitMode ?? inferDesignMode(prompt, workspace);

  if (mode === 'helms-console') {
    const lockedParts = [
      workspace.hasHelmsTokens ? '@ryanhelms/tokens' : null,
      workspace.hasHelmsUi ? '@ryanhelms/ui' : null,
      workspace.hasHelmsDocs ? '@ryanhelms/docs' : null,
      workspace.hasDesignMd ? 'DESIGN.md' : null,
    ].filter((x): x is string => x !== null);

    return {
      strategyId: 'helms-system-first',
      mode,
      lockedSystem: lockedParts.length > 0 ? lockedParts.join(' + ') : '@ryanhelms/tokens + @ryanhelms/ui',
      preservedFloorRules: SHARED_FLOOR_INVARIANTS,
      explicitWaivers: [
        'Hallmark Theme Dealer bypassed: locked Helms dark-first data-theme token system governs palette and typography.',
        'Hallmark Floor #9 (eyebrow ban) waived where @ryanhelms/ui atoms/Eyebrow or PluginSiteTemplate chrome is part of the locked system.',
      ],
      activeSkillChain: ['mobbin-mcp', 'helms-console-ui', 'frontend-design', 'hallmark-floor'],
    };
  }

  return {
    strategyId: 'hallmark-bespoke-first',
    mode,
    lockedSystem: workspace.hasDesignMd ? 'DESIGN.md' : null,
    preservedFloorRules: [
      ...SHARED_FLOOR_INVARIANTS,
      'Hallmark v2.0.0 full 16-rule Floor (including no uppercase tracked eyebrows, no middle-dot meta strings, no card-in-card, and CSS Hallmark stamp).',
      'Run sloplint.mjs --render when emitting HTML/CSS artifacts in edit mode.',
    ],
    explicitWaivers: [],
    activeSkillChain: ['mobbin-mcp', 'hallmark-v2', 'frontend-design'],
  };
}

/** EIP Message Translator constructing a guarded Claude Opus designer brief envelope. */
export function buildDesignerBrief(input: {
  readonly correlationId: string;
  readonly prompt: string;
  readonly workspace: WorkspaceSnapshot;
  readonly policy: CompiledRolePolicy;
  readonly options?: DesignerDelegationOptions | undefined;
}): DesignerBriefEnvelope {
  const opts = input.options ?? {};
  const conflictResolution = resolveDesignConflictStrategy(input.prompt, input.workspace, opts.mode);
  const permissionMode = opts.permissionMode ?? DEFAULT_OPUS_PERMISSION_MODE;
  const effort = opts.effort ?? DEFAULT_OPUS_EFFORT;
  const maxBudgetUsd =
    typeof opts.maxBudgetUsd === 'number' && Number.isFinite(opts.maxBudgetUsd) && opts.maxBudgetUsd > 0
      ? Math.min(opts.maxBudgetUsd, 10)
      : DEFAULT_OPUS_BUDGET_USD;

  const cleanPrompt = scrubSecrets(input.prompt);
  const directivesText = input.policy.summaryDirectives
    .slice(0, 12)
    .map((d) => `- ${d}`)
    .join('\n');

  const systemPromptAppend = [
    'You are executing the Crew `designer` role inside a delegated Claude Opus session.',
    `Strategy: ${conflictResolution.strategyId} (mode=${conflictResolution.mode}, permissionMode=${permissionMode}).`,
    conflictResolution.lockedSystem
      ? `Locked design system: ${conflictResolution.lockedSystem}. Reuse existing @ryanhelms/ui atomic primitives first before proposing new components.`
      : 'No locked design system detected: apply Hallmark v2.0.0 (Pre-flight, Shape, Theme Direction, Picks block, 16-rule Floor) and frontend-design two-pass craft.',
    'If Mobbin MCP tools (mcp__mobbin__*) are available and authenticated, research real-world reference patterns first; if unavailable or offline, note that in caveats and proceed cleanly.',
    'Organize all UI proposals strictly by Atomic Design (atoms, molecules, organisms, templates, pages) with zero presentational coupling to transport/bus/runtime state.',
    'Preserved Floor Invariants:',
    ...conflictResolution.preservedFloorRules.map((r) => `- ${r}`),
    ...(conflictResolution.explicitWaivers.length > 0
      ? ['Explicit Waivers:', ...conflictResolution.explicitWaivers.map((w) => `- ${w}`)]
      : []),
    'Compiled Rulebook Directives:',
    directivesText,
    'Never emit secrets, API tokens, or personal filesystem paths. Return valid JSON matching the required schema.',
  ].join('\n');

  const targetPaths = opts.targetPaths ?? input.workspace.touchedPaths;
  const userPrompt = [
    `Design Task: ${cleanPrompt}`,
    `Repository: ${input.workspace.repoName}`,
    `Workspace Markers: site=${String(input.workspace.hasSiteDir)}, helmsUi=${String(input.workspace.hasHelmsUi)}, helmsTokens=${String(input.workspace.hasHelmsTokens)}, helmsDocs=${String(input.workspace.hasHelmsDocs)}, designMd=${String(input.workspace.hasDesignMd)}`,
    targetPaths.length > 0 ? `Target Paths: ${targetPaths.slice(0, 15).join(', ')}` : 'Target Paths: (none specified)',
    permissionMode === 'plan'
      ? 'Execution Guardrail: SPEC-ONLY read-only mode. Do NOT edit files; return actionable token mappings, Atomic Design hierarchy, wireframe, and implementation guidance.'
      : `Execution Guardrail: EDIT mode enabled${opts.runSloplint ? ' with sloplint.mjs --render sweep required' : ''}.`,
  ].join('\n');

  return {
    correlationId: input.correlationId,
    mode: conflictResolution.mode,
    permissionMode,
    effort,
    maxBudgetUsd,
    conflictResolution,
    systemPromptAppend,
    userPrompt,
    outputJsonSchema: DESIGNER_OUTPUT_JSON_SCHEMA,
  };
}

function asStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((v) => typeof v === 'string')) return null;
  return value.map((v) => scrubSecrets(v));
}

export type DesignerValidationResult =
  | { readonly ok: true; readonly output: DesignerOutputEnvelope; readonly warnings: readonly string[] }
  | { readonly ok: false; readonly error: string };

/** Validates and scrubs structured JSON returned from Claude Opus into DesignerOutputEnvelope. */
export function parseDesignerOutput(raw: unknown): DesignerValidationResult {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch (err) {
      return {
        ok: false,
        error: `Failed to parse designer JSON output: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // Unwrap Claude CLI `--output-format json` envelope (`structured_output` or `result`).
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    const rec = obj as Record<string, unknown>;
    if (rec['structured_output'] && typeof rec['structured_output'] === 'object') {
      obj = rec['structured_output'];
    } else if (typeof rec['result'] === 'string') {
      try {
        obj = JSON.parse(rec['result']);
      } catch {
        // leave obj as-is to report schema failure cleanly
      }
    }
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { ok: false, error: 'Designer output must be a JSON object.' };
  }

  const record = obj as Record<string, unknown>;
  if (!isDesignMode(record['mode'])) {
    return { ok: false, error: 'Designer output missing valid "mode" field.' };
  }
  if (typeof record['summary'] !== 'string' || !record['summary'].trim()) {
    return { ok: false, error: 'Designer output missing non-empty "summary".' };
  }
  if (typeof record['layoutWireframe'] !== 'string') {
    return { ok: false, error: 'Designer output missing string "layoutWireframe".' };
  }

  const mobbinReferences = asStringArray(record['mobbinReferences']);
  const designSystemNotes = asStringArray(record['designSystemNotes']);
  const tokensAndTheme = asStringArray(record['tokensAndTheme']);
  const accessibilityAndFloorChecklist = asStringArray(record['accessibilityAndFloorChecklist']);
  const implementationGuidance = asStringArray(record['implementationGuidance']);
  const caveats = asStringArray(record['caveats']);

  const treeRaw = record['atomicComponentTree'];
  if (!treeRaw || typeof treeRaw !== 'object' || Array.isArray(treeRaw)) {
    return { ok: false, error: 'Designer output missing "atomicComponentTree" object.' };
  }
  const treeRec = treeRaw as Record<string, unknown>;
  const atoms = asStringArray(treeRec['atoms']);
  const molecules = asStringArray(treeRec['molecules']);
  const organisms = asStringArray(treeRec['organisms']);
  const templates = asStringArray(treeRec['templates']);
  const pages = asStringArray(treeRec['pages']);

  if (
    !mobbinReferences ||
    !designSystemNotes ||
    !tokensAndTheme ||
    !accessibilityAndFloorChecklist ||
    !implementationGuidance ||
    !caveats ||
    !atoms ||
    !molecules ||
    !organisms ||
    !templates ||
    !pages
  ) {
    return { ok: false, error: 'Designer output contains invalid array fields.' };
  }

  const rawText = JSON.stringify(record);
  const leakFindings = scanTextForLeaks(rawText, 'designer-output');
  const warnings = leakFindings.map((f) => `Scrubbed potential ${f.rule} in designer output.`);

  const output: DesignerOutputEnvelope = {
    mode: record['mode'],
    summary: scrubSecrets(record['summary']),
    mobbinReferences,
    designSystemNotes,
    tokensAndTheme,
    atomicComponentTree: { atoms, molecules, organisms, templates, pages },
    layoutWireframe: scrubSecrets(record['layoutWireframe']),
    accessibilityAndFloorChecklist,
    ...(typeof record['hallmarkPicks'] === 'string'
      ? { hallmarkPicks: scrubSecrets(record['hallmarkPicks']) }
      : {}),
    ...(typeof record['sloplintStatus'] === 'string'
      ? { sloplintStatus: scrubSecrets(record['sloplintStatus']) }
      : {}),
    implementationGuidance,
    caveats,
  };

  return { ok: true, output, warnings };
}
