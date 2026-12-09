// Who coordinates each scope, and what this session should do about it. Pure:
// the caller reads the leases and the snapshot, and carries out the decision.

import { parentsOf } from './hierarchy'
import { matches, type Decline, type Lease, type Member, type Role, type Scope, type Snapshot, type Spawned } from './model'
import { parseLease } from './state'
import { cleanScope } from './validate'

export type Coordinator = { key: string; name: string; how: 'declared' | 'lease' }

export type Assignment = {
  roles: Map<string, Role>
  coordinators: Map<string, Coordinator>
  /** Scopes that should have a coordinator and have none. */
  vacant: Set<string>
  /** Each scope's parent scope, by id. */
  parents: Map<string, string>
  /** For a scope, the coordinator of its nearest ancestor that has one. Absent: it answers to the person. */
  reportsTo: Map<string, Coordinator>
}

export const TASK_ID = /\b[A-Za-z][A-Za-z0-9]+-\d+\b/

/**
 * How well a session suits coordinating its scope. 2 or more is eligible.
 * A session at the scope's root that carries no task id suits it; one doing
 * task work (a task id in its name, or a folder below the root) does not.
 */
export function score(member: Member, scope: Scope): number {
  let points = 0
  if (matches(patterns(scope.policy?.candidates), member.name)) points += 3
  if (member.kind === 'claude') points += 1
  if (scope.root && member.cwd === scope.root) points += 2
  if (scope.root && member.cwd !== scope.root) points -= 1
  if (TASK_ID.test(member.name)) points -= 2
  return points
}

function older(a: Member, b: Member): number {
  return (a.startedAt || Infinity) - (b.startedAt || Infinity) || a.key.localeCompare(b.key)
}

/** How long a "not now" keeps the offer away from the session that gave it. */
export const DECLINE_MS = 30 * 60_000

/**
 * The keys of the sessions that declined a scope and whose answer still holds.
 * `now` absent: every listed answer holds.
 */
export function declinedFor(scopeId: string, declines: readonly Decline[] | undefined, now?: number): Set<string> {
  const out = new Set<string>()
  for (const item of Array.isArray(declines) ? declines : []) {
    if (item?.scope !== scopeId || typeof item.key !== 'string') continue
    if (now === undefined || (Number.isFinite(item.until) && item.until > now)) out.add(item.key)
  }
  return out
}

/**
 * The session that should take a vacant scope: the best score, then the oldest.
 * `declined`: sessions that answered "not now" lately. They are passed over, so
 * the offer reaches the next best one.
 */
export function bestCandidate(members: Member[], scope: Scope, declined?: ReadonlySet<string>): Member | undefined {
  return members
    .filter(member => !declined?.has(member.key))
    .map(member => ({ member, points: score(member, scope) }))
    .filter(item => item.points >= 2)
    .sort((a, b) => b.points - a.points || older(a.member, b.member))[0]?.member
}

export function membersOf(snapshot: Snapshot, scopeId: string): Member[] {
  return sessionsOf(snapshot).filter(member => member.scope === scopeId)
}

// A snapshot read from a file has been checked (lib/validate.ts). These read one
// from anywhere, so that a scope with no policy or a session with no key cannot
// stop the role decision: such a session is left out, such a scope is repaired.

