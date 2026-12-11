// GoF Observer (CrewEventBus) + EIP Audit Wire Tap — 100% browser-native strict TS.

import type { CrewDomainEvent } from './types.mts';

export type CrewEventListener = (event: CrewDomainEvent) => void;

export class CrewEventBus {
  readonly #listeners = new Set<CrewEventListener>();
  #seq = 0;

  subscribe(listener: CrewEventListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  emit(
    type: CrewDomainEvent['type'],
    correlationId: string,
    summary: string,
    meta?: Readonly<Record<string, unknown>>,
  ): CrewDomainEvent {
    this.#seq += 1;
    const event: CrewDomainEvent = Object.freeze({
      id: `evt-${this.#seq}`,
      timestamp: new Date().toISOString(),
      type,
      correlationId,
      summary,
      ...(meta !== undefined ? { meta } : {}),
    });
    for (const listener of this.#listeners) {
      listener(event);
    }
    return event;
  }
}

/** EIP Wire Tap: passive bounded ring buffer inspecting all domain events without mutating flows. */
export class AuditWireTap {
  readonly #events: CrewDomainEvent[] = [];
  readonly #maxEvents: number;
  readonly #unsubscribe: () => void;

  constructor(bus: CrewEventBus, maxEvents = 100) {
    this.#maxEvents = Math.max(1, maxEvents);
    this.#unsubscribe = bus.subscribe((event) => {
      this.#events.push(event);
      if (this.#events.length > this.#maxEvents) {
        this.#events.shift();
      }
    });
  }

  entries(): readonly CrewDomainEvent[] {
    return [...this.#events];
  }

  clear(): void {
    this.#events.length = 0;
  }

  dispose(): void {
    this.#unsubscribe();
  }
}
