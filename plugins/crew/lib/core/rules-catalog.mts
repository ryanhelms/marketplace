// Canonical minimal browser-native rule catalog for Crew:
// 1. Plugin-native strict TypeScript, GoF/EIP architecture, Atomic Design, and Claude Opus designer rules.
// 2. Minimal fail-open baseline rule used ONLY when zero `rulebook-engine@0.1` SPI providers are available
//    and the workspace has no local `.rules/` overrides. Live hub rules are loaded dynamically via
//    `rulebook-engine@0.1` in `lib/runtime/hub-loader.mts`.
// 100% browser-native strict TypeScript — zero Node imports, zero personal paths.

import type { RoleId, RuleDocument } from './types.mts';

const ALL_ROLES: readonly RoleId[] = [
  'architect',
  'designer',
  'planner',
  'coder',
  'reviewer',
  'security-auditor',
  'docs-steward',
];

export const CREW_NATIVE_RULES: readonly RuleDocument[] = [
  {
    id: 'crew-core:stacks/strict-typescript-browser.md',
    relPath: 'stacks/strict-typescript-browser.md',
    title: 'Browser-Native Strict TypeScript',
    description:
      'Enforce strict erasable TypeScript with zero Node built-ins in pure core layers so code executes natively in Node >=22.18, browsers, and Workers.',
    source: 'crew-core',
    mode: 'glob',
    priority: 12,
    paths: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts', 'tsconfig*.json'],
    roles: ['architect', 'planner', 'coder', 'reviewer'],
    packs: ['crew-engineering', 'strict-typescript'],
    tags: ['typescript', 'browser-native', 'strict', 'erasable'],
    directives: [
      'Enable strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitOverride, noFallthroughCasesInSwitch, noUnusedLocals, noUnusedParameters, erasableSyntaxOnly, isolatedModules, and verbatimModuleSyntax.',
      'Keep lib/core/**/*.mts 100% browser-native with zero node:* imports so Node >=22.18 type-stripping, Vite browsers, and edge runtimes share identical modules.',
      'Avoid non-erasable TypeScript syntax (enums, namespaces, parameter properties); prefer const tuples, union types, and explicit readonly fields.',
      'Isolate Node filesystem, subprocess, and stdio adapters strictly under lib/runtime/**/*.mts behind typed interfaces.',
    ],
  },
  {
    id: 'crew-core:stacks/architecture-gof-eip.md',
    relPath: 'stacks/architecture-gof-eip.md',
    title: 'GoF & Enterprise Integration Patterns Architecture',
    description:
      'Structure core runtimes, routing, pipelines, and integration boundaries using explicit Gang of Four and Enterprise Integration Patterns.',
    source: 'crew-core',
    mode: 'always',
    priority: 14,
    paths: [],
    roles: ['architect', 'planner', 'coder', 'reviewer'],
    packs: ['crew-engineering', 'software-architecture'],
    tags: ['architecture', 'gof', 'eip', 'patterns', 'adr'],
    directives: [
      'Apply GoF patterns intentionally: Facade over collaborators, Strategy behind fixed Factory/Registry tables (no dynamic eval), Chain of Responsibility for ordered gates, Composite for nested execution graphs, Memento for immutable handoffs/undo, and Observer for event traces.',
      'Apply Enterprise Integration Patterns (enterpriseintegrationpatterns.com): Envelope Wrapper, Content-Based Router, Routing Slip, Recipient List, Aggregator, Message Translator, Idempotent Receiver, Wire Tap, and Dead Letter Channel.',
      'Preserve strict product and module boundaries: never leak harness orchestration, ticket clients, or I/O side effects into pure domain modules.',
      'Document non-trivial boundary or schema changes with an Architecture Decision Record (ADR) summary and regression tests.',
    ],
  },
  {
    id: 'crew-core:stacks/atomic-design-ui.md',
    relPath: 'stacks/atomic-design-ui.md',
    title: 'Atomic Design UI Separation',
    description:
      'Organize UI surfaces strictly into atoms, molecules, organisms, templates, and pages while isolating presentational primitives from transport/state facades.',
    source: 'crew-core',
    mode: 'glob',
    priority: 16,
    paths: ['**/*.tsx', '**/*.css', 'site/src/**', 'src/components/**'],
    roles: ['architect', 'designer', 'planner', 'coder', 'reviewer'],
    packs: ['crew-engineering', 'ui-architecture'],
    tags: ['atomic-design', 'ui', 'components', 'accessibility'],
    directives: [
      'Structure custom UI trees strictly into atoms -> molecules -> organisms -> templates -> pages.',
      'Keep atoms and molecules pure and presentational; connect state facades, routers, and external adapters only at page/container boundaries.',
      'Reuse shared primitives from @ryanhelms/ui and tokens from @ryanhelms/tokens before adding local components; promote reusable primitives upstream rather than duplicating them.',
    ],
  },
  {
    id: 'crew-core:workflows/designer-opus-delegation.md',
    relPath: 'workflows/designer-opus-delegation.md',
    title: 'Claude Opus Designer Delegation Contract',
    description:
      'Always delegate UI/visual design tasks to a guarded Claude Opus session combining Mobbin MCP, frontend-design, Hallmark, and @ryanhelms/tokens/ui rules.',
    source: 'crew-core',
    mode: 'on-demand',
    priority: 18,
    paths: ['**/*.css', 'site/src/**', 'src/components/**', 'DESIGN.md'],
    roles: ['designer', 'planner', 'coder'],
    packs: ['crew-design'],
    tags: ['design', 'opus', 'mobbin', 'hallmark', 'frontend-design', 'helms-ui'],
    directives: [
      'Always delegate UI design work via agent-invocation@0.1 (or Claude Code --model opus CLI fallback; fail-closed if unavailable and never pass --bare).',
      'Default to spec-only --permission-mode plan with strict --json-schema output (DesignerOutputEnvelope), --effort high, --max-budget-usd 2.00, --no-session-persistence, and CREW_OPUS_DELEGATE=1 recursion guard.',
      'In Helms System Mode (@ryanhelms/tokens, @ryanhelms/ui, or DESIGN.md present), honor the locked design system while retaining Hallmark accessibility/layout Floor invariants; in Bespoke Mode, execute full Hallmark v2.0.0 + frontend-design + sloplint.mjs --render.',
      'Scrub secrets and personal paths via dlp-sanitizer@0.1 before sending prompts and before returning structured design outputs to the caller.',
    ],
  },
];

export const CREW_FAIL_OPEN_BASELINE_RULE: RuleDocument = {
  id: 'crew-core:global/fail-open-baseline.md',
  relPath: 'global/fail-open-baseline.md',
  title: 'Minimal Fail-Open Engineering Baseline',
  description:
    'Minimal fail-open baseline applied when no rulebook-engine@0.1 SPI provider is registered.',
  source: 'crew-core',
  mode: 'always',
  priority: 10,
  paths: [],
  roles: ALL_ROLES,
  packs: ['crew-fallback'],
  tags: ['core', 'security', 'docs', 'parity', 'verification'],
  directives: [
    'Verify builds, typechecks, and tests before reporting completion; never commit secrets or personal machine paths.',
    'Keep public plugin surfaces, manifests, and OKF 0.2 docs/ + docs/log.md synchronized in the same commit.',
  ],
};

export function defaultRuleCatalog(): readonly RuleDocument[] {
  return [...CREW_NATIVE_RULES, CREW_FAIL_OPEN_BASELINE_RULE];
}
