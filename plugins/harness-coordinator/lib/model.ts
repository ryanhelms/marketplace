// The data types live in the plugin's contract (types/index.d.ts), which must
// stand alone. This module passes them on and adds what needs code.

import { isSafePattern } from './config'

import type { Policy } from '../types'

export type { Decline, Lease, Member, NoticeEvent, Policy, PresenceEntry, Role, Scope, Snapshot, Spawned } from '../types'

export const DEFAULT_POLICY: Policy = { mode: 'suggest', minSessions: 3, candidates: [], spawn: 'ask' }

export function matches(patterns: string[], text: string): boolean {
  for (const pattern of patterns) {
    // A pattern that could stall every session that reads the snapshot matches nothing.
    if (!isSafePattern(pattern)) continue
    try {
      if (new RegExp(pattern, 'i').test(text)) return true
    } catch {
      // A bad pattern matches nothing.
    }
  }
  return false
}
