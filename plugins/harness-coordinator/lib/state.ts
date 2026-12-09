// The local state files: one snapshot written by the session that scans, and
// one lease per scope. Pure here: paths, parsing, and how a snapshot follows
// the one before it. No screen text is ever kept, only a hash of it.

import { displayNames, fingerprint, type AgentSession, type AgentState, type Settings } from './discover'
import type { Decline, Lease, Member, PresenceEntry, Scope, Snapshot, Spawned } from './model'
import { LIMITS, cleanLease, cleanMember, cleanSnapshot, parseJson, type OwnStatus } from './validate'

const TRAIL = 48

export function stateDir(home: string | undefined, xdgState: string | undefined): string | undefined {
  if (xdgState) return `${xdgState.replace(/\/+$/, '')}/harness-coordinator`
  return home ? `${home.replace(/\/+$/, '')}/.local/state/harness-coordinator` : undefined
}

export const snapshotPath = (dir: string) => `${dir}/snapshot.json`
export const registryDir = (dir: string) => `${dir}/registry`
/** The scan lock: the one session that scans (lib/lock.ts). */
export const lockPath = (dir: string) => `${dir}/scan-lock.json`
export const presenceDir = (dir: string) => `${dir}/presence`
/** One small file per session: what it says of itself, written by itself when that changes. */
export const statusDir = (dir: string) => `${dir}/status`
/** One small file per "not now" answer to a coordinator offer. */
export const declineDir = (dir: string) => `${dir}/declines`

/** A file name for a session key: each run of other characters made a dash. The same name a presence file has. */
export function keyFileName(key: string): string {
  return `${key.replace(/[^A-Za-z0-9]+/g, '-')}.json`
}

export const statusPath = (dir: string, key: string) => `${statusDir(dir)}/${keyFileName(key)}`

export function declinePath(dir: string, scopeId: string, key: string): string {
  return `${declineDir(dir)}/${fingerprint(scopeId).replace('-', 'n')}-${keyFileName(key)}`
}

/** A file name for a scope id: readable, and unique through the hash. */
export function leasePath(dir: string, scopeId: string): string {
  const slug = scopeId.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(-40)
  return `${registryDir(dir)}/${slug}-${fingerprint(scopeId).replace('-', 'n')}.json`
}

/** spawn part: one file per scope, written before an automatic start: its cooldown (lib/spawn.ts). */
export const spawnDir = (dir: string) => `${dir}/spawns`

export function spawnPath(dir: string, scopeId: string): string {
  const slug = scopeId.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(-40)
  return `${spawnDir(dir)}/${slug}-${fingerprint(scopeId).replace('-', 'n')}.json`
}

/**
 * Raised when a snapshot gains a field a reader depends on.
 * 2: each session's terminal device and program. 3: `confirmDispatch` in a scope's policy.
 * 4: snapshots read field by field (`cleanSnapshot`), with the rules for files written by other versions.
 * 5: the leases, presence records and "not now" answers the scanning session read, the
 * notice events with their speakers, and each session's `display` name.
 * 6: each presence record's permission `mode` and plugin `version`, which a board compares with its own.
 * 7: each session's `background` mark (`claude --bg`) and the path of its `log`, when reported.
 * 8: the coordinators the plugin started (`spawns`), which win their scope's role (lib/roles.ts).
 */
export const SNAPSHOT_SCHEMA = 8

// Sessions on different versions of the plugin share one snapshot file. The rule:
//
//   file on disk                  use it?                            overwrite it?
//   no file, or not a snapshot    no: scan                           yes
//   `version` 1, older `schema`   no: scan (it lacks fields)         yes
//   `version` 1, this `schema`    yes, while fresh                   yes
//   `version` 1, newer `schema`   yes, while fresh: the fields this  no
//                                 version knows, through
//                                 `cleanSnapshot`; the rest is not
//                                 read
//   another `version`             no: scan, for this session only    no
//
// "No" under overwrite holds while the newer writer may still be running. A
// file nobody has written for `abandonedMs` has no such writer, and may be
// replaced: without that, one newer session that has ended would leave every
// older session scanning for itself for ever.

/** Whether a snapshot's writer filled in everything this version reads. True for a newer writer too. */
export function isCurrent(snapshot: Snapshot): boolean {
  return (snapshot.schema ?? 1) >= SNAPSHOT_SCHEMA
}

