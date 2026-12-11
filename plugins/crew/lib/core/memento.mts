// GoF Memento Caretaker preserving immutable role handoff snapshots across multi-step slips.
// 100% browser-native strict TypeScript — zero Node imports.

import type { CrewEventBus } from './event-bus.mts';
import type { HandoffMemento, RoleId } from './types.mts';

export class HandoffCaretaker {
  readonly #stack: HandoffMemento[] = [];
  readonly #maxEntries: number;
  readonly #bus: CrewEventBus | undefined;

  constructor(options: { readonly maxEntries?: number | undefined; readonly bus?: CrewEventBus | undefined } = {}) {
    this.#maxEntries = Math.max(1, options.maxEntries ?? 30);
    this.#bus = options.bus;
  }

  capture(input: {
    readonly correlationId: string;
    readonly fromRole: RoleId;
    readonly toRole?: RoleId | null | undefined;
    readonly summary: string;
    readonly artifacts: Readonly<Record<string, unknown>>;
  }): HandoffMemento {
    const memento: HandoffMemento = Object.freeze({
      id: `mem-${this.#stack.length + 1}-${Date.now()}`,
      correlationId: input.correlationId,
      createdAt: new Date().toISOString(),
      fromRole: input.fromRole,
      toRole: input.toRole ?? null,
      summary: input.summary,
      artifacts: Object.freeze({ ...input.artifacts }),
    });
    this.#stack.push(memento);
    if (this.#stack.length > this.#maxEntries) {
      this.#stack.shift();
    }
    this.#bus?.emit(
      'memento.captured',
      input.correlationId,
      `Captured ${input.fromRole}${input.toRole ? ` -> ${input.toRole}` : ''} handoff memento`,
      { mementoId: memento.id, fromRole: input.fromRole, toRole: input.toRole ?? null },
    );
    return memento;
  }

  latest(correlationId?: string): HandoffMemento | null {
    if (!correlationId) {
      return this.#stack[this.#stack.length - 1] ?? null;
    }
    for (let i = this.#stack.length - 1; i >= 0; i -= 1) {
      const entry = this.#stack[i];
      if (entry && entry.correlationId === correlationId) return entry;
    }
    return null;
  }

  undo(): HandoffMemento | null {
    return this.#stack.pop() ?? null;
  }

  list(correlationId?: string): readonly HandoffMemento[] {
    if (!correlationId) return [...this.#stack];
    return this.#stack.filter((m) => m.correlationId === correlationId);
  }
}
