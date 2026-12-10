// Moving around the board. Pure: the state of the navigation, the rows of the
// tree, and what one key does. Every scope in view is one tree: a scope opens
// and folds in place, with its coordinator, sessions and child scopes beneath.

import type { Nav, Tab } from '../types'
import type { BoardView, QueueRow, ScopeView, SessionRow } from './views'

export type { Nav, Tab } from '../types'

export const TABS: { id: Tab; label: string }[] = [
  { id: 'live', label: 'Live' },
  { id: 'transcript', label: 'Transcript' },
  { id: 'messages', label: 'Messages' },
  { id: 'details', label: 'Details' },
  { id: 'history', label: 'History' },
]

export function startNav(): Nav {
  return {
    at: null,
    cursors: {},
    selected: null,
    tab: 'live',
    zoom: false,
    everywhere: false,
    filter: '',
    isFiltering: false,
    help: false,
    composing: false,
    briefing: false,
  }
}

// ---- The tree ------------------------------------------------------------------
//
// The list is one tree of every scope in view. Under a scope come its
// coordinator (first), its other sessions, then the scopes beneath it. A scope
// is open unless the person folded it (`nav.collapsed`). Each row carries the
// plain guides (`├─ `, `└─ `, `│  `) that draw the tree without colour.

export type LevelRow =
  | {
      kind: 'scope'
      id: string
      scope: ScopeView
      sessions: number
      /** The tree's guides before the row: empty for a top scope. */
      guide: string
      depth: number
      /** Its contents are listed beneath it. */
      isOpen: boolean
      /** It has anything to list: sessions or scopes. */
      hasContents: boolean
      /** The row id of the scope above it; absent for a top scope. */
      parentRow?: string
    }
  | {
      kind: 'session'
      id: string
      session: SessionRow
      guide: string
      depth: number
      /** The row id of its scope. */
      scopeRow: string
      /** The coordinator of its scope: listed first, marked ◉. */
      isLead: boolean
    }

/** The one key the tree's cursor is kept under in `nav.cursors`. */
export const TREE_KEY = '\u0000top'
const scopeRowId = (id: string) => `scope:${id}`

/** The nav with the cursor on a row of the tree. */
export function withCursor(nav: Nav, id: string | undefined): Nav {
  return id === undefined ? nav : { ...nav, cursors: { ...nav.cursors, [TREE_KEY]: id } }
}

type Node = { row: LevelRow; children: Node[] }

const sizeOf = (scope: ScopeView) => scope.tally.waiting + scope.tally.stalled + scope.tally.working + scope.tally.idle + scope.tally.unknown

/** The whole tree, every scope open, with no guides yet. */
function treeOf(view: BoardView): Node[] {
  const ids = new Set(view.scopes.map(scope => scope.id))
  const build = (scope: ScopeView, depth: number, parentRow: string | undefined, seen: Set<string>): Node => {
    const id = scopeRowId(scope.id)
    const inner = new Set(seen).add(scope.id)
    const sessions: Node[] = scope.rows.map(session => ({
      row: { kind: 'session', id: session.key, session, guide: '', depth: depth + 1, scopeRow: id, isLead: session.key === scope.coordinatorKey },
      children: [],
    }))
    // The coordinator first; the rest keep the model's order.
    sessions.sort((a, b) => Number(b.row.kind === 'session' && b.row.isLead) - Number(a.row.kind === 'session' && a.row.isLead))
    const below = view.scopes.filter(child => child.parent === scope.id && child.id !== scope.id && !inner.has(child.id)).map(child => build(child, depth + 1, id, inner))
    const children = [...sessions, ...below]
    return {
      row: { kind: 'scope', id, scope, sessions: sizeOf(scope), guide: '', depth, isOpen: true, hasContents: children.length > 0, parentRow },
      children,
    }
  }
  return view.scopes.filter(scope => scope.parent === undefined || !ids.has(scope.parent)).map(scope => build(scope, 0, undefined, new Set()))
}

const nameOf = (row: LevelRow) => (row.kind === 'scope' ? row.scope.name : row.session.name)