/** Whether a newer version of the plugin wrote the snapshot. This version must not replace it. */
export function isNewer(snapshot: Snapshot): boolean {
  return (snapshot.schema ?? 1) > SNAPSHOT_SCHEMA
}

/** How long a file from a newer version stays protected after its last write. */
export function abandonedMs(intervalSeconds = 30): number {
  return Math.max(10 * 60_000, (Number.isFinite(intervalSeconds) ? intervalSeconds : 30) * 20_000)
}

/**
 * Whether this version may write over the snapshot file, given the file's
 * text. See the table above. `age`: the time now and, when known, when the
 * file was last written (`mtimeMs` from `$.fs.stat`); with it, a file from a
 * newer version that nobody has written for `abandonedMs` may be replaced.
 * Without `age`, such a file is never replaced.
 */
export function mayOverwrite(
  text: string | undefined,
  age?: { now: number; mtimeMs?: number; intervalSeconds?: number },
): boolean {
  const value = parseJson(text)
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return true
  const { version, schema, at } = value as Record<string, unknown>
  // No number for a version: not a snapshot of any version, so nothing to protect.
  if (typeof version !== 'number') return true
  const isAbandoned = (written: unknown) =>
    age !== undefined &&
    typeof written === 'number' &&
    Number.isFinite(written) &&
    Math.abs(age.now - written) >= abandonedMs(age.intervalSeconds)
  // Another version: its `at` cannot be trusted to mean a time, so only the file's own date counts.
  if (version !== 1) return isAbandoned(age?.mtimeMs)
  if (typeof schema === 'number' && schema > SNAPSHOT_SCHEMA) return isAbandoned(age?.mtimeMs ?? at)
  return true
}

/** How far ahead of this session's clock a snapshot's time may be and still count as written now. */
const CLOCK_SLACK_MS = 5000

/**
 * Whether the snapshot on file can be used in place of a scan: another session
 * wrote it, its writer knew every field this version reads, and it was written
 * less than two intervals ago. A snapshot dated later than now is not fresh:
 * after the clock is set back it would otherwise stay "fresh" for the length
 * of the jump, and no session would scan.
 */
export function isFresh(onFile: Snapshot | undefined, now: number, intervalSeconds: number, selfKey?: string): boolean {
  if (!onFile || !isCurrent(onFile) || onFile.by === selfKey) return false
  const age = now - onFile.at
  return age > -CLOCK_SLACK_MS && age < intervalSeconds * 2000
}

/** A snapshot older than this many intervals is not used by a session that does not scan: its writer has stopped. */
export const STALE_INTERVALS = 4

/**
 * The snapshot a session that does not scan this round goes by: the one on
 * file when its writer knew every field this version reads, else the one this
 * session last used (`seen`). Neither when both are older than
 * `STALE_INTERVALS` intervals or dated later than now.
 *
 * An older version of the plugin does not know the scan lock and may write the
 * file while another session holds the lock. Its snapshot lacks fields, so it
 * is not used: the session keeps the last good one until the lock holder
 * writes again, which it does at its next scan.
 */
export function usableSnapshot(
  onFile: Snapshot | undefined,
  seen: Snapshot | undefined,
  now: number,
  intervalSeconds: number,
): Snapshot | undefined {
  const isRecent = (snapshot: Snapshot | undefined): snapshot is Snapshot => {
    if (!snapshot || !isCurrent(snapshot)) return false
    const age = now - snapshot.at
    return age > -CLOCK_SLACK_MS && age < intervalSeconds * 1000 * STALE_INTERVALS
  }
  if (isRecent(onFile) && (!isRecent(seen) || onFile.at >= seen.at)) return onFile
  return isRecent(seen) ? seen : undefined
}

/** The snapshot in a file's text: checked field by field, so nothing in it can stop a reader. */
export function parseSnapshot(text: string | undefined): Snapshot | undefined {
  return cleanSnapshot(parseJson(text))
}

export function parseLease(text: string | undefined): Lease | undefined {
  return cleanLease(parseJson(text))
}

const LETTER: Record<AgentState, string> = { working: 'w', waiting: 'q', idle: 'i', unknown: 'u' }

/**
 * One session a scan found. `kept`: the scan could not look at it this time
 * (see `carryOver`), so its record from the last snapshot is kept as it is.
 */
export type Found = { session: AgentSession; screen?: string; scope?: Scope; kept?: Member; changedAt?: number }