function patterns(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function sessionsOf(snapshot: Snapshot): Member[] {
  const list: unknown = snapshot?.sessions
  if (!Array.isArray(list)) return []
  return list.filter((member): member is Member => typeof member?.key === 'string')
}

function isWhole(scope: Scope): boolean {
  return (
    typeof scope?.id === 'string' &&
    typeof scope.name === 'string' &&
    typeof scope.root === 'string' &&
    typeof scope.policy === 'object' &&
    scope.policy !== null &&
    Array.isArray(scope.policy.candidates) &&
    Array.isArray(scope.declared) &&
    (scope.children === undefined || Array.isArray(scope.children))
  )
}

/** The scopes as they are when well formed; a scope that lacks a field is filled in, one with no id is left out. */
function scopesOf(snapshot: Snapshot): Scope[] {
  const list: unknown = snapshot?.scopes
  if (!Array.isArray(list)) return []
  const out: Scope[] = []
  for (const item of list as Scope[]) {
    const scope = isWhole(item) ? item : cleanScope(item)
    if (scope) out.push(scope)
  }
  return out
}

/**
 * A lease is live while its holder still runs. The heartbeat is not the test:
 * a session busy in a long turn may not write one, and is still there.
 */
export function isLive(lease: Lease, snapshot: Snapshot): boolean {
  return sessionsOf(snapshot).some(member => member.key === lease.key)
}

export function assign(snapshot: Snapshot, leases: Lease[]): Assignment {
  const roles = new Map<string, Role>()
  const coordinators = new Map<string, Coordinator>()
  const vacant = new Set<string>()
  const scopes = scopesOf(snapshot)
  const sessions = sessionsOf(snapshot)
  for (const scope of scopes) {
    const members = membersOf(snapshot, scope.id)
    // A coordinator the scope's config declares wins: no rival is elected.
    const declared = members.filter(member => matches(patterns(scope.declared), member.name)).sort(older)[0]
    const lease = leases.find(item => item.scope === scope.id && isLive(item, snapshot))
    const holder = lease && members.find(member => member.key === lease.key)
    const coordinator: Coordinator | undefined = declared
      ? { key: declared.key, name: declared.name, how: 'declared' }
      : holder
        ? { key: holder.key, name: holder.name, how: 'lease' }
        : undefined
    if (coordinator) coordinators.set(scope.id, coordinator)
    for (const member of members) {
      roles.set(member.key, !coordinator ? 'free' : member.key === coordinator.key ? 'coordinator' : 'lane')
    }
  }
  for (const member of sessions) if (!roles.has(member.key)) roles.set(member.key, 'free')

  const parents = parentsOf(scopes)
  const reportsTo = new Map<string, Coordinator>()
  for (const scope of scopes) {
    for (let at = parents.get(scope.id); at !== undefined; at = parents.get(at)) {
      const above = coordinators.get(at)
      if (above) {
        reportsTo.set(scope.id, above)
        break
      }
    }
    // A scope needs a coordinator once it has enough sessions of its own, or
    // two coordinators beneath it that nobody coordinates.
    if (coordinators.has(scope.id) || scope.policy.mode === 'off') continue
    const coordinatedChildren = scopes.filter(
      child => parents.get(child.id) === scope.id && coordinators.has(child.id),
    ).length
    if (membersOf(snapshot, scope.id).length >= scope.policy.minSessions || coordinatedChildren >= 2) vacant.add(scope.id)
  }
  return { roles, coordinators, vacant, parents, reportsTo }
}

export type Decision =
  /** Nothing to do. */
  | { kind: 'none' }
  /** This session coordinates the scope: keep its lease fresh. */
  | { kind: 'hold'; scope: Scope }
  /** Take the scope now. `replaces`: a dead holder's lease to remove first. */
  | { kind: 'claim'; scope: Scope; replaces?: Lease }
  /** Ask the person whether this session should take the scope. */
  | { kind: 'offer'; scope: Scope; replaces?: Lease }

/**
 * What this session should do about its own scope. A session acts on no other.
 *
 * `options.declines`: "not now" answers beside those the snapshot carries (this
 * session's own, which the snapshot shows only after the next scan).
 * `options.now`: the time to judge them at; absent, every one holds.
 */
export function decide(
  selfKey: string,
  snapshot: Snapshot,
  leases: Lease[],
  options?: { now?: number; declines?: readonly Decline[] },
): Decision {
  const self = sessionsOf(snapshot).find(member => member.key === selfKey)
  const scope = scopesOf(snapshot).find(item => item.id === self?.scope)
  if (!self || !scope) return { kind: 'none' }
  const { coordinators, vacant } = assign(snapshot, leases)
  const coordinator = coordinators.get(scope.id)
  if (coordinator) return coordinator.key === selfKey ? { kind: 'hold', scope } : { kind: 'none' }
  // spawn part: a coordinator the plugin started for this scope takes it at once, in `suggest`
  // too: the person asked for that session. It wins over the older session. `off` still holds.
  const started = scope.policy.mode === 'off' ? undefined : startedCoordinator(snapshot, scope)
  if (started) return started.key === selfKey ? { kind: 'claim', scope, replaces: leases.find(item => item.scope === scope.id) } : { kind: 'none' }
  if (!vacant.has(scope.id)) return { kind: 'none' }
  const declines = [...(Array.isArray(snapshot.declines) ? snapshot.declines : []), ...(options?.declines ?? [])]
  if (bestCandidate(membersOf(snapshot, scope.id), scope, declinedFor(scope.id, declines, options?.now))?.key !== selfKey) return { kind: 'none' }
  const replaces = leases.find(item => item.scope === scope.id)
  return { kind: scope.policy.mode === 'auto' ? 'claim' : 'offer', scope, replaces }
}

// ---- spawn part: a coordinator the plugin started ---------------------------------

/** Whether `member` is the session a `spawns/` record names: by its background id, or by its name or tmux session. */
export function isSpawnedSession(record: Spawned, member: Member): boolean {
  if (record.bgId && member.bgId === record.bgId) return true
  return record.name !== undefined && (member.name === record.name || member.pane?.session === record.name)
}

/**
 * The running session the plugin started as this scope's coordinator, if any: named by the
 * scope's record in the snapshot, which did not fail, and placed in this scope.
 */
export function startedCoordinator(snapshot: Snapshot, scope: Scope): Member | undefined {
  const records = Array.isArray(snapshot?.spawns) ? snapshot.spawns : []
  const record = records.find(item => item?.scope === scope.id && !item.failed)
  if (!record) return undefined
  return membersOf(snapshot, scope.id).find(member => isSpawnedSession(record, member))
}

export function leaseFor(scope: Scope, self: Member, now: number): Lease {
  return { scope: scope.id, key: self.key, name: self.name, pid: self.pid, startedAt: self.startedAt, heartbeat: now }
}

/**
 * What the lease file holds now, against the lease a decision saw as dead:
 * `same`: that lease, untouched. `renewed`: the same holder has written since,
 * so it is running. `other`: another session's lease. `unreadable`: text that
 * is no lease. `missing`: no file.
 */
export type LeaseOnFile = 'same' | 'renewed' | 'other' | 'unreadable' | 'missing'

export function leaseOnFile(text: string | undefined, replaces: Lease | undefined): LeaseOnFile {
  if (!text) return 'missing'
  const lease = parseLease(text)
  if (!lease) return 'unreadable'
  if (!replaces || lease.key !== replaces.key || lease.scope !== replaces.scope) return 'other'
  return lease.heartbeat > replaces.heartbeat ? 'renewed' : 'same'
}

/**
 * Whether a claim may remove the lease file before it writes its own. Only
 * when the file still holds the lease the decision saw as dead: the same
 * session, the same scope, and no heartbeat written since. Between the
 * decision and the removal another session may have replaced the dead lease
 * with its own live one, and that one must stay.
 */
export function mayRemoveLease(text: string | undefined, replaces: Lease | undefined): boolean {
  return leaseOnFile(text, replaces) === 'same'
}

/**
 * What a coordinator does with its lease file when it renews, given the file's
 * text as read with the version the write will be conditional on:
 * `renew`: the file is this session's lease, or there is none: write, on that
 * version. `lost`: another session's lease is there: write nothing, and stop
 * acting as the coordinator. `leave`: text that is no lease: write nothing, the
 * scanning session removes such a file once it is a minute old.
 */
export function renewal(text: string | undefined, selfKey: string, scopeId: string): { kind: 'renew' } | { kind: 'lost'; to: Lease } | { kind: 'leave' } {
  if (!text) return { kind: 'renew' }
  const lease = parseLease(text)
  if (!lease) return { kind: 'leave' }
  return lease.key === selfKey && lease.scope === scopeId ? { kind: 'renew' } : { kind: 'lost', to: lease }
}

/** The leases with one scope's entry replaced by what its file holds now. `onFile` absent: the list as it is. */
export function withLease(leases: readonly Lease[], scopeId: string, onFile: Lease | undefined): Lease[] {
  return onFile ? [...leases.filter(item => item.scope !== scopeId), onFile] : [...leases]
}
