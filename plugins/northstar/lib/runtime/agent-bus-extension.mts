// Native agent-bus SubprocessExtension worker (SubprocessProtocolVersion = 1).
// Attaches Northstar to agent-bus's ExtensionHost WITHOUT modifying agent-bus core,
// preserving agent-bus's strict transport-only boundary while gaining durable NATS
// JetStream checkpoints, pause kill-switches, secret scrubbing, and DLQ replay.

import type { Readable, Writable } from 'node:stream';
import { CORE_VERSION } from '../core/types.mts';
import type { WebhookRoutingDecision } from '../core/webhook-router.mts';

export const AGENT_BUS_SUBPROCESS_PROTOCOL_VERSION = 1 as const;

export interface AgentBusBackboneEvent {
  readonly seq?: number;
  readonly cursor?: string;
  readonly kind: string;
  readonly ts?: string;
  readonly source?: string;
  readonly envelope?: {
    readonly id?: string;
    readonly from?: string;
    readonly room?: string;
    readonly marker?: string;
    readonly subject?: string;
    readonly body?: string;
    readonly via?: readonly string[];
    readonly fields?: Record<string, unknown>;
  };
  readonly data?: Record<string, unknown>;
}

export interface AgentBusInboundItem {
  readonly id: string;
  readonly kind: string;
  readonly sender_kind: string;
  readonly cursor_key?: string;
  readonly cursor?: string;
  readonly envelope: {
    readonly id: string;
    readonly from: string;
    readonly to: readonly string[];
    readonly room: string;
    readonly marker: string;
    readonly subject: string;
    readonly body: string;
    readonly via: readonly string[];
    readonly fields?: Record<string, unknown>;
  };
}

export interface ExtensionWorkerOptions {
  readonly extensionName?: string | undefined;
  readonly onBackboneEvent?: ((event: AgentBusBackboneEvent) => Promise<void> | void) | undefined;
}

/**
 * GoF Adapter + EIP Channel Adapter implementing agent-bus's JSON-RPC 2.0 v1
 * SubprocessExtension protocol (`initialize`, `event`, `eventBatch`, `pollInbound`,
 * `ackInbound`, `nackInbound`, `health`, `shutdown`).
 */
export class AgentBusSubprocessWorker {
  #extensionName: string;
  #mode = 'bridge';
  #backbone = 'nats';
  #initialized = false;
  #deliveredCount = 0;
  #ackedCount = 0;
  #nackedCount = 0;
  readonly #inboundQueue: AgentBusInboundItem[] = [];
  readonly #onBackboneEvent: ((event: AgentBusBackboneEvent) => Promise<void> | void) | undefined;

  constructor(options: ExtensionWorkerOptions = {}) {
    this.#extensionName = options.extensionName ?? 'northstar-bridge';
    this.#onBackboneEvent = options.onBackboneEvent;
  }

  /**
   * Translates an accepted Northstar WebhookRoutingDecision targeting `agent-bus-room`
   * into a canonical agent-bus InboundItem queued for `pollInbound` (or async push).
   */
  enqueueWebhookDecision(decision: WebhookRoutingDecision): AgentBusInboundItem[] {
    if (!decision.accepted) return [];
    const created: AgentBusInboundItem[] = [];
    for (const dispatch of decision.dispatches) {
      if (dispatch.target !== 'agent-bus-room' && dispatch.target !== 'tri-agent-swarm') continue;
      const room = dispatch.agentBusRoom ?? `roadmap-${dispatch.repo.split('/').pop() ?? 'repo'}`;
      const id = `ns-${decision.envelope.correlationId}-${dispatch.target}`;
      const item: AgentBusInboundItem = {
        id,
        kind: 'post',
        sender_kind: 'extension',
        cursor_key: `github:${dispatch.repo}`,
        cursor: decision.envelope.correlationId,
        envelope: {
          id,
          from: this.#extensionName,
          to: [`room:${room}`],
          room,
          marker: dispatch.target === 'tri-agent-swarm' ? 'NORTHSTAR-SWARM' : 'NORTHSTAR-EVENT',
          subject: `[Northstar] ${decision.ruleMatched} on ${dispatch.repo}`,
          body: [
            `Rule: ${decision.ruleMatched}`,
            `Target: ${dispatch.target} (priority=${dispatch.priority}, autonomy=${dispatch.autonomyMode})`,
            `Reason: ${dispatch.reason}`,
            dispatch.focusPrompt ? `Focus: ${dispatch.focusPrompt}` : null,
          ]
            .filter((l): l is string => l !== null)
            .join('\n'),
          via: [this.#extensionName],
          fields: {
            repo: dispatch.repo,
            rule: decision.ruleMatched,
            target: dispatch.target,
            priority: dispatch.priority,
            autonomy_mode: dispatch.autonomyMode,
            step_id: dispatch.stepId ?? null,
          },
        },
      };
      this.#inboundQueue.push(item);
      created.push(item);
    }
    return created;
  }

  async handleMessage(msg: {
    readonly jsonrpc?: string;
    readonly id?: number | string | null;
    readonly method?: string;
    readonly params?: Record<string, unknown>;
  }): Promise<Record<string, unknown> | null> {
    const { id, method, params = {} } = msg;

    // Notifications from agent-bus (no id -> no reply)
    if (id === undefined || id === null) {
      if (method === 'ackInbound') {
        const ids = Array.isArray(params.ids) ? params.ids : [];
        this.#ackedCount += ids.length;
      } else if (method === 'nackInbound') {
        this.#nackedCount += 1;
      }
      return null;
    }

    const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result });
    const err = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