/**
 * What a scan found, with what each session wrote about itself (its status
 * file) laid over it. `claude agents` was asked at `scanAt`, so it is the
 * later word and decides the state, except for a file written after `scanAt`.
 * Where the two agree, the file adds what it waits for and the time the state
 * began (`changedAt`), which a scan alone knows only to the interval.
 */
export function foldStatus(found: Found[], statuses: ReadonlyMap<string, OwnStatus>, scanAt: number): Found[] {
  return found.map(item => {
    const own = item.kept ? undefined : statuses.get(item.session.key)
    if (!own || !(own.at > 0)) return item
    if (own.at > scanAt) return { ...item, session: { ...item.session, state: own.state, detail: own.detail }, changedAt: own.at }
    if (own.state !== item.session.state) return item
    return { ...item, session: { ...item.session, detail: item.session.detail ?? own.detail }, changedAt: own.at }
  })
}

/**
 * A snapshot with the sessions' own later words laid over it, for a board to
 * show between two scans. A status older than the snapshot changes nothing.
 * The result is for display only: notices come from the snapshot on file.
 */
export function overlayStatus(snapshot: Snapshot, statuses: ReadonlyMap<string, OwnStatus>): Snapshot {
  let isChanged = false
  const sessions = snapshot.sessions.map(member => {
    const own = statuses.get(member.key)
    if (!own || own.at <= snapshot.at || (own.state === member.state && own.detail === member.detail)) return member
    isChanged = true
    const next: Member = { ...member, state: own.state, since: own.state === member.state ? member.since : own.at }
    if (own.detail) next.detail = own.detail
    else delete next.detail
    return next
  })
  return isChanged ? { ...snapshot, sessions } : snapshot
}

/** The sessions of a snapshot by key. Reads whatever it is given: a session with no usable key is left out. */
function byKey(snapshot: Snapshot | undefined): Map<string, Member> {
  const out = new Map<string, Member>()
  try {
    const list: unknown = snapshot?.sessions
    if (!Array.isArray(list)) return out
    for (const item of list.slice(0, LIMITS.examined)) {
      const member = cleanMember(item, { at: snapshot?.at })
      if (member && !out.has(member.key)) out.set(member.key, member)
    }
  } catch {
    // A snapshot that cannot be read carries no history on.
  }
  return out
}

/**
 * The snapshot of this scan, carrying each session's history on from the last one.
 *
 * `intervalSeconds`: when given, a scan that comes less than half an interval
 * after the last one does not add to `same`. `same` then counts scans spread
 * over time, and pressing "scan now" many times cannot make a busy agent look
 * stalled. Absent: every scan counts, as before.
 */
export function advance(
  previous: Snapshot | undefined,
  found: Found[],
  by: string,
  now: number,
  options?: { intervalSeconds?: number },
): Snapshot {
  const before = byKey(previous)
  const gap = typeof previous?.at === 'number' ? now - previous.at : Infinity
  const isCounted = options?.intervalSeconds === undefined || gap >= options.intervalSeconds * 500
  const scopes = new Map<string, Scope>()
  // A scan is bounded like a snapshot that is read: what is over the limit would be dropped by every reader.
  const sessions: Member[] = found.slice(0, LIMITS.sessions).map(({ session, screen, scope, kept, changedAt }) => {
    if (scope && (scopes.has(scope.id) || scopes.size < LIMITS.scopes)) scopes.set(scope.id, scope)
    else scope = undefined
    if (kept) return { ...kept, scope: scope?.id }
    const last = before.get(session.key)
    const print = screen === undefined ? undefined : fingerprint(screen)
    const isSame = last !== undefined && print !== undefined && last.print === print
    return {
      key: session.key,
      kind: session.kind,
      name: session.name,
      cwd: session.cwd,
      pid: session.pid,
      startedAt: session.startedAt,
      state: session.state,
      detail: session.detail,
      pane: session.pane,
      tty: session.tty,
      terminal: session.terminal,
      ...(session.background ? { background: true as const } : {}),
      ...(session.bgId ? { bgId: session.bgId } : {}),
      ...(session.model ? { model: session.model } : {}),
      ...(session.effort ? { effort: session.effort } : {}),
      scope: scope?.id,
      // The session's own time for the change, when it gave one that fits between the two scans.
      since:
        last && last.state === session.state
          ? Math.min(last.since, now)
          : changedAt !== undefined && changedAt <= now && changedAt >= (typeof previous?.at === 'number' ? previous.at : now)
            ? changedAt
            : now,
      trail: ((last?.trail ?? '') + (LETTER[session.state] ?? 'u')).slice(-TRAIL),
      print,
      same: isSame ? last.same + (isCounted ? 1 : 0) : 0,
    }
  })
  const names = displayNames(sessions)
  for (const member of sessions) member.display = names.get(member.key) ?? member.name
  return { version: 1, schema: SNAPSHOT_SCHEMA, at: now, by, sessions, scopes: [...scopes.values()] }
}

