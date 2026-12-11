// GoF Observer + EIP Wire Tap implemented on browser-native EventTarget.
// Works identically in every modern browser, Cloudflare Worker, and Node 24+.

import type { DomainEventMap } from './types.mts';

export interface WireTapRecord<K extends keyof DomainEventMap = keyof DomainEventMap> {
  readonly type: K;
  readonly timestamp: string;
  readonly detail: DomainEventMap[K];
}

export type DomainEventListener<K extends keyof DomainEventMap> = (detail: DomainEventMap[K]) => void;

/**
 * Browser-native EventTarget-backed Observer bus shared by backend pipelines and
 * frontend React/DOM organisms.
 */
export class DomainEventBus {
  readonly #target = new EventTarget();
  readonly #wireTaps = new Set<(record: WireTapRecord) => void>();

  emit<K extends keyof DomainEventMap>(type: K, detail: DomainEventMap[K]): void {
    const record: WireTapRecord<K> = {
      type,
      timestamp: new Date().toISOString(),
      detail,
    };
    for (const tap of this.#wireTaps) {
      tap(record);
    }
    this.#target.dispatchEvent(new CustomEvent<DomainEventMap[K]>(type, { detail }));
  }

  on<K extends keyof DomainEventMap>(type: K, listener: DomainEventListener<K>): () => void {
    const wrapped: EventListener = (evt) => {
      const custom = evt as CustomEvent<DomainEventMap[K]>;
      listener(custom.detail);
    };
    this.#target.addEventListener(type, wrapped);
    return () => this.#target.removeEventListener(type, wrapped);
  }

  /** EIP Wire Tap: non-intrusive read-only observer seeing all bus events. */
  attachWireTap(tap: (record: WireTapRecord) => void): () => void {
    this.#wireTaps.add(tap);
    return () => {
      this.#wireTaps.delete(tap);
    };
  }
}

/** EIP Wire Tap collector recording structured audit traces without mutating bus state. */
export class AuditWireTap {
  readonly #records: WireTapRecord[] = [];
  readonly #detach: () => void;

  constructor(bus: DomainEventBus) {
    this.#detach = bus.attachWireTap((rec) => {
      this.#records.push(rec);
    });
  }

  records(): readonly WireTapRecord[] {
    return this.#records;
  }

  dispose(): void {
    this.#detach();
  }
}
