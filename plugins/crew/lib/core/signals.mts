// GoF Strategy + Fixed Factory Registry for workspace & prompt context signal extraction.
// 100% browser-native strict TypeScript — zero Node imports.

import { matchGlob } from './rules-compiler.mts';
import type { ContextSignal, DesignMode, RoleId, WorkspaceSnapshot } from './types.mts';

export interface SignalExtractor {
  readonly id: string;
  extract(prompt: string, workspace: WorkspaceSnapshot): readonly ContextSignal[];
}

interface IntentPattern {
  readonly id: string;
  readonly label: string;
  readonly regex: RegExp;
  readonly weight: number;
  readonly roles: readonly RoleId[];
  readonly tags: readonly string[];
}

const INTENT_PATTERNS: readonly IntentPattern[] = [
  {
    id: 'intent:architecture',
    label: 'Architecture & pattern design intent',
    regex: /\b(architect(?:ure)?|adr|gof|eip|enterprise integration|facade|strategy|routing slip|dead letter|system boundar|refactor(?:ing)? blueprint|module boundar|atomic design)\b/i,
    weight: 40,
    roles: ['architect', 'planner'],
    tags: ['architecture', 'gof', 'eip'],
  },
  {
    id: 'intent:design',
    label: 'Visual UI / UX / Design System intent',
    regex: /\b(design|ui|ux|layout|wireframe|hero|theme|typography|css|tokens?|mobbin|hallmark|redesign|frontend-design|visual|component tree|dark mode|responsive|polish)\b/i,
    weight: 45,
    roles: ['designer', 'coder'],
    tags: ['design', 'ui', 'helms-ui', 'hallmark'],
  },
  {
    id: 'intent:planning',
    label: 'Feature planning & specification intent',
    regex: /\b(plan|roadmap|spec|milestone|phase|break down|scaffold|new feature|design a|build a new|propose)\b/i,
    weight: 35,
    roles: ['planner', 'architect'],
    tags: ['planning', 'core'],
  },
  {
    id: 'intent:coding',
    label: 'Implementation / bugfix coding intent',
    regex: /\b(implement|code|write|fix|bug|patch|add endpoint|add tool|create component|wire|integrate|migrate|typescript|test)\b/i,
    weight: 35,
    roles: ['coder'],
    tags: ['coding', 'typescript'],
  },
  {
    id: 'intent:review',
    label: 'Code review & verification intent',
    regex: /\b(review|pr|pull request|audit diff|code quality|critique|verify|check tests|regression)\b/i,
    weight: 38,
    roles: ['reviewer'],
    tags: ['review', 'verification'],
  },
  {
    id: 'intent:security',
    label: 'Security & secret hygiene intent',
    regex: /\b(security|secret|token|vault|hygiene|auth|oauth|injection|xss|csrf|cve|sandbox|permission|sha-?256|supply chain|subprocess)\b/i,
    weight: 42,
    roles: ['security-auditor', 'reviewer'],
    tags: ['security', 'secrets', 'hygiene'],
  },
  {
    id: 'intent:docs',
    label: 'OKF 0.2 documentation & site parity intent',
    regex: /\b(docs?|okf|plugin\.site\.json|changelog|readme|knowledge graph|llms\.txt|frontmatter|pre-commit|rulebook|manifest parity)\b/i,
    weight: 36,
    roles: ['docs-steward'],
    tags: ['docs', 'okf', 'parity'],
  },
];

interface PathRule {
  readonly id: string;
  readonly label: string;
  readonly globs: readonly string[];
  readonly weight: number;
  readonly roles: readonly RoleId[];
  readonly tags: readonly string[];
}

const PATH_RULES: readonly PathRule[] = [
  {
    id: 'path:ui-surface',
    label: 'UI / stylesheet paths touched',
    globs: ['**/*.css', 'site/src/**', 'src/components/**', '**/*.tsx'],
    weight: 32,
    roles: ['designer', 'coder'],
    tags: ['ui', 'atomic-design', 'helms-ui'],
  },
  {
    id: 'path:core-engine',
    label: 'Core domain modules touched',
    globs: ['lib/core/**', 'src/core/**', 'tsconfig*.json'],
    weight: 28,
    roles: ['architect', 'coder', 'reviewer'],
    tags: ['typescript', 'architecture'],
  },
  {
    id: 'path:docs-and-manifests',
    label: 'Docs or plugin manifests touched',
    globs: [
      'docs/**',
      'site/plugin.site.json',
      'site/deploy.config.json',
      '.claude-plugin/**',
      '.codex-plugin/**',
      '.antigravity-plugin/**',
      'vendor.json',
    ],
    weight: 30,
    roles: ['docs-steward', 'reviewer'],
    tags: ['docs', 'okf', 'plugin', 'parity'],
  },
  {
    id: 'path:security-sensitive',
    label: 'Workflows, hooks, or runtime subprocess paths touched',
    globs: ['.github/workflows/**', 'hooks/**', 'hooks.json', 'lib/runtime/**', 'scripts/**'],
    weight: 30,
    roles: ['security-auditor', 'coder'],
    tags: ['security', 'secrets', 'subprocess'],
  },
];