/** The snapshot with what the scanning session read from the state folder: every session takes these from here. */
export function withShared(snapshot: Snapshot, shared: { leases: Lease[]; presence: PresenceEntry[]; declines: Decline[]; spawns?: Spawned[] }): Snapshot {
  const running = new Set(snapshot.sessions.map(member => member.key))
  return {
    ...snapshot,
    leases: shared.leases.slice(0, LIMITS.scopes),
    // Presence counts only for a session that runs.
    presence: shared.presence.filter(item => running.has(item.key)).slice(0, LIMITS.presence),
    declines: shared.declines.filter(item => item.until > snapshot.at).slice(0, LIMITS.declines),
    spawns: (shared.spawns ?? []).slice(0, LIMITS.scopes),
  }
}

// ---- Files nobody owns any more --------------------------------------------

/** A presence, status or lease file is removed only when it is older than this. */
export const DEAD_FILE_MS = 10 * 60_000
/** A lease file that cannot be read is removed when it is older than this: it blocks its scope. */
export const BAD_LEASE_MS = 60_000
/** Good scans in a row that must not find a file's session before the file goes. */
export const SCANS_TO_PRUNE = 2
/** The most files one scan removes. */
export const PRUNE_LIMIT = 40

/** One file of the state folder, as the scanning session read it. */
export type StateFile = {
  path: string
  kind: 'presence' | 'status' | 'lease' | 'decline'
  /** The session the file belongs to; absent when its text is not what it should be. */
  key?: string
  /** The newest time known for it: what it says itself (`at`, a lease's heartbeat) or when it was written. 0: not known. */
  at: number
  /** A "not now" answer's end. */
  until?: number
}

/**
 * Which files the scanning session removes after this scan, and the count to
 * keep for the next one (`absent`: for a file, the good scans in a row that did
 * not find its session).
 *
 * - A presence, status or lease file goes when its session was not in the
 *   snapshot of `SCANS_TO_PRUNE` good scans in a row and the file is older than
 *   `DEAD_FILE_MS`. A scan whose source for that session failed is not a good
 *   scan: it counts nothing. A running session writes its files again long
 *   before they are that old.
 * - A file whose text cannot be read goes by the same rule, with its date
 *   alone; a lease file among them goes after `BAD_LEASE_MS` at once, since it
 *   blocks its scope for ever.
 * - A "not now" answer goes when it has ended.
 *
 * The caller removes a lease only through `mayRemoveLease`, on the version it read.
 */
export function prunable(input: {
  files: readonly StateFile[]
  snapshot: Snapshot
  failed: ScanFailures
  absent: Readonly<Record<string, number>> | undefined
  now: number
}): { remove: StateFile[]; absent: Record<string, number> } {
  const running = new Set(input.snapshot.sessions.map(member => member.key))
  const absent: Record<string, number> = {}
  const remove: StateFile[] = []
  for (const file of input.files) {
    const age = file.at > 0 && file.at <= input.now ? input.now - file.at : file.at > input.now ? 0 : Infinity
    if (file.kind === 'decline') {
      if (file.until !== undefined ? file.until <= input.now : age >= DEAD_FILE_MS) remove.push(file)
      continue
    }
    if (file.key === undefined && file.kind === 'lease') {
      if (age >= BAD_LEASE_MS) remove.push(file)
      continue
    }
    if (file.key !== undefined && running.has(file.key)) continue
    const isGoodScan = file.key === undefined || !input.failed[sourceOf(file.key)]
    const missed = count(input.absent?.[file.path]) + (isGoodScan ? 1 : 0)
    if (missed >= SCANS_TO_PRUNE && age >= DEAD_FILE_MS) remove.push(file)
    else if (missed > 0) absent[file.path] = missed
  }
  return { remove: remove.slice(0, PRUNE_LIMIT), absent }
}

