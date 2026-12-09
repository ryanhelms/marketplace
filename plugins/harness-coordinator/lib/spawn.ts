// Starting a session from the board, and a coordinator under `coordination.spawn: auto`. Pure:
// the name a new session gets, the argv that starts it, how the command is shown to the person,
// what stops it, and which scopes an automatic start may go to. hooks/spawn.tsx runs the commands.

import { assign, isSpawnedSession, membersOf } from './roles'
import type { Lease, Member, Scope, Snapshot, Spawned } from './model'
import { cleanSpawned, parseJson } from './validate'
import { shellQuote } from './terminal'
import { backgroundOf } from './discover'

export type StartRole = 'session' | 'coordinator'

/** How a session is started: inside a new tmux session, or in the background (`claude --bg`). */
export type StartHow = 'tmux' | 'background'

/** The longest session name, its suffixes included. */
export const NAME_MAX = 48
/** The suffix a coordinator's name gets. */
export const COORD_SUFFIX = '-coord'
/** The letters a name in use gets, in order: `-b` to `-z`. A letter, never a number: `-2` would read as a task id (lib/roles.ts). */
export const SUFFIX_LETTERS = 'bcdefghijklmnopqrstuvwxyz'
/** The most names tried before giving up: the name itself, then one per letter. */
export const NAME_TRIES = 1 + SUFFIX_LETTERS.length
/** How long an automatic start keeps the scope from another one. */
export const SPAWN_COOLDOWN_MS = 30 * 60_000
/** A recorded start not seen in the snapshot this long after it began is marked failed. */
export const UNSEEN_MS = 10 * 60_000

function lastPart(path: string): string {
  const trimmed = path.replace(/\/+$/, '')
  return trimmed.slice(trimmed.lastIndexOf('/') + 1) || trimmed
}

/** Lower case; every run of other characters than `[a-z0-9]` is one `-`; no `-` at either end. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** `text` cut to `max` characters, with no `-` left at its end. */
function fit(text: string, max: number): string {
  return text.slice(0, Math.max(0, max)).replace(/-+$/g, '')
}

/**
 * The name before any suffix: the repository root's folder name, then the folder's path below
 * that root. A folder that is not below `repoRoot` (or no root): the folder's own name.
 */
export function baseName(repoRoot: string | undefined, folder: string): string {
  const root = repoRoot?.replace(/\/+$/, '')
  const here = folder.replace(/\/+$/, '')
  const words = root && (here === root || here.startsWith(`${root}/`)) ? `${lastPart(root)}/${here.slice(root.length)}` : lastPart(here)
  return normalise(words) || 'session'
}

/**
 * The name a new session gets. The base from `baseName`; `-coord` for a coordinator; then `-b`,
 * `-c` and so on while the name is in `taken` (compared in lower case). At most `NAME_MAX`
 * characters with every suffix: the base is cut to make room. Undefined when `NAME_TRIES` names
 * are all taken.
 */
export function sessionName(repoRoot: string | undefined, folder: string, taken: Iterable<string>, role: StartRole): string | undefined {
  const used = new Set([...taken].map(name => name.toLowerCase()))
  const base = baseName(repoRoot, folder)
  const tail = role === 'coordinator' ? COORD_SUFFIX : ''
  for (let n = 1; n <= NAME_TRIES; n++) {
    const suffix = `${tail}${n === 1 ? '' : `-${SUFFIX_LETTERS[n - 2]}`}`
    const name = `${fit(base, NAME_MAX - suffix.length) || 'session'}${suffix}`
    if (!used.has(name)) return name
  }
  return undefined
}

/** The names a new session must not take: every session's name and display name in the snapshot. */
export function takenNames(snapshot: Snapshot | null | undefined): string[] {
  const out: string[] = []
  for (const member of snapshot?.sessions ?? []) {
    if (typeof member.name === 'string') out.push(member.name)
    if (typeof member.display === 'string') out.push(member.display)
    if (typeof member.pane?.session === 'string') out.push(member.pane.session)
  }
  return out
}

/** Why a brief cannot be sent as it is, or undefined when it can. */
export function briefProblem(brief: string, role: StartRole): string | undefined {
  const text = brief.trim()
  if (!text && role === 'session') return 'Write a brief first: what the new session should do.'
  // `claude` would read it as an option, such as one that changes the permission mode.
  if (text.startsWith('-')) return 'A brief cannot start with "-". Start it with a word.'
  return undefined
}

/** What the new session is told: the person's brief, then a coordinator's role note. */
export function briefOf(brief: string, role: StartRole, note: string): string {
  const text = brief.trim()
  if (role !== 'coordinator' || !note) return text
  return text ? `${text}\n\n${note}` : note
}

/** The permission flag every started session gets: the default mode, whatever `defaultMode` the person's settings name. */
export const PERMISSION_WORDS = ['--permission-mode', 'default'] as const

/**
 * The argv that starts the session. Never a shell string. The permission mode is always passed as
 * `default`: without it the new session would take `defaultMode` from the person's settings,
 * which may be `bypassPermissions`.
 *
 * tmux: `new-session` runs a command given as several words as an argv, with no shell. Given as
 * one word it would hand it to a shell. Here the command is always at least five words
 * (`claude -n <name> --permission-mode default`), so tmux never starts a shell for it, and
 * nothing in the brief is quoted.
 *
 * background: `claude --bg` returns once the session runs. The caller runs it in `folder`.
 */
export function startArgv(how: StartHow, name: string, folder: string, brief: string): string[] {
  const claude = ['claude', '-n', name, ...PERMISSION_WORDS, ...(brief ? [brief] : [])]
  return how === 'tmux' ? ['tmux', 'new-session', '-d', '-s', name, '-c', folder, ...claude] : ['claude', '--bg', ...claude.slice(1)]
}

