// View models: what the board shows, as plain data. A renderer for any surface
// draws these; nothing here knows how a row is drawn.

import { summaryLine, type AgentState, type Settings } from './discover'
import type { Lease, Member, Role, Scope, Snapshot } from './model'
import { parentsOf } from './hierarchy'
import { assign } from './roles'
import { isStalled } from './state'
import { providerFacts, providerKey, providerOf, type Provider } from './provider' // provider part

export type QueueRow = {
  key: string
  reason: 'waiting' | 'stalled'
  age: string
  name: string
  /** What it waits for, when that is known: `permission prompt`, or the request it holds. */
  detail?: string
  /** The id of its scope, to go to it. */
  scope?: string
  /** It can be answered from the board: typed into, or driven from inside. Such rows come first. */
  canAnswer: boolean
  provider?: Provider // provider part: whose model it runs, for its mark
}

/** How many sessions are in each condition, for a scope and everything beneath it. */
export type Tally = { waiting: number; stalled: number; working: number; idle: number; unknown: number }

export type SessionRow = {
  key: string
  state: AgentState
  age: string
  name: string
  kind: string
  role: Role
  isSelf: boolean
  isSelected: boolean
  /** A working agent whose screen has stopped changing. */
  isStalled: boolean
  /** What it waits for, when it says. Shown for a session that needs the person. */
  detail?: string
  /** One mark per scan, oldest first: its recent states. */
  trail: string
  // provider part: whose model it runs, and that model and effort as `opus 5.5 · high` when known.
  provider?: Provider
  model?: string
  /** board part (background): it runs in the background (`claude --bg`). Absent: it does not. */
  isBackground?: true
}

export type ScopeView = {
  id: string
  name: string
  /** How far below a top scope it sits: 0 for a top scope. */
  depth: number
  /** The id of the scope above it; absent for a top scope. */
  parent?: string
  tally: Tally
  /** The coordinator's name; absent when the scope has none. */
  coordinator?: string
  coordinatorKey?: string
  /** True when the scope should have a coordinator and has none. */
  isVacant: boolean
  /** Its own sessions and those of every scope beneath it. */
  counts: string
  rows: SessionRow[]
  /**
   * spawn part: what the board may start in it. `session`: a session. `both`: a session or a
   * coordinator (it has none). Absent: nothing (`coordination.spawn` is `never`, or it has no folder).
   */
  canStart?: 'session' | 'both'
}

/** One scope as a coordinator of coordinators sees it. */
type CoordinatorRow = {
  scopeId: string
  scope: string
  /** How many scopes above it are on this list too. */
  depth: number
  /** The coordinator's name and state; absent when the scope has none. */
  coordinator?: { name: string; state: AgentState }
  isVacant: boolean
  /** Who it answers to: a coordinator's name, or `you`. */
  reportsTo: string
  /** Sessions in the scope and beneath it. */
  sessions: number
  /** How many of them wait or have stalled, and for how long the oldest has. */
  needsYou: number
  oldest?: string
  stalled: number
  /** True when this session coordinates the scope directly above. */
  isMine: boolean
}

type DetailView = {
  key: string
  name: string
  facts: { label: string; value: string }[]
  /** One mark per scan, oldest first. */
  trail: string
  /** board part (background): its background id, only when it is safe to put in a command line. */
  bgId?: string
}

/** board part (background): a background id that is safe to put in a command line. */
export function safeBgId(id: unknown): string | undefined {
  return typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) ? id : undefined
}

export type BoardView = {
  summary: string
  /** Every other session shown, by condition. */
  tally: Tally
  /** How old the snapshot is, and who scanned. */
  source: string
  /** The scope the board is narrowed to. */
  focus?: { id: string; name: string }
  queue: QueueRow[]
  coordinators: CoordinatorRow[]
  scopes: ScopeView[]
  detail?: DetailView
}

/**
 * The part of a snapshot that belongs to a folder: the scope of the session
 * the board is opened from, every scope rooted at or under `cwd`, and the
 * scopes beneath those. Sessions in no kept scope are left out.
 */
