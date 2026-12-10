// What one session may do to another. This version carries the rules only: no
// action here sends anything. A later version adds transports (a way to reach
// a session) and registers them against these tiers.

import type { Role } from './model'

/** `jump` changes the person's own terminal; `answer` and `dispatch` type into another session. */
export type ActionTier = 'jump' | 'answer' | 'dispatch'

/**
 * `parent`: the id of the scope above the actor's own.
 * `reportsTo`: for a session whose own scope has no coordinator, the id of the
 * nearest scope above it that has one.
 */
export type Actor = { role: Role; scope?: string; parent?: string; reportsTo?: string }

/**
 * Whether `actor` may use `tier` on `target`.
 * - jump: always; it reaches no other session.
 * - answer: the person answers through any session.
 * - dispatch: only a scope's coordinator. It reaches the lanes of its own
 *   scope, the coordinators of the scopes directly beneath it, and a session in
 *   a scope beneath it when no scope between them has a coordinator. It never
 *   reaches past a coordinator to that coordinator's lanes.
 */
export function mayAct(tier: ActionTier, actor: Actor, target: Actor): boolean {
  if (tier !== 'dispatch') return true
  if (actor.role !== 'coordinator' || actor.scope === undefined) return false
  if (target.role === 'lane') return target.scope === actor.scope
  // A session in an uncoordinated scope answers to the nearest coordinator above it.
  if (target.role === 'free') return target.reportsTo !== undefined && target.reportsTo === actor.scope
  return target.role === 'coordinator' && target.parent === actor.scope
}

/** A way to reach a session. None is registered in this version. */
export type Transport = {
  name: string
  tiers: ActionTier[]
  canReach: (target: { kind: string; hasPane: boolean }) => boolean
}

export const TRANSPORTS: Transport[] = []