/** Only what matches, with the scopes above each match. */
function filtered(nodes: Node[], wanted: string): Node[] {
  const out: Node[] = []
  for (const node of nodes) {
    const children = filtered(node.children, wanted)
    if (children.length > 0 || nameOf(node.row).toLowerCase().includes(wanted)) out.push({ ...node, children })
  }
  return out
}

/**
 * The rows of the tree, top to bottom, as the list draws them. A folded scope
 * hides what is beneath it, except while a filter is set: then every match
 * shows, with the scopes above it.
 */
export function levelRows(view: BoardView, nav: Pick<Nav, 'filter' | 'collapsed'>): LevelRow[] {
  const wanted = nav.filter.trim().toLowerCase()
  const nodes = wanted ? filtered(treeOf(view), wanted) : treeOf(view)
  const folded = new Set(wanted ? [] : (nav.collapsed ?? []))
  const rows: LevelRow[] = []
  const walk = (list: Node[], prefix: string, isTop: boolean) => {
    list.forEach((node, index) => {
      const isLast = index === list.length - 1
      const guide = isTop ? '' : `${prefix}${isLast ? '└─ ' : '├─ '}`
      const row = node.row
      if (row.kind === 'scope') {
        const isOpen = !folded.has(row.scope.id)
        rows.push({ ...row, guide, isOpen, hasContents: node.children.length > 0 })
        if (isOpen) walk(node.children, isTop ? '' : `${prefix}${isLast ? '   ' : '│  '}`, false)
      } else rows.push({ ...row, guide })
    })
  }
  walk(nodes, '', true)
  return rows
}

/** The scope a row is in: the scope itself for a scope row. */
export function scopeOfRow(view: BoardView, row: LevelRow | undefined): ScopeView | undefined {
  if (!row) return undefined
  const id = row.kind === 'scope' ? row.scope.id : row.scopeRow.slice('scope:'.length)
  return view.scopes.find(scope => scope.id === id)
}

/**
 * The coordinator the board names on its first line, and `c` shows: that of
 * the scope the cursor is in, else that of this session's own scope.
 */
export function leadOf(view: BoardView, nav: Nav): { scope: ScopeView; session: SessionRow } | undefined {
  const rows = levelRows(view, nav)
  const here = scopeOfRow(view, rows[cursorOf(nav, rows)])
  const own = view.scopes.find(scope => scope.rows.some(row => row.isSelf))
  for (const scope of [here, own]) {
    const session = scope?.rows.find(row => row.key === scope.coordinatorKey)
    if (scope && session) return { scope, session }
  }
  return undefined
}

export function cursorOf(nav: Nav, rows: LevelRow[]): number {
  const index = rows.findIndex(row => row.id === nav.cursors[TREE_KEY])
  return index < 0 ? 0 : index
}

/** Open a folded scope, or fold an open one. The cursor stays on its row. */
function toggled(nav: Nav, row: Extract<LevelRow, { kind: 'scope' }>): Nav {
  const collapsed = nav.collapsed ?? []
  const next = row.isOpen ? [...collapsed.filter(id => id !== row.scope.id), row.scope.id] : collapsed.filter(id => id !== row.scope.id)
  return { ...withCursor(nav, row.id), collapsed: next }
}

/** spawn part: the nav with the box that starts a session closed. The same nav when it is not open. */
export function withoutStart(nav: Nav): Nav {
  if (!nav.starting) return nav
  const rest = { ...nav }
  delete rest.starting
  return rest
}

/** What the caller must do after a key, beyond keeping the new state. */
export type Effect =
  | { kind: 'show'; key: string }
  | { kind: 'hide' }
  | { kind: 'type' }
  /** The message box opens: the person's keys must go to it, not to the session. */
  | { kind: 'compose' }
  | { kind: 'jump'; key: string }
  | { kind: 'refresh' }
  | { kind: 'close' }
  /** spawn part: open the box to start a session in a scope; the caller works out its name and folder. */
  | { kind: 'start'; scope: string; role: 'session' | 'coordinator' }

export type Key = { key: string; ctrl?: boolean; shift?: boolean; meta?: boolean }