/** The argv as the person reads it: each word quoted for a shell where it needs it. Never run. */
export function shownCommand(argv: readonly string[]): string {
  return argv.map(word => (/^[A-Za-z0-9_@%+=:,./-]+$/.test(word) ? word : shellQuote(word))).join(' ')
}

/** A background session's short id, from what `claude --bg` printed. Undefined when none is there. */
export function bgIdOf(stdout: string): string | undefined {
  // `claude --bg` ends with the commands that take the id, `claude attach <id>` among them.
  return /^\s*claude attach ([A-Za-z0-9_-]{1,64})\b/m.exec(stdout)?.[1]
}

/**
 * The id of the background session a start made, from `claude agents --json`: a row of kind
 * `background` with exactly this name, started at or after `since`. Undefined when there is none.
 *
 * `claude --bg` may start Claude Code's daemon, which keeps the output pipe open: the run then
 * times out though the session runs. This is how such a start is told from one that failed.
 */
export function startedBackgroundId(listed: string, name: string, since: number): string | undefined {
  const rows = parseJson(listed)
  if (!Array.isArray(rows)) return undefined
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const item = row as Record<string, unknown>
    const startedAt = Number(item.startedAt)
    if (item.name !== name || !Number.isFinite(startedAt) || startedAt < since) continue
    const { background, bgId } = backgroundOf(item)
    if (background && bgId) return bgId
  }
  return undefined
}

/** The command that stops a started session. */
export function stopCommand(how: StartHow, name: string, bgId: string | undefined): string {
  if (how === 'tmux') return `tmux kill-session -t ${shownCommand([name])}`
  return bgId ? `claude stop ${bgId}` : 'claude stop <id> (run `claude agents` to find the id)'
}

/** The first line of a failed command's error text, or a stand-in. */
export function firstLine(text: string | undefined, fallback: string): string {
  const line = (text ?? '')
    .split('\n')
    .map(item => item.trim())
    .find(item => item)
  return (line ?? fallback).slice(0, 200)
}

/**
 * The record a start of a coordinator keeps for its scope in `spawns/` (types: `Spawned`). An
 * automatic start writes it, with the name, before it runs anything; a start adds the background
 * id. `failed`: that start failed. `seen` and `endedAt`: when the session was alive, and gone.
 */
export type SpawnRecord = Spawned

export function parseSpawnRecord(text: string | undefined): SpawnRecord | undefined {
  return cleanSpawned(parseJson(text))
}

/** Whether the session a record names is alive in the snapshot, in whatever scope and role. */
export function isSpawnAlive(record: SpawnRecord, snapshot: Snapshot | null | undefined): boolean {
  return (snapshot?.sessions ?? []).some(member => isSpawnedSession(record, member))
}

/**
 * Whether a scope's record keeps an automatic start from it now:
 * - the start failed: until the person removes the file;
 * - the session it started is alive: while it runs, whatever its role;
 * - it was never seen alive: while it may still be coming up (`spawnUpdate` marks it failed
 *   `UNSEEN_MS` after it began);
 * - it has ended: for 30 minutes after that.
 * A record with no name (written by 0.13.0 before this rule) waits 30 minutes from its start.
 */
export function spawnHolds(record: SpawnRecord | undefined, snapshot: Snapshot | null | undefined, now: number): boolean {
  if (!record) return false
  if (record.failed) return true
  if (record.name === undefined && record.bgId === undefined) return now - record.at < SPAWN_COOLDOWN_MS
  if (isSpawnAlive(record, snapshot)) return true
  if (!record.seen) return true
  return record.endedAt === undefined || now - record.endedAt < SPAWN_COOLDOWN_MS
}

/**
 * The record as it should now be on file, or undefined when it is right: first seen alive, first
 * found gone, or failed because it was never seen `UNSEEN_MS` after it began. A failed record is
 * not retried and names no session that is alive.
 */
export function spawnUpdate(record: SpawnRecord, snapshot: Snapshot | null | undefined, now: number): SpawnRecord | undefined {
  if (record.failed) return undefined
  const alive = isSpawnAlive(record, snapshot)
  const named = record.name !== undefined || record.bgId !== undefined
  if (named && !alive && !record.seen && now - record.at >= UNSEEN_MS) return { ...record, failed: true }
  if (alive && (!record.seen || record.endedAt !== undefined)) {
    const next: SpawnRecord = { ...record, seen: true }
    delete next.endedAt
    return next
  }
  if (!alive && record.seen && record.endedAt === undefined) return { ...record, endedAt: now }
  return undefined
}

/**
 * The scopes an automatic start may go to now, before the cooldown files are read: a folder to
 * start in, coordination not `off`, as many live sessions as `policy.minSessions` or more, no
 * coordinator, nobody in it waiting on the person, and no start already under way for it.
 * `snapshot`: with each session's own latest state laid over it.
 */
export function autoStartScopes(snapshot: Snapshot, leases: Lease[], inFlight: ReadonlySet<string>): Scope[] {
  const { coordinators } = assign(snapshot, leases)
  const scopes = Array.isArray(snapshot?.scopes) ? snapshot.scopes : []
  return scopes.filter(scope => {
    if (!scope?.root || scope.policy?.mode === 'off' || inFlight.has(scope.id) || coordinators.has(scope.id)) return false
    const members: Member[] = membersOf(snapshot, scope.id)
    if (members.length < (scope.policy?.minSessions ?? Infinity)) return false
    return !members.some(member => member.state === 'waiting')
  })
}
