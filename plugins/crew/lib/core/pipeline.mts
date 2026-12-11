// GoF Chain of Responsibility (Context Signal Pipeline & Handoff Admission Pipeline)
// and EIP Dead Letter Channel — 100% browser-native strict TypeScript.

import type { CrewEventBus } from './event-bus.mts';
import { SIGNAL_EXTRACTOR_REGISTRY, type SignalExtractor } from './signals.mts';
import type {
  AuditIssue,
  ContextSignal,
  DeadLetterEntry,
  HandoffAuditResult,
  HygieneFinding,
  RoleId,
  WorkspaceSnapshot,
} from './types.mts';

const SECRET_PATTERNS: readonly { readonly name: string; readonly regex: RegExp }[] = [
  { name: 'github-token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: 'github-pat', regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'private-key', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g },
  { name: 'aws-access-key', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'api-secret-key', regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: 'slack-token', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: 'bearer-secret', regex: /Authorization:\s*Bearer\s+[A-Za-z0-9._-]{20,}/gi },
  { name: 'personal-macos-path', regex: /\/Users\/[A-Za-z0-9._-]+\//g },
  { name: 'personal-linux-path', regex: /\/home\/[A-Za-z0-9._-]+\//g },
  { name: 'personal-windows-path', regex: /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\/g },
];

export function scanTextForLeaks(text: string, source = 'payload'): HygieneFinding[] {
  if (!text) return [];
  const findings: HygieneFinding[] = [];
  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      findings.push({
        rule: name,
        source,
        excerpt: `${match[0].slice(0, 12)}...`,
      });
      if (findings.length >= 25) return findings;
    }
  }
  return findings;
}

export function scrubSecrets(text: string): string {
  let scrubbed = text;
  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    scrubbed = scrubbed.replace(regex, `[REDACTED:${name}]`);
  }
  return scrubbed;
}

/** EIP Dead Letter Channel recording rejected delegations, schema failures, and policy breaches. */
export class DelegationDeadLetterChannel {
  readonly #entries: DeadLetterEntry[] = [];
  readonly #bus: CrewEventBus | undefined;

  constructor(bus?: CrewEventBus) {
    this.#bus = bus;
  }

  record(channel: string, reason: string, payloadSummary: string, correlationId = 'dlq'): DeadLetterEntry {
    const entry: DeadLetterEntry = Object.freeze({
      id: `dlq-${this.#entries.length + 1}`,
      timestamp: new Date().toISOString(),
      channel,
      reason,
      payloadSummary: scrubSecrets(payloadSummary).slice(0, 240),
    });
    this.#entries.push(entry);
    this.#bus?.emit('dlq.recorded', correlationId, `[${channel}] ${reason}`, { entryId: entry.id });
    return entry;
  }

  entries(): readonly DeadLetterEntry[] {
    return [...this.#entries];
  }

  clear(): void {
    this.#entries.length = 0;
  }
}

/** GoF Chain of Responsibility running ordered context signal extractors. */
export class ContextSignalPipeline {
  readonly #extractors: readonly SignalExtractor[];

  constructor(extractors: readonly SignalExtractor[] = SIGNAL_EXTRACTOR_REGISTRY) {
    this.#extractors = extractors;
  }