export function hereOnly(snapshot: Snapshot, selfKey: string | undefined, cwd: string): Snapshot {
  const parents = parentsOf(snapshot.scopes)
  const own = snapshot.sessions.find(member => member.key === selfKey)?.scope
  const folder = cwd.replace(/\/+$/, '')
  const kept = new Set<string>()
  for (const scope of snapshot.scopes) {
    if (scope.id === own || (folder && scope.root && (scope.root === folder || scope.root.startsWith(`${folder}/`)))) kept.add(scope.id)
  }
  // A scope beneath a kept one is kept too.
  for (const scope of snapshot.scopes) {
    for (let at: string | undefined = scope.id, hops = 0; at !== undefined && hops < 32; at = parents.get(at), hops++) {
      if (kept.has(at)) {
        kept.add(scope.id)
        break
      }
    }
  }
  return {
    ...snapshot,
    scopes: snapshot.scopes.filter(scope => kept.has(scope.id)),
    sessions: snapshot.sessions.filter(member => member.scope !== undefined && kept.has(member.scope)),
  }
}

const MINUTE_MS = 60_000

/**
 * How long, in whole minutes, hours or days. Nothing finer: the text of a
 * time that passes changes once a minute at most, so it never asks for a
 * redraw by itself.
 */
export function age(ms: number): string {
  const minutes = Math.floor(Math.max(0, Number.isFinite(ms) ? ms : 0) / MINUTE_MS)
  if (minutes < 1) return '<1m'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / 1440)}d`
}

const MARK: Record<string, string> = { w: '▅', q: '▇', i: '▁', u: '·' }

/** A session's recent states as one mark per scan. */
function marks(trail: string): string {
  return [...trail].map(letter => MARK[letter] ?? '·').join('')
}

function counts(members: Member[]): string {
  const parts: string[] = []
  for (const state of ['working', 'waiting', 'idle', 'unknown'] as const) {
    const count = members.filter(member => member.state === state).length
    if (count) parts.push(`${count} ${state}`)
  }
  return parts.join(', ')
}

function tail(path: string, segments = 2): string {
  return path.split('/').filter(Boolean).slice(-segments).join('/')
}

export type BoardInput = {
  snapshot: Snapshot
  leases: Lease[]
  settings: Settings
  now: number
  selfKey?: string
  selected?: string
  /** A scope id: show only that scope and those beneath it. */
  focus?: string
  /** The keys of the sessions whose own copy of the plugin can be driven from a board. */
  driven?: string[]
  /** What the session watched from inside waits for: the request it holds, in a few words. */
  held?: { key: string; detail: string }
}

/** The last board built, and what it was built from. */
export type BoardMemo = { key: string; settings: Settings; view: BoardView }

/**
 * Everything a board is built from, as one text. Two inputs with the same key
 * give the same board. A snapshot is known by when and by whom it was scanned;
 * a lease by its holder, not by its heartbeat; the time by its minute.
 */
function boardKey(input: BoardInput & { cwd?: string }): string {
  const { snapshot } = input
  return JSON.stringify([
    snapshot.at,
    snapshot.by,
    // A session's own status file changes its state without a new scan, so `at` alone is not enough.
    snapshot.sessions.map(member => `${member.key}=${member.state}/${member.detail ?? ''}/${member.since ?? ''}`),
    // board part (background): whether it runs in the background, and its id.
    snapshot.sessions.map(member => (member.background || member.bgId ? `${member.key}=${member.background ? 'bg' : ''}/${member.bgId ?? ''}` : '')),
    snapshot.scopes.length,
    input.leases.map(lease => [lease.scope, lease.key, lease.pid, lease.startedAt]),
    Math.floor(input.now / MINUTE_MS),
    input.selfKey ?? null,
    input.selected ?? null,
    input.focus ?? null,
    input.cwd ?? null,
    input.driven ?? [],
    input.held ?? null,
    providerKey(snapshot.sessions, snapshot.presence), // provider part
  ])
}

/**
 * The board for these inputs, built only when one of them differs from what
 * `memo` was built from. `cwd`: narrow the snapshot to the scopes of that
 * folder first (`hereOnly`). The time is taken by its minute, so a redraw a
 * few seconds later finds the same board.
 */
export function boardOnce(memo: BoardMemo | undefined, input: BoardInput & { cwd?: string }): BoardMemo {
  const key = boardKey(input)
  if (memo && memo.key === key && memo.settings === input.settings) return memo
  const snapshot = input.cwd === undefined ? input.snapshot : hereOnly(input.snapshot, input.selfKey, input.cwd)
  const now = Math.floor(input.now / MINUTE_MS) * MINUTE_MS
  return { key, settings: input.settings, view: buildBoard({ ...input, snapshot, now }) }
}

export function buildBoard(input: BoardInput): BoardView {
  const { snapshot, leases, settings, now, selfKey, selected } = input
  const { roles, coordinators, vacant, parents, reportsTo } = assign(snapshot, leases)
  const everyone = snapshot.sessions.filter(member => member.key !== selfKey)

  // The tree: each scope's children, its depth, and every session at or beneath it.
  const byId = new Map(snapshot.scopes.map(scope => [scope.id, scope]))
  const childrenOf = (id: string | undefined) => snapshot.scopes.filter(scope => parents.get(scope.id) === id)
  const within = new Map<string, Member[]>()
  const collect = (id: string): Member[] => {
    const all = snapshot.sessions.filter(member => member.scope === id)
    for (const child of childrenOf(id)) all.push(...collect(child.id))
    within.set(id, all)
    return all
  }
  for (const top of childrenOf(undefined)) collect(top.id)
  const size = (id: string) => within.get(id)?.length ?? 0
  const ordered: { id: string; depth: number }[] = []
  const walk = (id: string | undefined, depth: number) => {
    for (const scope of childrenOf(id).sort((a, b) => size(b.id) - size(a.id) || a.name.localeCompare(b.name))) {
      ordered.push({ id: scope.id, depth })
      walk(scope.id, depth + 1)
    }
  }
  const focus = input.focus !== undefined && byId.has(input.focus) ? input.focus : undefined
  if (focus) {
    ordered.push({ id: focus, depth: 0 })
    walk(focus, 1)
  } else walk(undefined, 0)
  const shown = new Set(ordered.map(item => item.id))
  const others = focus ? everyone.filter(member => member.scope !== undefined && shown.has(member.scope)) : everyone

  // What a session that needs the person waits for: the request it holds, what it says, or how long its screen stood still.
  const waitsFor = (member: Member): string | undefined =>
    (input.held?.key === member.key ? input.held.detail : undefined) ||
    member.detail ||
    (member.state !== 'waiting' && isStalled(member, settings) ? `no change in ${member.same} scans` : undefined)
  // Whether the person can answer it without leaving the board: a tmux pane and a Terminal.app
  // tab are typed into, and a session that runs this plugin is driven from inside.
  const driven = new Set(input.driven ?? [])
  const canAnswer = (member: Member) =>
    member.pane !== undefined || (member.terminal === 'terminal-app' && Boolean(member.tty)) || driven.has(member.key)

  // What can be answered here first, then the longest wait.
  const queue: QueueRow[] = others
    .filter(member => member.state === 'waiting' || isStalled(member, settings))
    .sort((a, b) => Number(canAnswer(b)) - Number(canAnswer(a)) || a.since - b.since || a.key.localeCompare(b.key))
    .map(member => ({
      key: member.key,
      reason: member.state === 'waiting' ? ('waiting' as const) : ('stalled' as const),
      age: age(now - member.since),
      name: member.name,
      detail: waitsFor(member),
      scope: member.scope,
      canAnswer: canAnswer(member),
      provider: providerOf(member.kind), // provider part
    }))

  const row = (member: Member): SessionRow => ({
    key: member.key,
    state: member.state,
    age: age(now - member.since),
    name: member.name,
    kind: member.kind,
    role: roles.get(member.key) ?? 'free',
    isSelf: member.key === selfKey,
    isSelected: member.key === selected,
    isStalled: isStalled(member, settings),
    detail: member.state === 'waiting' || isStalled(member, settings) ? waitsFor(member) : undefined,
    trail: marks(member.trail),
    ...providerFacts(member, snapshot.presence), // provider part
    ...(member.background ? { isBackground: true as const } : {}),
  })
  // A fixed order, so a row never moves under the cursor when a state changes:
  // the coordinator first, then by name.
  const rank = (member: Member) => (roles.get(member.key) === 'coordinator' ? 0 : 1)
  const sorted = (members: Member[]) =>
    [...members].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.key.localeCompare(b.key)).map(row)
  const tally = (members: Member[]): Tally => {
    const out: Tally = { waiting: 0, stalled: 0, working: 0, idle: 0, unknown: 0 }
    for (const member of members) out[isStalled(member, settings) ? 'stalled' : member.state]++
    return out
  }

  const scopes: ScopeView[] = ordered.map(({ id, depth }) => {
    const scope = byId.get(id) as Scope
    return {
      id,
      name: scope.name,
      depth,
      parent: parents.get(id),
      tally: tally(within.get(id) ?? []),
      coordinator: coordinators.get(id)?.name,
      coordinatorKey: coordinators.get(id)?.key,
      isVacant: vacant.has(id),
      counts: counts(within.get(id) ?? []),
      rows: sorted(snapshot.sessions.filter(member => member.scope === id)),
      // spawn part: from this session's own settings, never from the snapshot another session wrote.
      ...(settings.coordination.spawn !== 'never' && scope.root ? { canStart: coordinators.has(id) ? ('session' as const) : ('both' as const) } : {}),
    }
  })
  const loose = snapshot.sessions.filter(member => !member.scope)
  if (loose.length && !focus) {
    scopes.push({
      id: '',
      name: 'no scope',
      depth: 0,
      tally: tally(loose),
      isVacant: false,
      counts: counts(loose),
      rows: sorted(loose),
    })
  }

  // One row for each scope that has, or should have, a coordinator.
  const mine = selfKey ? [...coordinators].find(([, coordinator]) => coordinator.key === selfKey)?.[0] : undefined
  const listed = ordered.filter(({ id }) => coordinators.has(id) || vacant.has(id))
  const isListed = new Set(listed.map(item => item.id))
  const coordinatorRows: CoordinatorRow[] = listed.map(({ id }) => {
      // Indented under the nearest scope above it that is on this list too.
      let depth = 0
      for (let at = parents.get(id); at !== undefined; at = parents.get(at)) if (isListed.has(at)) depth++
      const coordinator = coordinators.get(id)
      const inside = (within.get(id) ?? []).filter(member => member.key !== selfKey)
      const needing = inside.filter(member => member.state === 'waiting' || isStalled(member, settings))
      const oldest = needing.reduce<number | undefined>((least, member) => Math.min(least ?? member.since, member.since), undefined)
      return {
        scopeId: id,
        scope: (byId.get(id) as Scope).name,
        depth,
        coordinator: coordinator && {
          name: coordinator.name,
          state: snapshot.sessions.find(member => member.key === coordinator.key)?.state ?? 'unknown',
        },
        isVacant: vacant.has(id),
        reportsTo: reportsTo.get(id)?.name ?? 'you',
        sessions: (within.get(id) ?? []).length,
        needsYou: needing.length,
        oldest: oldest === undefined ? undefined : age(now - oldest),
        stalled: inside.filter(member => isStalled(member, settings)).length,
        isMine: mine !== undefined && parents.get(id) === mine,
      }
    })

  const chosen = snapshot.sessions.find(member => member.key === selected)
  const scopeOf = snapshot.scopes.find(scope => scope.id === chosen?.scope)
  const detail: DetailView | undefined = chosen && {
    key: chosen.key,
    name: chosen.name,
    facts: [
      { label: 'state', value: `${chosen.state} for ${age(now - chosen.since)}${chosen.detail ? ` (${chosen.detail})` : ''}` },
      { label: 'agent', value: chosen.kind },
      { label: 'role', value: `${roles.get(chosen.key) ?? 'free'}${scopeOf ? ` in ${scopeOf.name}` : ''}` },
      ...(scopeOf && roles.get(chosen.key) === 'coordinator'
        ? [{ label: 'reports', value: `to ${reportsTo.get(scopeOf.id)?.name ?? 'you'}` }]
        : []),
      { label: 'folder', value: tail(chosen.cwd, 3) || 'not known' },
      {
        label: 'screen',
        value: chosen.pane ? `tmux ${chosen.pane.session}:${chosen.pane.window} ${chosen.pane.paneId}` : 'no tmux pane',
      },
    ],
    trail: marks(chosen.trail),
    ...(safeBgId(chosen.bgId) ? { bgId: safeBgId(chosen.bgId) } : {}),
  }

  const scanner = snapshot.sessions.find(member => member.key === snapshot.by)
  return {
    summary: counts(everyone) || 'no other sessions',
    tally: tally(everyone),
    source: `scanned ${age(now - snapshot.at)} ago by ${snapshot.by === selfKey ? 'this session' : (scanner?.name ?? 'another session')}`,
    focus: focus ? { id: focus, name: (byId.get(focus) as Scope).name } : undefined,
    queue,
    coordinators: coordinatorRows,
    scopes,
    detail,
  }
}

/** The status line: the counts, then this session's role when it has one. */
export function statusLine(snapshot: Snapshot, leases: Lease[], selfKey?: string): string | undefined {
  const line = summaryLine(snapshot.sessions, selfKey)
  if (!line) return undefined
  const self = snapshot.sessions.find(member => member.key === selfKey)
  const scope = snapshot.scopes.find(item => item.id === self?.scope)
  const role = selfKey ? assign(snapshot, leases).roles.get(selfKey) : undefined
  const mine = scope && role && role !== 'free' ? ` · ${role === 'coordinator' ? 'coordinator of' : 'lane in'} ${scope.name}` : ''
  return `${line}${mine}`
}