const promptIntentExtractor: SignalExtractor = {
  id: 'prompt-intent',
  extract(prompt) {
    const signals: ContextSignal[] = [];
    for (const pattern of INTENT_PATTERNS) {
      const match = pattern.regex.exec(prompt);
      if (match) {
        signals.push({
          id: pattern.id,
          source: 'intent',
          label: pattern.label,
          weight: pattern.weight,
          roles: pattern.roles,
          tags: pattern.tags,
          evidence: `matched "${match[0]}"`,
        });
      }
    }
    return signals;
  },
};

const pathGlobExtractor: SignalExtractor = {
  id: 'path-globs',
  extract(_prompt, workspace) {
    if (workspace.touchedPaths.length === 0) return [];
    const signals: ContextSignal[] = [];
    for (const rule of PATH_RULES) {
      const matchedPaths = workspace.touchedPaths.filter((p) =>
        rule.globs.some((g) => matchGlob(g, p)),
      );
      if (matchedPaths.length > 0) {
        signals.push({
          id: rule.id,
          source: 'path',
          label: rule.label,
          weight: rule.weight,
          roles: rule.roles,
          tags: rule.tags,
          evidence: matchedPaths.slice(0, 4).join(', '),
        });
      }
    }
    return signals;
  },
};

const stackMarkerExtractor: SignalExtractor = {
  id: 'stack-markers',
  extract(_prompt, workspace) {
    const signals: ContextSignal[] = [];
    if (workspace.hasHelmsUi || workspace.hasHelmsTokens || workspace.hasDesignMd) {
      signals.push({
        id: 'stack:helms-design-system',
        source: 'design-system',
        label: 'Locked Helms / DESIGN.md design system detected',
        weight: 15,
        roles: ['designer'],
        tags: ['helms-ui', 'tokens', 'atomic-design'],
        evidence: [
          workspace.hasHelmsTokens ? '@ryanhelms/tokens' : null,
          workspace.hasHelmsUi ? '@ryanhelms/ui' : null,
          workspace.hasDesignMd ? 'DESIGN.md' : null,
        ]
          .filter(Boolean)
          .join(', '),
      });
    }
    if (workspace.hasVendorJson && workspace.hasDocsDir) {
      signals.push({
        id: 'stack:plugin-site-parity',
        source: 'stack',
        label: 'Plugin + OKF 0.2 docs repository detected',
        weight: 12,
        roles: ['docs-steward'],
        tags: ['plugin', 'okf', 'parity'],
        evidence: 'vendor.json + docs/',
      });
    }
    if (workspace.hasTsConfig) {
      signals.push({
        id: 'stack:strict-typescript',
        source: 'stack',
        label: 'TypeScript project detected',
        weight: 10,
        roles: ['coder', 'architect'],
        tags: ['typescript'],
        evidence: 'tsconfig.json',
      });
    }
    return signals;
  },
};

/** GoF Fixed Factory Registry of deterministic context signal extractors. */
export const SIGNAL_EXTRACTOR_REGISTRY: readonly SignalExtractor[] = [
  promptIntentExtractor,
  pathGlobExtractor,
  stackMarkerExtractor,
];

/** Infers the designer execution mode from explicit prompt cues and workspace markers. */
export function inferDesignMode(prompt: string, workspace: WorkspaceSnapshot): DesignMode {
  if (/\b\/hallmark\s+audit\b|\bdesign\s+audit\b|\baudit\s+ui\b/i.test(prompt)) {
    return 'audit';
  }
  if (/\b\/hallmark\s+redesign\b|\bredesign\b/i.test(prompt)) {
    return 'redesign';
  }
  if (
    /\b(bespoke|greenfield|marketing page|landing page|custom theme|\/hallmark)\b/i.test(prompt) &&
    !/\b(@ryanhelms\/ui|helms|plugin site|console)\b/i.test(prompt)
  ) {
    return 'bespoke-hallmark';
  }
  if (workspace.hasHelmsUi || workspace.hasHelmsTokens || workspace.hasDesignMd || workspace.hasSiteDir) {
    return 'helms-console';
  }
  return 'bespoke-hallmark';
}