/** Closes the list of problems, when it is open; adds nothing to a place where it never was. */
function shut(nav: Nav): Partial<Nav> {
  return nav.problems ? { problems: false } : {}
}

/**
 * Go to a session wherever it is: the cursor on its row, its tabs shown. Its
 * scope, and every scope above it, are opened so that its row is in the tree.
 */
export function goTo(nav: Nav, key: string, scope: string | undefined, view?: BoardView): Nav {
  const opened = new Set<string>()
  for (let id = scope, hops = 0; id !== undefined && hops < 64; hops++) {
    opened.add(id)
    id = view?.scopes.find(item => item.id === id)?.parent
  }
  const collapsed = nav.collapsed?.some(id => opened.has(id)) ? { collapsed: nav.collapsed.filter(id => !opened.has(id)) } : {}
  return { ...withCursor(nav, key), at: null, selected: key, filter: '', isFiltering: false, ...collapsed, ...shut(nav) }
}

// ---- Scrolling ---------------------------------------------------------------
//
// The list scrolls by moving its cursor: the window follows it. The text of a
// shown tab scrolls by `nav.scroll`, the rows it has moved away from where it
// starts. A log (the transcript, the briefs sent, the problems) starts at its
// end, where its newest line is; the others start at the top.

const ANCHOR: Record<Tab, 'top' | 'end' | undefined> = { live: undefined, transcript: 'end', messages: 'end', details: 'top', history: 'top' }

/** Where the text now shown beside the list starts, or undefined when nothing there scrolls. */
export function anchorOf(nav: Nav): 'top' | 'end' | undefined {
  if (nav.problems) return 'end'
  return nav.selected ? ANCHOR[nav.tab] : undefined
}

/**
 * The sizes the pane was last drawn at: the rows of the list, the rows of the
 * shown tab's text, and how far that text can scroll.
 */
export type Page = { list: number; detail: number; detailMax: number }

const NO_PAGE: Page = { list: 10, detail: 10, detailMax: 0 }

/** Scroll the shown text `up` rows toward its top (negative: toward its end), as far as it goes. */
export function scrollBy(nav: Nav, up: number, page: Page): Nav {
  const anchor = anchorOf(nav)
  if (!anchor || !Number.isFinite(up)) return nav
  const wanted = (nav.scroll ?? 0) + (anchor === 'end' ? up : -up)
  const scroll = Math.max(0, Math.min(Math.max(0, Math.floor(page.detailMax)), Math.round(wanted)))
  return scroll === (nav.scroll ?? 0) ? nav : { ...nav, scroll }
}

/**
 * One move of the mouse wheel or of a scroll button: `by` rows, negative toward
 * the top. Over the shown tab's text it scrolls that text; anywhere else it
 * moves the list's cursor.
 */
export function wheel(nav: Nav, view: BoardView, by: number, isOverDetail: boolean, page: Page): Nav {
  if (!Number.isFinite(by) || by === 0) return nav
  if (isOverDetail && anchorOf(nav)) return scrollBy(nav, -by, page)
  const rows = levelRows(view, nav)
  const to = Math.max(0, Math.min(rows.length - 1, cursorOf(nav, rows) + Math.round(by)))
  return withCursor(nav, rows[to]?.id)
}

/** After a change of place: the text of another session, tab or list starts unscrolled. */
export function settled(before: Nav, after: Nav): Nav {
  const isSame = before.selected === after.selected && before.tab === after.tab && (before.problems === true) === (after.problems === true)
  return isSame || !after.scroll ? after : { ...after, scroll: 0 }
}

/** The session after `from` in the queue of those that need the person; it wraps. */
export function nextNeeding(queue: QueueRow[], from: string | null, step = 1): QueueRow | undefined {
  if (!queue.length) return undefined
  const index = queue.findIndex(row => row.key === from)
  return queue[(index + step + queue.length) % queue.length] ?? queue[0]
}

/**
 * One key. Returns the new state and what else to do, or undefined when the
 * key means nothing here, so the caller can let it go on. `page`: the sizes
 * the pane was last drawn at, for the page keys.
 */