  run(prompt: string, workspace: WorkspaceSnapshot): readonly ContextSignal[] {
    const collected: ContextSignal[] = [];
    for (const extractor of this.#extractors) {
      collected.push(...extractor.extract(prompt, workspace));
    }
    return collected;
  }
}

export interface HandoffAuditInput {
  readonly role: RoleId;
  readonly content: string;
  readonly touchedPaths?: readonly string[] | undefined;
  readonly workspace?: WorkspaceSnapshot | undefined;
  readonly correlationId?: string | undefined;
}

interface AdmissionGate {
  readonly name: string;
  evaluate(input: HandoffAuditInput, issues: AuditIssue[], hygiene: HygieneFinding[]): void;
}

const hygieneGate: AdmissionGate = {
  name: 'secret-and-path-hygiene',
  evaluate(input, issues, hygiene) {
    const findings = scanTextForLeaks(input.content, `handoff:${input.role}`);
    hygiene.push(...findings);
    for (const finding of findings) {
      issues.push({
        code: `HYGIENE_${finding.rule.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
        severity: 'error',
        gate: 'secret-and-path-hygiene',
        message: `Potential ${finding.rule} leak detected in ${input.role} handoff (${finding.excerpt}).`,
      });
    }
  },
};

const strictBrowserCoreGate: AdmissionGate = {
  name: 'browser-native-strict-ts',
  evaluate(input, issues) {
    const touchesCore = (input.touchedPaths ?? []).some((p) => p.includes('lib/core/'));
    if (touchesCore && /from\s+['"]node:[^'"]+['"]/.test(input.content)) {
      issues.push({
        code: 'CORE_NODE_IMPORT_FORBIDDEN',
        severity: 'error',
        gate: 'browser-native-strict-ts',
        message: 'lib/core/ modules must remain 100% browser-native with zero node:* imports.',
      });
    }
    if (/\bexport\s+enum\s+\w+|\benum\s+\w+\s*\{/.test(input.content)) {
      issues.push({
        code: 'NON_ERASABLE_TS_ENUM',
        severity: 'warning',
        gate: 'browser-native-strict-ts',
        message: 'Prefer const tuples and union types over TypeScript enums to satisfy erasableSyntaxOnly.',
      });
    }
  },
};

const designFloorGate: AdmissionGate = {
  name: 'design-accessibility-floor',
  evaluate(input, issues) {
    if (input.role !== 'designer' && input.role !== 'coder') return;
    if (/\btransition\s*:\s*all\b/i.test(input.content)) {
      issues.push({
        code: 'FLOOR_TRANSITION_ALL',
        severity: 'error',
        gate: 'design-accessibility-floor',
        message: 'Never use "transition: all"; animate explicit opacity/transform properties only.',
      });
    }
    if (/overflow-x\s*:\s*hidden/i.test(input.content)) {
      issues.push({
        code: 'FLOOR_OVERFLOW_HIDDEN',
        severity: 'warning',
        gate: 'design-accessibility-floor',
        message: 'Use overflow-x: clip instead of overflow-x: hidden on document roots.',
      });
    }
  },
};

const docsParityGate: AdmissionGate = {
  name: 'code-to-docs-parity',
  evaluate(input, issues) {
    const paths = input.touchedPaths ?? [];
    if (paths.length === 0) return;
    const modifiesPublicSurface = paths.some((p) =>
      /^(lib\/|scripts\/|skills\/|commands\/|hooks\/|hooks\.json|\.claude-plugin\/|vendor\.json|package\.json)/.test(p),
    );
    const updatesDocs = paths.some((p) => p.startsWith('docs/') || p.endsWith('plugin.site.json'));
    if (modifiesPublicSurface && !updatesDocs && (input.workspace?.hasDocsDir ?? true)) {
      issues.push({
        code: 'DOCS_PARITY_MISSING',
        severity: 'warning',
        gate: 'code-to-docs-parity',
        message:
          'Public plugin surfaces changed without a staged docs/ or site/plugin.site.json update (pre-commit hook will block unless DOCS_SYNC_OK=1).',
      });
    }
  },
};

const ADMISSION_GATES: readonly AdmissionGate[] = [
  hygieneGate,
  strictBrowserCoreGate,
  designFloorGate,
  docsParityGate,
];

/** GoF Chain of Responsibility validating handoff artifacts before advancing a routing slip. */
export class HandoffAdmissionPipeline {
  readonly #bus: CrewEventBus | undefined;
  readonly #dlq: DelegationDeadLetterChannel | undefined;

  constructor(options: { readonly bus?: CrewEventBus | undefined; readonly dlq?: DelegationDeadLetterChannel | undefined } = {}) {
    this.#bus = options.bus;
    this.#dlq = options.dlq;
  }

  audit(input: HandoffAuditInput): HandoffAuditResult {
    const issues: AuditIssue[] = [];
    const hygiene: HygieneFinding[] = [];
    const checkedGates: string[] = [];

    for (const gate of ADMISSION_GATES) {
      checkedGates.push(gate.name);
      gate.evaluate(input, issues, hygiene);
    }

    const ok = issues.every((i) => i.severity !== 'error');
    const correlationId = input.correlationId ?? `audit-${input.role}`;
    if (!ok) {
      this.#dlq?.record(
        `handoff:${input.role}`,
        issues
          .filter((i) => i.severity === 'error')
          .map((i) => i.code)
          .join(', '),
        input.content,
        correlationId,
      );
    }

    this.#bus?.emit(
      'handoff.audited',
      correlationId,
      `Audited ${input.role} handoff: ${ok ? 'PASS' : 'FAIL'} (${issues.length} findings)`,
      { role: input.role, ok, issueCount: issues.length },
    );

    return {
      ok,
      role: input.role,
      issues,
      hygieneFindings: hygiene,
      checkedGates,
    };
  }
}