// ---- A scan that partly failed ---------------------------------------------
//
// A scan asks three sources: `claude agents` for the Claude sessions, the
// process list for the other agents, and tmux for where each one runs. A
// source that fails says nothing; it does not say "there is none". Treating a
// failure as an empty answer drops every session, resets its history, and
// announces every waiting session again on the next good scan.

/** Which sources failed in this scan. Absent: it answered. */
export type ScanFailures = { claude?: boolean; processes?: boolean; tmux?: boolean }

/**
 * What the scanning session remembers between scans, beside the snapshot.
 * `misses`: for a session, the successful scans of its source in a row that
 * did not find it. `failures`: for a source, its failed scans in a row.
 */
export type ScanMemory = {
  misses: Record<string, number>
  failures: { claude: number; processes: number; tmux: number }
}

export const emptyScanMemory = (): ScanMemory => ({ misses: {}, failures: { claude: 0, processes: 0, tmux: 0 } })

/** A session leaves the snapshot when this many successful scans of its source in a row did not find it. */
export const MISSES_TO_DROP = 2
/** After this many failed scans of a source in a row, its sessions are no longer carried over. */
export const FAILED_SCANS_CARRIED = 20

/** The source that reports a session: `claude agents` for a key that starts `claude:`, the process list for the rest. */
export function sourceOf(key: string): 'claude' | 'processes' {
  return key.startsWith('claude:') ? 'claude' : 'processes'
}

function sessionOf(member: Member): AgentSession {
  return {
    key: member.key,
    kind: member.kind,
    name: member.name,
    cwd: member.cwd,
    pid: member.pid,
    startedAt: member.startedAt,
    state: member.state,
    detail: member.detail,
    pane: member.pane,
    tty: member.tty,
    terminal: member.terminal,
    source: sourceOf(member.key) === 'claude' ? 'claude-agents' : 'process',
    // A session carried over a failed scan keeps what it was known by.
    ...(member.background ? { background: true } : {}),
    ...(member.bgId ? { bgId: member.bgId } : {}),
    ...(member.model ? { model: member.model } : {}),
    ...(member.effort ? { effort: member.effort } : {}),
  }
}

/**
 * The list to advance with, after a scan in which some sources may have
 * failed. Call it between the scan and `advance`.
 *
 * - A session the scan found is passed on, and its miss count is cleared.
 * - A session of the last snapshot whose source failed is carried over
 *   unchanged (`kept`): it was not looked at, so it is neither found nor gone.
 * - A session whose source answered and did not list it is carried over once,
 *   and dropped when a second successful scan in a row does not list it
 *   either. One odd answer does not reset a session's history.
 * - When tmux or the process list failed, a found session that shows no pane
 *   keeps the pane, terminal device and terminal program it had: the scan
 *   could not see them. A process agent that had a pane is kept whole, since
 *   its state and name are read from that pane.
 * - A source that has failed `FAILED_SCANS_CARRIED` scans in a row is taken
 *   as gone, and its sessions are dropped.
 *
 * `memory` is the value this function returned last time; the caller keeps it
 * beside the snapshot. `carried` lists the keys that were not found and were
 * kept, for the caller to say so.
 */