export function press(nav: Nav, key: Key, view: BoardView, page: Page = NO_PAGE): { nav: Nav; effect?: Effect } | undefined {
  const result = pressed(nav, key, view, page)
  return result && { ...result, nav: settled(nav, result.nav) }
}

function pressed(nav: Nav, key: Key, view: BoardView, page: Page): { nav: Nav; effect?: Effect } | undefined {
  if (key.ctrl || key.meta) return undefined
  const name = key.key

  // While the message box is open its keys are text. Escape closes it.
  if (nav.composing || nav.briefing) {
    return name === 'escape' ? { nav: { ...nav, composing: false, briefing: false } } : undefined
  }
  // spawn part: the same for the box that starts a session.
  if (nav.starting) return name === 'escape' ? { nav: withoutStart(nav) } : undefined

  if (nav.isFiltering) {
    if (name === 'return' || name === 'escape') {
      return { nav: { ...nav, isFiltering: false, filter: name === 'escape' ? '' : nav.filter } }
    }
    if (name === 'backspace') return { nav: { ...nav, filter: nav.filter.slice(0, -1) } }
    if (name === 'space') return { nav: { ...nav, filter: `${nav.filter} ` } }
    if ([...name].length === 1) return { nav: { ...nav, filter: nav.filter + name } }
    return { nav }
  }

  const rows = levelRows(view, nav)
  const index = cursorOf(nav, rows)
  const row = rows[index]
  const move = (to: number) => ({ nav: withCursor(nav, rows[Math.max(0, Math.min(rows.length - 1, to))]?.id) })

  switch (name) {
    case 'up':
    case 'k':
      return move(index - 1)
    case 'down':
    case 'j':
      return move(index + 1)
    case 'home':
    case 'g':
      return move(0)
    case 'end':
      return move(rows.length - 1)
    case 'pageup':
    case 'pagedown': {
      // The list of keys is taller than a short pane: the engine scrolls it, as before.
      if (nav.help) return undefined
      // A page, less one row so that a line of the last page is still in view.
      const up = name === 'pageup' ? 1 : -1
      if (anchorOf(nav)) return { nav: scrollBy(nav, up * Math.max(1, page.detail - 1), page) }
      return move(index - up * Math.max(1, page.list - 1))
    }
    case 'right':
    case 'l':
    case 'return': {
      if (!row) return { nav }
      const placed = withCursor(nav, row.id)
      // A scope opens or folds in place: the tree stays, and so does a shown session.
      // While a filter is set every match shows, so a fold would not be seen: the scope is left as it is.
      if (row.kind === 'scope') return { nav: !nav.filter && (row.hasContents || !row.isOpen) ? toggled(nav, row) : placed }
      if (nav.selected === row.id && name === 'return') return { nav: { ...placed, ...shut(nav) }, effect: { kind: 'type' } }
      return { nav: { ...placed, selected: row.id, ...shut(nav) }, effect: { kind: 'show', key: row.id } }
    }
    case 'left':
    case 'h': {
      // What covers the list goes first; then the cursor moves up the tree. A shown session stays.
      if (nav.help) return { nav: { ...nav, help: false } }
      if (nav.problems) return { nav: { ...nav, problems: false } }
      if (nav.zoom) return { nav: { ...nav, zoom: false } }
      if (!row) return { nav }
      if (row.kind === 'session') return { nav: withCursor(nav, row.scopeRow) }
      if (row.isOpen && row.hasContents && !nav.filter) return { nav: toggled(nav, row) }
      return { nav: withCursor(nav, row.parentRow ?? row.id) }
    }
    case 'escape': {
      // Back, one step at a time.
      if (nav.help) return { nav: { ...nav, help: false } }
      if (nav.problems) return { nav: { ...nav, problems: false } }
      if (nav.zoom) return { nav: { ...nav, zoom: false } }
      if (nav.selected) return { nav: { ...nav, selected: null }, effect: { kind: 'hide' } }
      if (nav.filter) return { nav: { ...nav, filter: '' } }
      return undefined
    }
    case 'n':
    case 'p': {
      const next = nextNeeding(view.queue, nav.selected, name === 'n' ? 1 : -1)
      if (!next) return { nav }
      return { nav: goTo(nav, next.key, next.scope, view), effect: { kind: 'show', key: next.key } }
    }
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
      return { nav: { ...nav, tab: (TABS[Number(name) - 1] as (typeof TABS)[number]).id } }
    case 'tab': {
      const at = TABS.findIndex(tab => tab.id === nav.tab)
      return { nav: { ...nav, tab: (TABS[(at + (key.shift ? TABS.length - 1 : 1)) % TABS.length] as (typeof TABS)[number]).id } }
    }
    case 'a':
      // Between the scopes of this session's folder and every scope on the machine.
      return { nav: { ...nav, everywhere: !nav.everywhere, at: null, selected: null, filter: '' }, effect: { kind: 'hide' } }
    case 'b':
      // A brief over the bus. Whether this session may send one is decided when it is sent.
      return nav.selected ? { nav: { ...nav, briefing: true }, effect: { kind: 'compose' } } : { nav }
    case 'm':
      return nav.selected ? { nav: { ...nav, composing: true }, effect: { kind: 'compose' } } : { nav }
    case 'c': {
      // The coordinator of the scope the cursor is in (else of this session's own): the panel's first line.
      const lead = leadOf(view, nav)?.session.key
      return lead ? { nav: { ...nav, selected: lead, ...shut(nav) }, effect: { kind: 'show', key: lead } } : { nav }
    }
    case 'z':
      return nav.selected ? { nav: { ...nav, zoom: !nav.zoom } } : { nav }
    case '/':
      return { nav: { ...nav, isFiltering: true, filter: '' } }
    case '?':
      return { nav: { ...nav, help: !nav.help } }
    case '!':
      // The list of recent problems, where a session's tabs are. The person's keys leave the session for it.
      return nav.problems ? { nav: { ...nav, problems: false } } : { nav: { ...nav, problems: true }, effect: { kind: 'compose' } }
    case 't':
      return nav.selected ? { nav: { ...nav, tab: 'live' }, effect: { kind: 'type' } } : { nav }
    case 'o':
      return nav.selected ? { nav, effect: { kind: 'jump', key: nav.selected } } : { nav }
    case 'r':
      return { nav, effect: { kind: 'refresh' } }
    case 's':
    case 'S': {
      // spawn part: start a session in the scope the cursor is in; with Shift, a coordinator.
      const scope = scopeOfRow(view, row)
      const role = name === 'S' || key.shift ? 'coordinator' : 'session'
      if (!scope?.canStart || (role === 'coordinator' && scope.canStart !== 'both')) return { nav }
      return { nav, effect: { kind: 'start', scope: scope.id, role } }
    }
    case 'x':
    case 'q':
      return { nav, effect: { kind: 'close' } }
    default:
      return undefined
  }
}

