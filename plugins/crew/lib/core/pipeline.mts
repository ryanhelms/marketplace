// GoF Chain of Responsibility (Context Signal Pipeline, DLP Sanitizer Pipeline & Handoff Admission Pipeline)
// and EIP Dead Letter Channel — 100% browser-native strict TypeScript.

import type { CrewEventBus } from './event-bus.mts';
import { SIGNAL_EXTRACTOR_REGISTRY, type SignalExtractor } from './signals.mts';
import type {
  DlpDirection,
  DlpFinding,
  DlpRedactPayloadParams,
  DlpRedactPayloadResult,
  DlpSanitizerPort,
  DlpScanPayloadParams,
  DlpScanPayloadResult,
  DlpSeverity,
  SpiPipelineOutcome,
} from './spi-contracts.mts';
import type {
  AuditIssue,
  ContextSignal,
  DeadLetterEntry,
  HandoffAuditResult,
  HygieneFinding,
  RoleId,
  WorkspaceSnapshot,
} from './types.mts';

interface SecretPatternRule {
  readonly name: string;
  readonly category: string;
  readonly severity: DlpSeverity;
  readonly regex: RegExp;
}

const SECRET_PATTERNS: readonly SecretPatternRule[] = [
  { name: 'github-token', category: 'credential', severity: 'critical', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: 'github-pat', category: 'credential', severity: 'critical', regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'private-key', category: 'private-key', severity: 'critical', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g },
  { name: 'aws-access-key', category: 'credential', severity: 'critical', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'api-secret-key', category: 'credential', severity: 'high', regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: 'slack-token', category: 'credential', severity: 'high', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: 'bearer-secret', category: 'credential', severity: 'high', regex: /Authorization:\s*Bearer\s+[A-Za-z0-9._-]{20,}/gi },
  { name: 'personal-macos-path', category: 'pii-path', severity: 'medium', regex: /\/Users\/[A-Za-z0-9._-]+\//g },
  { name: 'personal-linux-path', category: 'pii-path', severity: 'medium', regex: /\/home\/[A-Za-z0-9._-]+\//g },
  { name: 'personal-windows-path', category: 'pii-path', severity: 'medium', regex: /[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\/g },
];

function maskSecretMatch(matched: string): string {
  if (matched.length <= 6) return '***';
  return `${matched.slice(0, 4)}***`;
}

export function scanTextForDlpFindings(text: string, channel?: string | null): readonly DlpFinding[] {
  if (!text) return [];
  const findings: DlpFinding[] = [];
  for (const { name, category, severity, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      findings.push({
        ruleId: name,
        category,
        severity,
        path: channel ?? 'payload',
        matchPreview: maskSecretMatch(match[0]),
        message: `Detected ${name} pattern`,
      });
      if (findings.length >= 25) return findings;
    }
  }
  return findings;
}

export function scanTextForLeaks(text: string, source = 'payload'): readonly HygieneFinding[] {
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

export interface RegexRedactOutcome {
  readonly redactedText: string;
  readonly changed: boolean;
  readonly findings: readonly DlpFinding[];
}

export function redactTextWithBuiltinRegex(text: string, replacement?: string): RegexRedactOutcome {
  let scrubbed = text;
  const findings = scanTextForDlpFindings(text, 'redact');
  for (const { name, regex } of SECRET_PATTERNS) {
    regex.lastIndex = 0;
    const token = replacement && replacement !== '[REDACTED]' ? replacement : `[REDACTED:${name}]`;
    scrubbed = scrubbed.replace(regex, token);
  }
  return {
    redactedText: scrubbed,
    changed: scrubbed !== text,
    findings,
  };
}

export function scrubSecrets(text: string): string {
  return redactTextWithBuiltinRegex(text).redactedText;
}

export const BUILTIN_REGEX_DLP_PORT: DlpSanitizerPort = {
  async scanPayload(params: DlpScanPayloadParams): Promise<SpiPipelineOutcome<DlpScanPayloadResult>> {
    const text = params.text ?? (params.payload ? JSON.stringify(params.payload) : '');
    const findings = scanTextForDlpFindings(text, params.channel);
    const decision = findings.length > 0 ? 'deny' : 'allow';
    const verdict: DlpScanPayloadResult = {
      decision,
      clean: findings.length === 0,
      findings,
      findingCount: findings.length,
      reason: findings.length > 0 ? `Built-in DLP detected ${findings.length} leak(s)` : null,
      provider: 'builtin-regex-dlp',
      failClosed: true,
    };
    return {
      ok: true,
      contract: 'dlp-sanitizer@0.1',
      tier: 'fallback',
      shortCircuited: decision === 'deny',
      failClosed: true,
      stages: [{ provider: 'builtin-regex-dlp', ok: true, transport: 'builtin', result: verdict }],
      verdict,
    };
  },

  async redactPayload(params: DlpRedactPayloadParams): Promise<SpiPipelineOutcome<DlpRedactPayloadResult>> {
    const inputText = params.text ?? '';
    const out = redactTextWithBuiltinRegex(inputText, params.replacement);
    const verdict: DlpRedactPayloadResult = {
      clean: out.findings.length === 0,
      changed: out.changed,
      redactedText: params.text !== undefined && params.text !== null ? out.redactedText : null,
      redactedPayload: params.payload ?? null,
      findings: out.findings,
      findingCount: out.findings.length,
      provider: 'builtin-regex-dlp',
      failClosed: true,
    };
    return {
      ok: true,
      contract: 'dlp-sanitizer@0.1',
      tier: 'fallback',
      shortCircuited: false,
      failClosed: true,
      stages: [{ provider: 'builtin-regex-dlp', ok: true, transport: 'builtin', result: verdict }],
      verdict,
    };
  },
};

export interface DlpSanitizeTextOutcome {
  readonly ok: boolean;
  readonly text: string;
  readonly blocked: boolean;
  readonly failClosed: boolean;
  readonly provider: string | null;
  readonly findings: readonly DlpFinding[];
  readonly reason: string | null;
}

/**
 * GoF Strategy + Pipes-and-Filters facade executing `dlp-sanitizer@0.1` (`scan-payload` / `redact-payload`)
 * with fail-closed behavior on external stage failure and built-in regex fallback when zero providers exist.
 */
export class DlpSanitizerPipeline {
  readonly #port: DlpSanitizerPort;

  constructor(port: DlpSanitizerPort = BUILTIN_REGEX_DLP_PORT) {
    this.#port = port;
  }

  async scan(
    text: string,
    options: { readonly direction?: DlpDirection | undefined; readonly channel?: string | undefined } = {},
  ): Promise<SpiPipelineOutcome<DlpScanPayloadResult>> {
    try {
      return await this.#port.scanPayload({
        text,
        direction: options.direction ?? 'egress',
        channel: options.channel ?? 'crew',
      });
    } catch (err) {
      const reason = `DLP scan pipeline failed closed: ${err instanceof Error ? err.message : String(err)}`;
      return {
        ok: true,
        contract: 'dlp-sanitizer@0.1',
        tier: 'fallback',
        shortCircuited: true,
        failClosed: true,
        stages: [],
        verdict: {
          decision: 'deny',
          clean: false,
          findings: [],
          findingCount: 0,
          reason,
          provider: null,
          failClosed: true,
        },
      };
    }
  }

  async redact(
    text: string,
    options: {
      readonly direction?: DlpDirection | undefined;
      readonly channel?: string | undefined;
      readonly replacement?: string | undefined;
    } = {},
  ): Promise<DlpSanitizeTextOutcome> {
    try {
      const outcome = await this.#port.redactPayload({
        text,
        replacement: options.replacement ?? '[REDACTED]',
        direction: options.direction ?? 'egress',
        channel: options.channel ?? 'crew',
      });
      if (!outcome.ok || outcome.verdict.error) {
        return {
          ok: false,
          text: '',
          blocked: true,
          failClosed: true,
          provider: outcome.verdict.provider ?? null,
          findings: outcome.verdict.findings,
          reason: outcome.verdict.error ?? 'DLP redaction pipeline failed closed',
        };
      }
      return {
        ok: true,
        text: outcome.verdict.redactedText ?? text,
        blocked: false,
        failClosed: Boolean(outcome.failClosed),
        provider: outcome.verdict.provider ?? null,
        findings: outcome.verdict.findings,
        reason: null,
      };
    } catch (err) {
      return {
        ok: false,
        text: '',
        blocked: true,
        failClosed: true,
        provider: null,
        findings: [],
        reason: `DLP redaction pipeline failed closed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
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

const NON_DLP_GATES: readonly AdmissionGate[] = [
  strictBrowserCoreGate,
  designFloorGate,
  docsParityGate,
];

const ADMISSION_GATES: readonly AdmissionGate[] = [
  hygieneGate,
  ...NON_DLP_GATES,
];

export interface HandoffAdmissionOptions {
  readonly bus?: CrewEventBus | undefined;
  readonly dlq?: DelegationDeadLetterChannel | undefined;
  readonly dlpPort?: DlpSanitizerPort | undefined;
}

/** GoF Chain of Responsibility validating handoff artifacts before advancing a routing slip. */
export class HandoffAdmissionPipeline {
  readonly #bus: CrewEventBus | undefined;
  readonly #dlq: DelegationDeadLetterChannel | undefined;
  readonly #dlpPort: DlpSanitizerPort;

  constructor(options: HandoffAdmissionOptions = {}) {
    this.#bus = options.bus;
    this.#dlq = options.dlq;
    this.#dlpPort = options.dlpPort ?? BUILTIN_REGEX_DLP_PORT;
  }

  audit(input: HandoffAuditInput): HandoffAuditResult {
    const issues: AuditIssue[] = [];
    const hygiene: HygieneFinding[] = [];
    const checkedGates: string[] = [];

    for (const gate of ADMISSION_GATES) {
      checkedGates.push(gate.name);
      gate.evaluate(input, issues, hygiene);
    }

    return this.finalizeAudit(input, issues, hygiene, checkedGates);
  }

  async auditWithDlp(input: HandoffAuditInput, overridePort?: DlpSanitizerPort): Promise<HandoffAuditResult> {
    const issues: AuditIssue[] = [];
    const hygiene: HygieneFinding[] = [];
    const checkedGates: string[] = ['dlp-sanitizer@0.1'];

    const pipeline = new DlpSanitizerPipeline(overridePort ?? this.#dlpPort);
    const dlpOutcome = await pipeline.scan(input.content, {
      direction: 'egress',
      channel: `handoff:${input.role}`,
    });

    for (const finding of dlpOutcome.verdict.findings) {
      hygiene.push({
        rule: finding.ruleId,
        source: finding.path ?? `handoff:${input.role}`,
        excerpt: finding.matchPreview ?? '***',
      });
      issues.push({
        code: `HYGIENE_${finding.ruleId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`,
        severity: 'error',
        gate: 'dlp-sanitizer@0.1',
        message:
          finding.message ??
          `DLP finding (${finding.ruleId}) detected in ${input.role} handoff (${finding.matchPreview ?? '***'}).`,
      });
    }

    if (dlpOutcome.verdict.decision === 'deny' && dlpOutcome.verdict.findings.length === 0) {
      issues.push({
        code: dlpOutcome.verdict.failClosed ? 'DLP_FAIL_CLOSED' : 'DLP_DENIED',
        severity: 'error',
        gate: 'dlp-sanitizer@0.1',
        message: dlpOutcome.verdict.reason ?? 'DLP sanitizer pipeline denied handoff payload.',
      });
    } else if (dlpOutcome.verdict.decision === 'ask') {
      issues.push({
        code: 'DLP_ESCALATED',
        severity: 'warning',
        gate: 'dlp-sanitizer@0.1',
        message: dlpOutcome.verdict.reason ?? 'DLP sanitizer escalated handoff payload for review.',
      });
    }

    for (const gate of NON_DLP_GATES) {
      checkedGates.push(gate.name);
      gate.evaluate(input, issues, hygiene);
    }

    return this.finalizeAudit(input, issues, hygiene, checkedGates);
  }

  private finalizeAudit(
    input: HandoffAuditInput,
    issues: AuditIssue[],
    hygiene: HygieneFinding[],
    checkedGates: string[],
  ): HandoffAuditResult {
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