    if (method === 'initialize') {
      const proto = params.protocol_version;
      if (proto !== undefined && proto !== AGENT_BUS_SUBPROCESS_PROTOCOL_VERSION) {
        return err(-32602, `Unsupported protocol_version: ${String(proto)}`);
      }
      if (typeof params.extension === 'string' && params.extension) this.#extensionName = params.extension;
      if (typeof params.mode === 'string' && params.mode) this.#mode = params.mode;
      if (typeof params.backbone === 'string' && params.backbone) this.#backbone = params.backbone;
      this.#initialized = true;
      return ok({
        protocol_version: AGENT_BUS_SUBPROCESS_PROTOCOL_VERSION,
        capabilities: {
          replicate: true,
          ingest: true,
          rooms: true,
          tap: true,
          ui_enhance: false,
        },
        batch: true,
        poll_inbound: true,
      });
    }

    if (method === 'event') {
      const ev = params.event as AgentBusBackboneEvent | undefined;
      if (ev && this.#onBackboneEvent) await this.#onBackboneEvent(ev);
      this.#deliveredCount += 1;
      return ok({ delivered: true, extension: this.#extensionName });
    }

    if (method === 'eventBatch') {
      const events = Array.isArray(params.events) ? (params.events as AgentBusBackboneEvent[]) : [];
      for (const ev of events) {
        if (this.#onBackboneEvent) await this.#onBackboneEvent(ev);
        this.#deliveredCount += 1;
      }
      return ok({ delivered: events.length, extension: this.#extensionName });
    }

    if (method === 'pollInbound') {
      const items = this.#inboundQueue.splice(0, this.#inboundQueue.length);
      return ok({ items });
    }

    if (method === 'health') {
      return ok({
        ok: this.#initialized,
        version: CORE_VERSION,
        extension: this.#extensionName,
        mode: this.#mode,
        backbone: this.#backbone,
        delivered: this.#deliveredCount,
        queued_inbound: this.#inboundQueue.length,
        acked: this.#ackedCount,
        nacked: this.#nackedCount,
      });
    }

    if (method === 'shutdown') {
      this.#initialized = false;
      return ok({ ok: true });
    }

    return err(-32601, `Unknown extension RPC method: ${String(method)}`);
  }
}

export async function serveAgentBusExtension(
  stream: Readable = process.stdin,
  output: Writable = process.stdout,
  options: ExtensionWorkerOptions = {},
): Promise<AgentBusSubprocessWorker> {
  const worker = new AgentBusSubprocessWorker(options);
  let buffer = Buffer.alloc(0);

  for await (const chunk of stream) {
    const piece = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    buffer = Buffer.concat([buffer, piece]);
    for (;;) {
      const nl = buffer.indexOf(0x0a);
      if (nl < 0) break;
      const line = buffer.subarray(0, nl).toString('utf8').trim();
      buffer = buffer.subarray(nl + 1);
      if (!line) continue;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(line) as Record<string, unknown>;
      } catch {
        continue;
      }
      const reply = await worker.handleMessage(msg);
      if (reply) output.write(`${JSON.stringify(reply)}\n`);
      if (msg.method === 'shutdown') return worker;
    }
  }
  return worker;
}