export const HELP: { keys: string; does: string }[] = [
  { keys: '↑ ↓  or  k j', does: 'move' },
  { keys: '→  or  Enter', does: 'open or fold a scope, or show a session' },
  { keys: '←  or  h', does: 'to the scope above; on an open scope, fold it' },
  { keys: 'Esc', does: 'back: hide the shown session, clear the filter' },
  { keys: 'c', does: 'show the coordinator of the scope the cursor is in' },
  { keys: 'n  p', does: 'next, previous session that needs you' },
  { keys: '1 2 3 4 5  or  Tab', does: 'Live, Transcript, Messages, Details, History' },
  { keys: 'b', does: 'send the session a brief over the bus (coordinators only)' },
  { keys: 'm', does: 'send the session a message' },
  { keys: 't  or  Enter again', does: 'type into the session; Esc Esc stops' },
  { keys: 'o', does: 'go to the session in its own terminal' },
  { keys: 'z', does: 'make the session fill the pane, and back' },
  { keys: 'PgUp  PgDn', does: 'a page up or down: the list, or the shown tab' },
  { keys: '/', does: 'filter the tree by name' },
  { keys: 'a', does: 'all scopes on this machine, or only those of this folder' },
  { keys: '!', does: 'list what went wrong lately, and back' },
  { keys: 's   S', does: 'start a session, or a coordinator, in the scope the cursor is in' },
  { keys: 'r   x', does: 'scan now, close the board' },
]
