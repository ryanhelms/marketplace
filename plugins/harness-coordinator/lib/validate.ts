// What a state file may hold, checked field by field. Every session on the
// machine reads the same snapshot, so one bad value in it must not stop any of
// them. Pure and total: each function takes anything and returns a clean value
// or nothing. None of them throws.
//
// The rule for every record: without a usable identity it is dropped; every
// other field is coerced to its type or given a default.

import { DEFAULT_POLICY, type Decline, type Lease, type Member, type NoticeEvent, type Policy, type PresenceEntry, type Scope, type Snapshot, type Spawned } from './model'

import { safeWord, shortEffort, shortModel } from './provider' // provider part

import type { AgentState, PaneRef } from '../types'

export const LIMITS = {
  /** Sessions and scopes kept from one snapshot. */
  sessions: 500,
  scopes: 500,
  /** Entries of a list that are looked at before the rest is ignored. */
  examined: 5000,
  /** A session key. */
  key: 200,
  /** A scope id: a resolver's name, a colon, and often a folder. */
  scopeId: 1100,
  name: 200,
  folder: 1024,
  detail: 200,
  trail: 64,
  patterns: 32,
  pattern: 200,
  word: 64,
  /** Presence records, declined offers and notice events kept from one snapshot. */
  presence: 500,
  declines: 200,
  events: 50,
  /** A notice's text. */
  notice: 400,
  /** Speakers passed over for one notice. */
  passed: 16,
} as const

const STATES: readonly AgentState[] = ['working', 'waiting', 'idle', 'unknown']
const TERMINALS: readonly string[] = ['terminal-app', 'iterm']
const PANE_ID = /^%\d{1,10}$/
const TTY = /^\/dev\/ttys?\d{1,6}$/

type Bag = Record<string, unknown>

/** The value as a plain record, or nothing. An array is not a record. */
function bag(value: unknown): Bag | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Bag) : undefined
}

/** A string no longer than `max`: a longer one is cut. Anything else: the default. */
function text(value: unknown, max: number, otherwise = ''): string {
  return typeof value === 'string' ? value.slice(0, max) : otherwise
}

/** An identity: a non-empty string within `max`. A longer one is refused, not cut: a cut id names something else. */
function identity(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined
}

/** A finite number that is not negative; anything else is the default. */
function count(value: unknown, otherwise = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : otherwise
}

function whole(value: unknown, otherwise = 0): number {
  return Math.floor(count(value, otherwise))
}

/** Up to `max` entries of a list, reading at most `LIMITS.examined` of them. Not a list: none. */
function entries(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value)) return []
  const out: unknown[] = []
  const end = Math.min(value.length, LIMITS.examined)
  for (let i = 0; i < end && out.length < max; i++) out.push(value[i])
  return out
}

/** Patterns as strings: bounded in count and length. A pattern that is too long is left out, not cut. */
export function cleanPatterns(value: unknown): string[] {
  try {
    if (!Array.isArray(value)) return []
    const out: string[] = []
    const end = Math.min(value.length, LIMITS.examined)
    for (let i = 0; i < end && out.length < LIMITS.patterns; i++) {
      const item: unknown = value[i]
      if (typeof item === 'string' && item.length > 0 && item.length <= LIMITS.pattern) out.push(item)
    }
    return out
  } catch {
    return []
  }
}

function cleanPane(value: unknown): PaneRef | undefined {
  const raw = bag(value)
  if (!raw) return undefined
  const { session, window, paneId, panePid, path } = raw
  if (typeof session !== 'string' || session.length > LIMITS.name) return undefined
  if (typeof window !== 'string' || window.length > LIMITS.name) return undefined
  if (typeof paneId !== 'string' || !PANE_ID.test(paneId)) return undefined
  if (typeof panePid !== 'number' || !Number.isInteger(panePid) || panePid < 0) return undefined
  if (typeof path !== 'string' || path.length > LIMITS.folder) return undefined
  return { session, window, paneId, panePid, path }
}

/**
 * A policy with every field set. A missing or bad field takes the default,
 * which asks the person: nothing but the exact word `auto` makes a scope act
 * on its own.
 */
