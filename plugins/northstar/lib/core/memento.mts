// GoF Memento pattern for immutable RoadmapRegistry snapshots, diffing, and rollback.
// 100% browser-native using structuredClone.

import type { RegistryMemento, RoadmapRegistry } from './types.mts';

let mementoSeq = 0;

export function createRegistryMemento(registry: RoadmapRegistry, label = 'snapshot'): RegistryMemento {
  mementoSeq += 1;
  return Object.freeze({
    id: `mem-${mementoSeq}`,
    createdAt: new Date().toISOString(),
    label,
    snapshot: structuredClone(registry),
  });
}

export interface MementoDiff {
  readonly addedIds: string[];
  readonly removedIds: string[];
  readonly changedIds: string[];
}

export function diffMementos(before: RegistryMemento, after: RegistryMemento): MementoDiff {
  const beforeMap = new Map(before.snapshot.steps.map((s) => [s.id, s]));
  const afterMap = new Map(after.snapshot.steps.map((s) => [s.id, s]));
  const addedIds: string[] = [];
  const removedIds: string[] = [];
  const changedIds: string[] = [];

  for (const [id, step] of afterMap) {
    const prev = beforeMap.get(id);
    if (!prev) {
      addedIds.push(id);
    } else if (JSON.stringify(prev) !== JSON.stringify(step)) {
      changedIds.push(id);
    }
  }
  for (const id of beforeMap.keys()) {
    if (!afterMap.has(id)) removedIds.push(id);
  }
  return { addedIds, removedIds, changedIds };
}

/** GoF Caretaker managing an ordered undo/audit stack of RegistryMementos. */
export class RegistryHistoryCaretaker {
  readonly #history: RegistryMemento[] = [];
  readonly #maxSize: number;

  constructor(maxSize = 25) {
    this.#maxSize = maxSize;
  }

  capture(registry: RoadmapRegistry, label = 'snapshot'): RegistryMemento {
    const memento = createRegistryMemento(registry, label);
    this.#history.push(memento);
    if (this.#history.length > this.#maxSize) {
      this.#history.shift();
    }
    return memento;
  }

  latest(): RegistryMemento | undefined {
    return this.#history[this.#history.length - 1];
  }

  all(): readonly RegistryMemento[] {
    return this.#history;
  }

  restore(mementoId: string): RoadmapRegistry | null {
    const found = this.#history.find((m) => m.id === mementoId);
    return found ? structuredClone(found.snapshot) : null;
  }
}