export function carryOver(
  previous: Snapshot | undefined,
  found: Found[],
  failed: ScanFailures,
  memory: ScanMemory = emptyScanMemory(),
): { found: Found[]; memory: ScanMemory; carried: string[] } {
  const streak = (name: 'claude' | 'processes' | 'tmux') => (failed[name] ? count(memory.failures?.[name]) + 1 : 0)
  const failures = { claude: streak('claude'), processes: streak('processes'), tmux: streak('tmux') }
  const isBlind = (name: 'claude' | 'processes' | 'tmux') => failures[name] > 0 && failures[name] <= FAILED_SCANS_CARRIED
  const before = byKey(previous)
  const scopes = new Map<string, Scope>()
  for (const scope of Array.isArray(previous?.scopes) ? previous.scopes : []) {
    if (scope && typeof scope.id === 'string') scopes.set(scope.id, scope)
  }
  const keep = (member: Member): Found => ({ session: sessionOf(member), scope: scopes.get(member.scope ?? ''), kept: member })

  const misses: Record<string, number> = {}
  const carried: string[] = []
  const seen = new Set<string>()
  const out: Found[] = []
  for (const item of found) {
    if (item.kept) {
      out.push(item)
      seen.add(item.kept.key)
      continue
    }
    const key = item.session.key
    seen.add(key)
    const last = before.get(key)
    // With the process list read and no pane before, what the scan found is as good as what was known.
    const cannotPlace =
      last !== undefined && !item.session.pane && (isBlind('processes') || (isBlind('tmux') && last.pane !== undefined))
    if (!cannotPlace) out.push(item)
    else if (sourceOf(key) === 'processes' && last.pane) out.push(keep(last))
    else out.push({ ...item, session: { ...item.session, pane: last.pane, tty: last.tty, terminal: last.terminal } })
  }
  for (const [key, member] of before) {
    if (seen.has(key)) continue
    const source = sourceOf(key)
    if (failed[source]) {
      if (!isBlind(source)) continue
      // Not looked at: the count of scans that missed it stays where it was.
      const missed = count(memory.misses?.[key])
      if (missed) misses[key] = missed
    } else {
      const missed = count(memory.misses?.[key]) + 1
      if (missed >= MISSES_TO_DROP) continue
      misses[key] = missed
    }
    carried.push(key)
    out.push(keep(member))
  }
  return { found: out, memory: { misses, failures }, carried }
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

/** `about`: the key of the session the notice is about. */
export type Notice = { key: string; text: string; about: string }

/**
 * What to tell the person, comparing the snapshot this session last saw with
 * the new one: a session that turned to waiting, and a busy agent whose screen
 * has stopped changing. The first snapshot only sets the baseline.
 *
 * `now`: when given, a stall must also hold by the clock (see `isStalled`).
 */
export function noticesBetween(
  previous: Snapshot | undefined,
  next: Snapshot,
  settings: Settings,
  selfKey?: string,
  now?: number,
): Notice[] {
  if (!previous) return []
  const before = new Map(previous.sessions.map(member => [member.key, member]))
  const notices: Notice[] = []
  for (const member of next.sessions) {
    if (member.key === selfKey) continue
    const last = before.get(member.key)
    const label = `${member.kind} ${member.display ?? member.name}`
    if (member.state === 'waiting' && last?.state !== 'waiting') {
      notices.push({ key: `${member.key}:waiting`, about: member.key, text: `${label} needs you${member.detail ? `: ${member.detail}` : ''}` })
    }
    // Still waiting: told once per wait, the scan that first finds it waiting this long. Judged
    // like a stall: the session before at the time of its own snapshot.
    const remindMs = (settings.notice?.reminderMinutes ?? 0) * 60_000
    const at = now ?? next.at
    const hasWaited = (item: Member, when: number) => item.state === 'waiting' && Number.isFinite(item.since) && item.since <= when && when - item.since >= remindMs
    if (remindMs > 0 && last?.state === 'waiting' && hasWaited(member, at) && !hasWaited(last, previous.at)) {
      const minutes = Math.floor((at - member.since) / 60_000)
      notices.push({ key: `${member.key}:reminder`, about: member.key, text: `${label} still needs you, after ${minutes} minute${minutes === 1 ? '' : 's'}${member.detail ? `: ${member.detail}` : ''}` })
    }
    // The session before is judged at the time of its own snapshot: judged at `now`, a session that
    // passed the count first and the time later would never be announced.
    if (isStalled(member, settings, now) && !(last && isStalled(last, settings, now === undefined ? undefined : previous.at))) {
      notices.push({ key: `${member.key}:stalled`, about: member.key, text: `${label} shows no change for ${member.same} scans` })
    }
  }
  return notices
}

/**
 * A busy agent whose screen has stopped changing: `stalledScans` scans in a
 * row with the same screen.
 *
 * `now`: when given, time must agree with the count. The agent must also have
 * been working for at least `stalledScans` intervals, since `since` is the
 * earliest its screen can have stopped changing. A `since` later than `now`
 * (the clock was set back) says nothing, and the count decides alone. Absent:
 * the count decides alone, as before.
 */
export function isStalled(member: Member, settings: Settings, now?: number): boolean {
  if (member.state !== 'working' || member.print === undefined || !(member.same >= settings.stalledScans)) return false
  if (now === undefined || !Number.isFinite(member.since) || member.since > now) return true
  return now - member.since >= settings.stalledScans * settings.intervalSeconds * 1000
}