export function cleanPolicy(value: unknown): Policy {
  const fallback: Policy = { ...DEFAULT_POLICY, candidates: [] }
  try {
    const raw = bag(value)
    if (!raw) return fallback
    const { mode, minSessions, spawn, confirmDispatch } = raw
    const policy: Policy = {
      mode: mode === 'off' || mode === 'suggest' || mode === 'auto' ? mode : fallback.mode,
      minSessions: Math.min(Math.max(1, whole(minSessions, fallback.minSessions)), 10_000),
      candidates: cleanPatterns(raw.candidates),
      spawn: spawn === 'never' || spawn === 'ask' || spawn === 'auto' ? spawn : fallback.spawn,
    }
    if (typeof confirmDispatch === 'boolean') policy.confirmDispatch = confirmDispatch
    return policy
  } catch {
    return fallback
  }
}

/** A scope, or nothing when it has no usable id. */
export function cleanScope(value: unknown): Scope | undefined {
  try {
    const raw = bag(value)
    const id = identity(raw?.id, LIMITS.scopeId)
    if (!raw || !id) return undefined
    const colon = id.indexOf(':')
    const scope: Scope = {
      id,
      name: text(raw.name, LIMITS.name) || id.slice(-LIMITS.name),
      root: text(raw.root, LIMITS.folder),
      via: text(raw.via, LIMITS.word) || (colon > 0 ? id.slice(0, Math.min(colon, LIMITS.word)) : ''),
      policy: cleanPolicy(raw.policy),
      declared: cleanPatterns(raw.declared),
    }
    if (Array.isArray(raw.children)) scope.children = cleanPatterns(raw.children)
    return scope
  } catch {
    return undefined
  }
}

/**
 * A session, or nothing when it has no usable key. `scopes`: the ids of the
 * scopes that survived; a `scope` not among them is left out. `at`: the time
 * to use for a missing `since`.
 */
export function cleanMember(value: unknown, known?: { scopes?: ReadonlySet<string>; at?: number }): Member | undefined {
  try {
    const raw = bag(value)
    const key = identity(raw?.key, LIMITS.key)
    if (!raw || !key) return undefined
    const colon = key.indexOf(':')
    const state = raw.state
    const member: Member = {
      key,
      kind: text(raw.kind, LIMITS.word) || (colon > 0 ? key.slice(0, Math.min(colon, LIMITS.word)) : 'unknown'),
      name: text(raw.name, LIMITS.name) || key,
      cwd: text(raw.cwd, LIMITS.folder),
      pid: whole(raw.pid),
      startedAt: count(raw.startedAt),
      state: typeof state === 'string' && (STATES as readonly string[]).includes(state) ? (state as AgentState) : 'unknown',
      since: count(raw.since, count(known?.at)),
      trail: text(raw.trail, LIMITS.examined).replace(/[^wqiu]/g, '').slice(-LIMITS.trail),
      same: whole(raw.same),
    }
    if (typeof raw.detail === 'string' && raw.detail) member.detail = raw.detail.slice(0, LIMITS.detail)
    const pane = cleanPane(raw.pane)
    if (pane) member.pane = pane
    if (typeof raw.tty === 'string' && TTY.test(raw.tty)) member.tty = raw.tty
    if (typeof raw.terminal === 'string' && TERMINALS.includes(raw.terminal)) member.terminal = raw.terminal
    const scope = identity(raw.scope, LIMITS.scopeId)
    if (scope && (!known?.scopes || known.scopes.has(scope))) member.scope = scope
    if (typeof raw.print === 'string' && raw.print.length > 0 && raw.print.length <= LIMITS.word) member.print = raw.print
    if (typeof raw.display === 'string' && raw.display.length > 0 && raw.display.length <= LIMITS.name + 8) member.display = raw.display
    // scan part: schema 7. A background session, and its log's path when one was reported.
    if (raw.background === true) member.background = true
    if (typeof raw.bgId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.bgId)) member.bgId = raw.bgId
    // provider part: the model and effort from its command line; refused unless short and safe.
    const model = shortModel(safeWord(raw.model))
    const effort = shortEffort(safeWord(raw.effort))
    if (model) member.model = model
    if (effort) member.effort = effort
    return member
  } catch {
    return undefined
  }
}

/** A lease, or nothing when it does not say which scope, which session and when. */
export function cleanLease(value: unknown): Lease | undefined {
  try {
    const raw = bag(value)
    const scope = identity(raw?.scope, LIMITS.scopeId)
    const key = identity(raw?.key, LIMITS.key)
    const heartbeat = raw?.heartbeat
    if (!raw || !scope || !key || typeof heartbeat !== 'number' || !Number.isFinite(heartbeat) || heartbeat < 0) return undefined
    return { scope, key, name: text(raw.name, LIMITS.name) || key, pid: whole(raw.pid), startedAt: count(raw.startedAt), heartbeat }
  } catch {
    return undefined
  }
}

const BUS_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/
const PRESENCE_WORD = /^[A-Za-z0-9._+-]{1,40}$/

/** A presence record, or nothing when it has no usable key or bus name. */
export function cleanPresence(value: unknown): PresenceEntry | undefined {
  try {
    const raw = bag(value)
    const key = identity(raw?.key, LIMITS.key)
    if (!raw || !key || typeof raw.busId !== 'string' || !BUS_ID.test(raw.busId)) return undefined
    const entry: PresenceEntry = { key, busId: raw.busId, at: count(raw.at) }
    if (raw.hands === true) entry.hands = true
    if (raw.voice === true) entry.voice = true
    if (typeof raw.told === 'number' && Number.isFinite(raw.told) && raw.told > 0) entry.told = raw.told
    // The permission mode and plugin version a board compares with its own: short plain words only.
    if (typeof raw.mode === 'string' && PRESENCE_WORD.test(raw.mode)) entry.mode = raw.mode
    if (typeof raw.version === 'string' && PRESENCE_WORD.test(raw.version)) entry.version = raw.version
    // provider part: the model and effort its own turns use; refused unless short and safe.
    const model = shortModel(safeWord(raw.model))
    const effort = shortEffort(safeWord(raw.effort))
    if (model) entry.model = model
    if (effort) entry.effort = effort
    return entry
  } catch {
    return undefined
  }
}

/** spawn part: a started coordinator's record, or nothing when it does not say which scope and when. */
export function cleanSpawned(value: unknown): Spawned | undefined {
  try {
    const raw = bag(value)
    const scope = identity(raw?.scope, LIMITS.scopeId)
    const at = raw?.at
    if (!raw || !scope || typeof at !== 'number' || !Number.isFinite(at) || at < 0) return undefined
    const out: Spawned = { scope, at }
    if (typeof raw.name === 'string' && /^[a-z0-9-]{1,64}$/.test(raw.name)) out.name = raw.name
    if (typeof raw.bgId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(raw.bgId)) out.bgId = raw.bgId
    if (raw.failed === true) out.failed = true
    if (raw.seen === true) out.seen = true
    if (typeof raw.endedAt === 'number' && Number.isFinite(raw.endedAt) && raw.endedAt >= 0) out.endedAt = raw.endedAt
    return out
  } catch {
    return undefined
  }
}

/** A declined offer, or nothing when it does not say which scope, which session and until when. */
export function cleanDecline(value: unknown): Decline | undefined {
  try {
    const raw = bag(value)
    const scope = identity(raw?.scope, LIMITS.scopeId)
    const key = identity(raw?.key, LIMITS.key)
    const until = raw?.until
    if (!raw || !scope || !key || typeof until !== 'number' || !Number.isFinite(until) || until < 0) return undefined
    return { scope, key, until }
  } catch {
    return undefined
  }
}

/** A notice event, or nothing when it does not say what, about whom and in which order. */
export function cleanEvent(value: unknown): NoticeEvent | undefined {
  try {
    const raw = bag(value)
    const key = identity(raw?.key, LIMITS.key + LIMITS.word)
    const about = identity(raw?.about, LIMITS.key)
    const { at, n } = raw ?? {}
    if (!raw || !key || !about || typeof raw.text !== 'string') return undefined
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || typeof n !== 'number' || !Number.isFinite(n) || n < 0) return undefined
    const event: NoticeEvent = { key, about, text: raw.text.slice(0, LIMITS.notice), at, n }
    const speaker = identity(raw.speaker, LIMITS.key)
    if (speaker) event.speaker = speaker
    const passed = entries(raw.passed, LIMITS.passed).filter((item): item is string => identity(item, LIMITS.key) !== undefined)
    if (passed.length) event.passed = passed
    return event
  } catch {
    return undefined
  }
}

/** A status file a session writes about itself, or nothing. */
export type OwnStatus = { key: string; state: AgentState; detail?: string; at: number }

export function cleanStatus(value: unknown): OwnStatus | undefined {
  try {
    const raw = bag(value)
    const key = identity(raw?.key, LIMITS.key)
    const state = raw?.state
    if (!raw || !key || typeof state !== 'string' || !(STATES as readonly string[]).includes(state)) return undefined
    const status: OwnStatus = { key, state: state as AgentState, at: count(raw.at) }
    if (typeof raw.detail === 'string' && raw.detail) status.detail = raw.detail.slice(0, LIMITS.detail)
    return status
  } catch {
    return undefined
  }
}

/** Up to `max` records of a list, each cleaned; a bad one is dropped alone. */
function cleaned<T>(value: unknown, max: number, clean: (item: unknown) => T | undefined): T[] {
  const out: T[] = []
  for (const item of entries(value, LIMITS.examined)) {
    if (out.length >= max) break
    const record = clean(item)
    if (record !== undefined) out.push(record)
  }
  return out
}

/**
 * A snapshot this version can read, or nothing. Nothing when the top level is
 * wrong: not a record, a `version` other than 1, no lists, no time, no writer.
 * Inside, a bad session or scope is dropped alone and the rest is kept. The
 * second session with a key, or scope with an id, is dropped.
 */
export function cleanSnapshot(value: unknown): Snapshot | undefined {
  try {
    const raw = bag(value)
    if (!raw || raw.version !== 1) return undefined
    const { at, by, schema } = raw
    if (!Array.isArray(raw.sessions) || !Array.isArray(raw.scopes)) return undefined
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || typeof by !== 'string') return undefined

    const scopes = new Map<string, Scope>()
    for (const item of entries(raw.scopes, LIMITS.examined)) {
      if (scopes.size >= LIMITS.scopes) break
      const scope = cleanScope(item)
      if (scope && !scopes.has(scope.id)) scopes.set(scope.id, scope)
    }
    const ids = new Set(scopes.keys())
    const sessions = new Map<string, Member>()
    for (const item of entries(raw.sessions, LIMITS.examined)) {
      if (sessions.size >= LIMITS.sessions) break
      const member = cleanMember(item, { scopes: ids, at })
      if (member && !sessions.has(member.key)) sessions.set(member.key, member)
    }
    const snapshot: Snapshot = {
      version: 1,
      at,
      by: by.length <= LIMITS.key ? by : '',
      sessions: [...sessions.values()],
      scopes: [...scopes.values()],
    }
    if (typeof schema === 'number' && Number.isInteger(schema) && schema >= 1) snapshot.schema = schema
    // What the scanning session folds in (schema 5). Absent stays absent: a reader can tell
    // "the writer read none" from "the writer did not look".
    if (Array.isArray(raw.leases)) snapshot.leases = cleaned(raw.leases, LIMITS.scopes, cleanLease)
    if (Array.isArray(raw.presence)) snapshot.presence = cleaned(raw.presence, LIMITS.presence, cleanPresence)
    if (Array.isArray(raw.declines)) snapshot.declines = cleaned(raw.declines, LIMITS.declines, cleanDecline)
    if (Array.isArray(raw.events)) snapshot.events = cleaned(raw.events, LIMITS.events, cleanEvent)
    if (Array.isArray(raw.spawns)) snapshot.spawns = cleaned(raw.spawns, LIMITS.scopes, cleanSpawned)
    return snapshot
  } catch {
    return undefined
  }
}

/** JSON text as a value; nothing when it is not JSON. */
export function parseJson(text: string | undefined): unknown {
  if (typeof text !== 'string' || !text) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/**
 * Whether a tool's output is a JSON list. `claude agents --json` that prints
 * anything else has failed, which is not the same as "no sessions".
 */
export function isJsonList(text: string | undefined): boolean {
  return Array.isArray(parseJson(text))
}
