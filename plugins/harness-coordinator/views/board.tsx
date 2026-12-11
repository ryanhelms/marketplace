// Draws the board. One drawing serves every surface, but for the live view of
// a session: the terminal paints a cell grid in place, and a surface with no
// cell grid draws coloured text in a surface module. Each surface's renderer
// (drawBoardTerminal, drawBoardDesktop) supplies its own live view, and the
// parity contract (lib/features.ts) requires both.
//
// Nothing here decides a size by itself. `layoutBoard` asks lib/layout.ts for
// the rows of each region (`planBoard`) and works out what goes on each row;
// `drawBoard` draws exactly that. Every row is fitted to the pane's width
// (`fitLine`), so no row wraps unless it is prose given rows of its own.

import type { ElementTable, RenderElement } from 'claude-code'

import type { Span } from '../lib/ansi'
import type { ErrorEntry } from '../lib/errors'
import type { Held as HeldRequest } from '../lib/hands'
import {
  clipMiddle,
  clipText,
  displayWidth,
  fitColumns,
  packWidths,
  planBoard,
  windowAt,
  wrapText,
  type BoardPlan,
  type ListWindow,
} from '../lib/layout'
import { HELP, TABS, anchorOf, scopeOfRow, type LevelRow, type Nav, type Tab } from '../lib/nav'
import type { TranscriptRow } from '../lib/transcript'
import type { BoardView, QueueRow, SessionRow, Tally } from '../lib/views'
import { AMBER, BLUE, BROWN, GREEN, RED, lookOf } from './look'
import { PROVIDER_COLUMNS } from '../lib/provider' // provider part
import { drawProvider } from './provider' // provider part

export type BoardHandlers = {
  /** A click on a row: put the cursor there and open it. */
  open: (rowId: string) => Promise<unknown>
  /** A click on a session that needs the person. */
  goTo: (row: QueueRow) => Promise<unknown>
  tab: (tab: Tab) => Promise<unknown>
  /** A click on the coordinator line: open that session. */
  coordinator: () => Promise<unknown>
  /** board part (tree): the `hide` button beside the tabs: stop showing the session. */
  hide: () => Promise<unknown>
  /** Any other control, as the key that does the same. */
  key: (key: string) => Promise<unknown>
  /** Send Ctrl+C to the mirrored pane: a key the engine never hands to a plugin. */
  interrupt: () => Promise<unknown>
  stopTyping: () => Promise<unknown>
  /** Answer the request the watched session holds. */
  reply: (value: string) => Promise<unknown>
  /** Interrupt the watched session's running turn. */
  stop: () => Promise<unknown>
  /**
   * Press one key in a terminal tab with no Enter after it: Escape, Ctrl+C, or
   * what is in the line. The tab is raised for a moment to take it.
   */
  bare: (kind: 'escape' | 'interrupt' | 'line') => Promise<unknown>
  /** Send the shown session a message. */
  message: (text: string) => Promise<unknown>
  copy: (text: string) => Promise<unknown>
  /** Send the shown session a brief over the bus. */
  brief: (text: string) => Promise<unknown>
  /** A press on a "more" mark: move the list, or the shown tab's text, `by` rows; negative is toward the top. */
  scroll: (where: 'list' | 'detail', by: number) => Promise<unknown>
  /** Show or hide the list of recent problems, or forget them. */
  problems: (what: 'open' | 'close' | 'clear') => Promise<unknown>
  // spawn part
  /** A start button on a scope's row: open the box to start a session, or a coordinator, in that scope. */
  startIn: (scopeId: string, role: 'session' | 'coordinator') => Promise<unknown>
  /** The brief is written: ask the person to confirm, then start the session. */
  start: (brief: string) => Promise<unknown>
  /** Close the box without starting anything. */
  startCancel: () => Promise<unknown>
}

/** The live view of the shown session. `cells` feeds a cell grid; `spans` feeds a surface that draws text. */
type MirrorView = {
  key: string
  columns: number
  rows: number
  cells: string
  spans: Span[][]
  /** The mirrored pane's own size; 0 until it is known. */
  width: number
  height: number
  typing: boolean
  /** `tmux`: a pane, which can be typed into. `terminal`: a terminal program's tab, read-only. */
  source: 'tmux' | 'terminal' | 'remote'
  /** The line being written for a terminal tab; absent when the session is not typed into a line at a time. */
  line?: string
}

/** What the layout needs to know of the live view: no cells yet, since their size comes from the layout. */
type MirrorState = Pick<MirrorView, 'width' | 'height' | 'typing' | 'source' | 'line'>

/** Everything the board draws, before any size is decided. */
export type BoardShape = {
  view: BoardView
  nav: Nav
  /** The surface reports clicks: draw controls as buttons to press, not as keys to learn. */
  hasPointer: boolean
  /** The rows of the tree (lib/nav's `levelRows`), top to bottom. */
  rows: LevelRow[]
  cursor: number
  /** The pane's body, in cells, as the surface reports it. */
  columns: number
  height: number
  mirror?: MirrorState | null
  /** The shown session's conversation, when the Transcript tab has read it. */
  transcript?: TranscriptRow[]
  /** The shown session is a Claude session: it has a transcript and can be sent a message. */
  isClaude: boolean
  /** The session shown is the one the board runs in: it is never shown live. */
  isSelf?: boolean
  /** For a Claude session outside tmux: the command that would start it again inside tmux. */
  tmuxCommand?: string
  /** The coordinator of the scope being looked at, or of this folder's scope: shown first. */
  coordinator?: { session: SessionRow; scope: string }
  /** A session driven from inside it: what it last said, and the request it holds. */
  hands?: { key: string; status: string; waitingFor?: string; held: HeldRequest | null; note?: string } | null
  /** The bus, for the shown session: whether it can be reached, and what this session sent it. */
  bus: {
    isAvailable: boolean
    busId?: string
    canBrief: boolean
    whyNot?: string
    sent: { at: number; marker: string; subject: string; ack?: { text: string; tone: 'done' | 'waiting' | 'late' } }[]
  }
  /** The folder the board is limited to; absent when it shows every scope. */
  here?: string
  /** What went wrong lately: the one line for the foot of the board (absent: nothing recent), and every entry kept. */
  problems?: { line?: string; entries: ErrorEntry[] }
}

export type BoardModel = Omit<BoardShape, 'mirror'> & {
  /** Every size, decided once by `layoutBoard`. */
  layout: BoardLayout
  mirror?: MirrorView | null
}

// ---- Sizes -------------------------------------------------------------------

/**
 * The columns a Button takes beside its label on the terminal: `[ label ]`,
 * `h: label` for a plain one with a hotkey, nothing for a plain one without.
 */
const chrome = (isPlain: boolean, hasHotkey: boolean) => (isPlain ? (hasHotkey ? 3 : 0) : 4)

/** One part of a row: its text (with the space or mark that leads it), and how much it matters. */
type Want = {
  id: string
  text: string
  /** Higher stays longer. */
  priority: number
  /** The fewest columns of its text worth showing. Default 4, or the whole text when shorter. */
  min?: number
  /** It is shown whole or not at all. */
  isWhole?: boolean
  /** Columns the element takes beside the text: a Button's brackets. */
  pad?: number
  /** Where a text too long is cut. Default: the end. */
  cut?: 'end' | 'middle' | 'start'
}

/** The last `width` columns of a text. */
function lastColumns(text: string, width: number): string {
  let out = ''
  let used = 0
  for (const char of [...text].reverse()) {
    const next = displayWidth(char)
    if (used + next > width) break
    out = char + out
    used += next
  }
  return out
}

/**
 * Fits the parts of one row into `columns` (lib/layout's `fitColumns`), and
 * answers each part's text as it is to be drawn: whole, cut with an ellipsis,
 * or empty when there was no room for it.
 */
function fitLine(wants: Want[], columns: number): (id: string) => string {
  const present = wants.filter(want => want.text !== '')
  const fitted = fitColumns(
    present.map(want => {
      const width = displayWidth(want.text)
      const pad = want.pad ?? 0
      return { id: want.id, priority: want.priority, min: (want.isWhole ? width : Math.min(width, want.min ?? 4)) + pad, preferred: width + pad }
    }),
    columns,
  )
  const out = new Map<string, string>()
  present.forEach((want, index) => {
    const slot = fitted[index]
    if (!slot || slot.isDropped) return
    const room = slot.width - (want.pad ?? 0)
    if (want.isWhole && room < displayWidth(want.text)) return
    out.set(want.id, want.cut === 'middle' ? clipMiddle(want.text, room) : want.cut === 'start' ? lastColumns(want.text, room) : clipText(want.text, room))
  })
  return id => out.get(id) ?? ''
}

// ---- The footer's controls ---------------------------------------------------

/** One control of the footer: a key and what it does, or (no `letter`) a plain reminder of the arrow keys. */
type Hint = { letter?: string; does: string; priority: number }

const ARROWS = '↑↓ move · → open or fold · ← up the tree'

/** The footer's controls for this state of the board, in the order they are drawn. */
function hintsOf(model: BoardShape): Hint[] {
  const { mirror } = model
  const hasDetail = model.view.detail !== undefined && !model.nav.problems && !model.nav.starting
  const hints: (Hint | false | undefined)[] = [
    !model.hasPointer && { does: ARROWS, priority: 55 },
    { letter: 'h', does: 'up the tree', priority: 100 },
    { letter: 'n', does: 'next needing you', priority: 85 },
    { letter: 'p', does: 'previous', priority: 40 },
    hasDetail &&
      (mirror?.source === 'tmux' || mirror?.line !== undefined) && {
        letter: 't',
        does: mirror?.source === 'remote' ? 'write a prompt' : mirror?.line !== undefined ? 'write a line' : 'type',
        priority: 80,
      },
    hasDetail && model.isClaude && { letter: 'm', does: 'message', priority: 75 },
    hasDetail && model.bus.canBrief && { letter: 'b', does: 'brief', priority: 45 },
    hasDetail && { letter: 'o', does: 'go there', priority: 70 },
    hasDetail && { letter: 'z', does: 'zoom', priority: 65 },
    { letter: '/', does: 'filter', priority: 60 },
    { letter: 'a', does: model.here ? 'all scopes' : 'this folder only', priority: 50 },
    { letter: 'r', does: 'scan now', priority: 48 },
    { letter: '?', does: 'keys', priority: 95 },
    { letter: 'x', does: 'close', priority: 90 },
    // Without a mouse, the letters that move: they go first when rows are short.
    !model.hasPointer && { letter: 'k', does: 'up', priority: 20 },
    !model.hasPointer && { letter: 'j', does: 'down', priority: 19 },
    !model.hasPointer && { letter: 'l', does: 'open or fold', priority: 18 },
    !model.hasPointer && { letter: 'g', does: 'top', priority: 17 },
  ]
  return hints.filter((hint): hint is Hint => Boolean(hint))
}

/** The columns between two controls on a footer line: a space between buttons, ` · ` between keys. */
const hintGap = (hasPointer: boolean) => (hasPointer ? 1 : 3)

/**
 * The footer's controls on at most `maxLines` lines of `columns`. When they do
 * not all fit, the least important are left out, one at a time; the `?` list
 * of keys still names them.
 */
function packHints(hints: Hint[], columns: number, hasPointer: boolean, maxLines: number): Hint[][] {
  if (maxLines <= 0) return []
  const kept = [...hints]
  for (;;) {
    const widths = kept.map(hint => displayWidth(hint.does) + (hint.letter ? chrome(!hasPointer, true) : 0))
    const lines = packWidths(widths, columns, hintGap(hasPointer))
    if (lines.length <= maxLines || kept.length <= 1) {
      return lines.slice(0, maxLines).map(line => line.map(index => kept[index] as Hint))
    }
    let least = 0
    kept.forEach((hint, index) => {
      if (hint.priority < (kept[least] as Hint).priority) least = index
    })
    kept.splice(least, 1)
  }
}

// ---- The shown tab's text ----------------------------------------------------

/**
 * One row of the text under the tabs. The Transcript, Messages, Details and
 * History tabs and the list of problems are each a list of these: the layout
 * windows the list, and a "more" mark scrolls it.
 */
type BodyLine =
  | { kind: 'text'; text: string; isDim?: boolean; color?: string }
  /** A row of the conversation; `who` on the first row of what one side said. */
  | { kind: 'said'; who: TranscriptRow['who']; isFirst: boolean; text: string }
  /** A brief this session sent. */
  | { kind: 'sent'; time: string; marker: string; subject: string; ack?: { text: string; tone: 'done' | 'waiting' | 'late' } }
  | { kind: 'fact'; label: string; value: string }
  /** A button that copies a command: the tmux command (`copy-tmux`), or a background session's (board part, background). */
  | { kind: 'copy'; key: string; label: string; text: string }
  | { kind: 'problem'; time: string; where: string; what: string; isFirst: boolean }
  /** board part (wave 4): a line an Edit or Write call removes (`-`) or adds (`+`); `…` says how many more. */
  | { kind: 'diff'; sign: '-' | '+' | '…'; text: string }

const WHO: Record<TranscriptRow['who'], { label: string; color?: string }> = {
  you: { label: 'you  ', color: GREEN },
  agent: { label: 'agent', color: BLUE },
  tool: { label: 'tool ' },
  peer: { label: 'peer ', color: AMBER },
}
/** The columns before the text of a conversation row: the label and a space. */
const WHO_WIDTH = 6
const FACT_WIDTH = 9
/** The most rows one side's turn, or one problem, takes before it is cut. */
const SAID_ROWS = 12
const PROBLEM_ROWS = 3

const clock = (at: number) => new Date(at).toISOString().slice(11, 16)
const dim = (text: string, columns: number, maxLines = 3): BodyLine[] => wrapText(text, columns, maxLines).map(line => ({ kind: 'text', text: line, isDim: true }))

/** The rows of the list of recent problems, the latest last. */
function problemLines(entries: ErrorEntry[], columns: number): BodyLine[] {
  if (entries.length === 0) return dim('No problems noted.', columns)
  const lines: BodyLine[] = []
  for (const entry of entries) {
    const where = clipText(entry.where, Math.max(8, Math.floor(columns / 3)))
    const lead = WHO_WIDTH + displayWidth(where) + 1
    const what = `${entry.what}${entry.count > 1 ? ` (${entry.count} times)` : ''}`
    wrapText(what, Math.max(8, columns - lead), PROBLEM_ROWS).forEach((text, index) =>
      lines.push({ kind: 'problem', time: clock(entry.last), where, what: text, isFirst: index === 0 }),
    )
  }
  return lines
}

/** spawn part: the facts of a session about to be started, under its brief box. */
function startLines(starting: NonNullable<Nav['starting']>, columns: number): BodyLine[] {
  return [
    { kind: 'fact', label: 'name', value: starting.name },
    { kind: 'fact', label: 'folder', value: starting.folder },
    { kind: 'fact', label: 'runs', value: starting.how === 'tmux' ? 'in a new tmux session' : 'in the background (claude --bg)' },
    ...dim(
      starting.role === 'coordinator'
        ? 'The coordinator role note follows your brief. You see the exact command before it starts.'
        : 'You see the exact command before it starts.',
      columns,
    ),
  ]
}

/**
 * The rows of the shown tab, each at most `columns` wide. The Live tab is not
 * here: it is the live view, or one note (`liveNote`).
 */
function bodyLines(model: BoardShape, columns: number): BodyLine[] {
  const { view, nav } = model
  if (nav.problems) return problemLines(model.problems?.entries ?? [], columns)
  // spawn part: what the box will start. The person sees the name and folder, and cannot change them.
  if (nav.starting) return startLines(nav.starting, columns)
  const detail = view.detail
  if (!detail) return []
  if (nav.tab === 'transcript') {
    if (!model.isClaude) return dim('Only a Claude session keeps a transcript this plugin can read.', columns)
    if (!model.transcript) return dim('Reading its transcript…', columns)
    if (model.transcript.length === 0) return dim('Nothing in its transcript yet.', columns)
    const lines: BodyLine[] = []
    for (const row of model.transcript) {
      wrapText(row.text, Math.max(8, columns - WHO_WIDTH), SAID_ROWS).forEach((text, index) =>
        lines.push({ kind: 'said', who: row.who, isFirst: index === 0, text }),
      )
      // What an Edit or Write call changes, a line a row, cut at the pane's edge.
      if (row.diff) {
        for (const text of row.diff.removed) lines.push({ kind: 'diff', sign: '-', text })
        for (const text of row.diff.added) lines.push({ kind: 'diff', sign: '+', text })
        if (row.diff.more > 0) lines.push({ kind: 'diff', sign: '…', text: `${row.diff.more} more line${row.diff.more === 1 ? '' : 's'}` })
      }
    }
    return lines
  }
  if (nav.tab === 'messages') {
    const { bus } = model
    return [
      ...dim(
        !bus.isAvailable
          ? 'No agent-messaging@1 provider is available, so sessions cannot send each other briefs.'
          : bus.busId
            ? `On the bus as ${bus.busId}.`
            : 'Not on the bus: it does not run this plugin, or runs an older version.',
        columns,
      ),
      ...(bus.isAvailable && !bus.canBrief && bus.whyNot ? dim(bus.whyNot, columns) : []),
      ...(bus.sent.length === 0 ? dim('No brief sent to it from this session.', columns) : []),
      ...bus.sent.map((item): BodyLine => ({ kind: 'sent', time: clock(item.at), marker: item.marker, subject: item.subject, ack: item.ack })),
    ]
  }
  if (nav.tab === 'details') {
    const lines: BodyLine[] = detail.facts.map(fact => ({ kind: 'fact', label: fact.label, value: fact.value }))
    if (model.tmuxCommand) {
      lines.push({ kind: 'text', text: '' })
      lines.push(
        ...dim(
          'To watch and type into this session from the board, run it inside tmux. End the session first: what it is running does not carry over. Then run:',
          columns,
          4,
        ),
      )
      for (const text of wrapText(model.tmuxCommand, columns, 6)) lines.push({ kind: 'text', text })
      lines.push({ kind: 'copy', key: 'copy-tmux', label: 'Copy the command', text: model.tmuxCommand })
    }
    // board part (background): a session in the background is read and opened with its id.
    if (detail.bgId) {
      lines.push({ kind: 'text', text: '' })
      lines.push(...dim('It runs in the background. To print its recent log, run:', columns))
      for (const text of wrapText(`claude logs ${detail.bgId}`, columns, 2)) lines.push({ kind: 'text', text })
      lines.push({ kind: 'copy', key: 'copy-bg-logs', label: 'Copy the logs command', text: `claude logs ${detail.bgId}` })
      lines.push(...dim('To open it, run:', columns))
      for (const text of wrapText(`claude attach ${detail.bgId}`, columns, 2)) lines.push({ kind: 'text', text })
      lines.push({ kind: 'copy', key: 'copy-bg-attach', label: 'Copy the attach command', text: `claude attach ${detail.bgId}` })
    }
    return lines
  }
  if (nav.tab === 'history') {
    return [
      ...(detail.trail ? wrapText(detail.trail, columns, 8).map((text): BodyLine => ({ kind: 'text', text })) : dim('No history yet.', columns)),
      ...dim('One mark per scan, oldest first: ▇ waiting, ▅ working, ▁ idle, · unknown.', columns),
    ]
  }
  return []
}

/** What the Live tab says when it has no live view. */
function liveNote(model: BoardShape): string {
  return `${
    model.isSelf
      ? 'This is the session the board runs in. It is not shown live here.'
      : 'This session runs outside tmux, in a terminal this plugin cannot read.'
  }${model.isClaude ? ' The Transcript tab shows its conversation.' : ''}`
}

// ---- The live view's head ------------------------------------------------------

/** The words above the live view: what it shows, and where the person's keys go. */
function captionOf(mirror: MirrorState, isCropped: boolean): string {
  if (mirror.source === 'remote') {
    return mirror.typing
      ? 'WRITING A PROMPT for this session · Enter submits it there · Esc clears it · Ctrl+] returns to the board'
      : 'Its screen cannot be shown here. t writes a prompt for it.'
  }
  if (mirror.typing && mirror.line !== undefined) return 'WRITING A LINE for this session · Enter sends it · Esc clears it · Ctrl+] returns to the board'
  if (mirror.typing) return 'TYPING into this session · Ctrl+], or Stop typing, returns to the board'
  if (mirror.line !== undefined) return 'live: its terminal tab · t writes a line for it · o goes there'
  if (mirror.source === 'terminal') return 'live, read-only: its terminal tab · press go there to type in it'
  return `live${mirror.width ? ` · ${mirror.width}×${mirror.height}` : ''}${isCropped ? ', cropped' : ''} · t types · o goes there`
}

/** A button of the live view's head: its key, its label, and what it does. */
type HeadButton = { key: string; label: string; act: 'interrupt' | 'stop' | 'line' | 'escape' | 'bareInterrupt' | 'full' }

const STOP: HeadButton = { key: 'stop-typing', label: 'Stop typing', act: 'stop' }
// mirror part: the way into the full-window live view. The mirror's `ui.press` hook takes the press.
const FULL: HeadButton = { key: 'mirror:full', label: 'Full window', act: 'full' }
const LINE_BUTTONS: HeadButton[] = [
  { key: 'bare:line', label: 'send the line', act: 'line' },
  { key: 'bare:escape', label: 'Esc', act: 'escape' },
  { key: 'bare:interrupt', label: 'Ctrl+C', act: 'bareInterrupt' },
  STOP,
]
const LINE_LEAD = 'Without Enter: '
const LINE_WARNING = 'These three bring the tab to the front for a moment. Do not type in Terminal while one is sent.'

/** The rows above the live view, and the rows left for the view itself. */
type HeadLayout = {
  /** Rows of the caption: 0 when the one row there is goes to the screen. */
  caption: number
  /** Buttons on the caption's first row. */
  inline: HeadButton[]
  /** Buttons on a row of their own under the caption. */
  below: HeadButton[]
  /** The line being written, as `› text▏`. */
  hasPrompt: boolean
  /** The buttons that send a key with no Enter, one list per row. */
  lineButtons: HeadButton[][]
  /** Rows of the warning under them. */
  warning: number
  /** Rows of the session's screen; 0 when it has none to show. */
  screen: number
}

/**
 * Shares `room` rows between what stands above the live view and the view.
 * Kept in this order as rows run out: the caption with its way out of typing,
 * one row of the screen, the line being written, its buttons, a roomier
 * caption, the warning. The screen takes every row left.
 */
function headOf(mirror: MirrorState, columns: number, room: number): HeadLayout {
  const head: HeadLayout = { caption: 0, inline: [], below: [], hasPrompt: false, lineButtons: [], warning: 0, screen: 0 }
  const hasScreen = mirror.source !== 'remote'
  const isLine = mirror.typing && mirror.line !== undefined
  let left = Math.max(0, room)
  const take = (rows: number) => {
    const got = Math.max(0, Math.min(rows, left))
    left -= got
    return got
  }
  // One row in all: it is the screen's, unless the person is typing or there is no screen.
  head.caption = left >= 2 || !hasScreen || mirror.typing ? take(1) : 0
  if (hasScreen) head.screen = take(1)
  // mirror part: FULL added, for a session whose keys can go to it (not a prompt for a remote one),
  // typing or not: it is also the way in from the read-only view.
  const canFull = mirror.source === 'tmux' || (mirror.source === 'terminal' && mirror.line !== undefined)
  const buttons: HeadButton[] = !mirror.typing ? (canFull ? [FULL] : []) : isLine ? (mirror.source === 'remote' ? [STOP] : [FULL, STOP]) : [{ key: 'interrupt', label: 'Ctrl+C', act: 'interrupt' }, FULL, STOP]
  if (isLine) {
    head.hasPrompt = take(1) === 1
    const wanted = mirror.source === 'remote' ? [STOP] : LINE_BUTTONS
    const lead = mirror.source === 'remote' ? 0 : displayWidth(LINE_LEAD)
    const widths = wanted.map((button, index) => displayWidth(button.label) + chrome(false, false) + (index === 0 ? lead : 0))
    const lines = packWidths(widths, columns, 1)
    if (lines.length <= left) head.lineButtons = lines.slice(0, take(lines.length)).map(line => line.map(index => wanted[index] as HeadButton))
  }
  // The way out of typing is on the caption's row, unless a row of buttons below already holds it.
  const isStopBelow = head.lineButtons.some(line => line.includes(STOP))
  const shown = buttons.filter(button => !(button === STOP && isStopBelow))
  const buttonsWidth = shown.reduce((sum, button) => sum + 1 + displayWidth(button.label) + chrome(false, false), 0)
  const caption = captionOf(mirror, true)
  const fitsOneRow = displayWidth(caption) + buttonsWidth <= columns
  if (head.caption === 0 || fitsOneRow || left < 3) head.inline = shown
  else {
    // Room to spare: the caption in full on rows of its own, the buttons under it.
    if (shown.length > 0 && take(1) === 1) head.below = shown
    else head.inline = shown
    head.caption += take(Math.min(2, wrapText(caption, columns, 3).length) - 1)
  }
  if (isLine && mirror.source !== 'remote' && head.lineButtons.length > 0 && left >= 4) {
    head.warning = take(Math.min(2, wrapText(LINE_WARNING, columns, 2).length))
  }
  if (hasScreen) head.screen += take(left)
  return head
}

// ---- The layout ----------------------------------------------------------------

const MAX_COLUMNS = 240
const MAX_SCREEN_ROWS = 200
/** The note under the message box and the brief box. */
const COMPOSER_NOTE =
  'It arrives as a message from this session, not as your typing, so it cannot answer a question the session is asking. Esc closes this.'
const BRIEF_NOTE = 'A brief goes via the active agent-messaging@1 provider to the session, which is woken to read it. Its first line is the subject. Esc closes this.'
/** spawn part: the note under the box that starts a session. */
const START_NOTE = 'What the new session should do. It starts in the default permission mode. Esc closes this.'
const UNANSWERED = 'Asked to watch it from inside. No answer yet.'
const DRIVEN = 'Driven from inside the session'

/** Every size the board is drawn at. Worked out once for a drawing, by `layoutBoard`. */
type BoardLayout = {
  plan: BoardPlan
  /** The pane's width, as used: never more than `MAX_COLUMNS`. */
  columns: number
  /** The footer's controls, one list per row drawn. */
  footer: Hint[][]
  /** How many sessions that need the person are listed, and whether a row says how many more there are. */
  queue: { shown: number; hasMoreRow: boolean }
  /** The box of the session driven from inside: the request's text, row by row, and whether all of it shows. */
  held: { text: string[]; isWhole: boolean; options: number[][]; status: string[]; statusText: string }
  /** Rows of the message box or the brief box, taken from the top of the shown tab's room. */
  box: number
  /** The live view's head and screen; absent when the Live tab has no live view. */
  head?: HeadLayout
  /** The shown tab's text and the window on it; `rows` is 0 when the Live tab is shown. */
  body: { lines: BodyLine[]; rows: number; window: ListWindow & { scroll: number; max: number } }
  /** The first row of the shown session's part of the pane; absent when there is none. */
  detailTop?: number
}

/** How many footer rows a pane of this height may spend on controls. */
const footerCap = (rows: number) => (rows >= 30 ? 3 : rows >= 16 ? 2 : 1)

/**
 * Decides every size of one drawing: the rows of each region (lib/layout's
 * `planBoard`), then what goes on them. Pure. The hooks call it to learn how
 * large the live view is before they fill it; `drawBoard` draws what it says.
 */
export function layoutBoard(model: BoardShape): BoardLayout {
  const { view, nav, mirror } = model
  const columns = Math.max(0, Math.min(MAX_COLUMNS, Math.floor(model.columns)))
  const isProblems = nav.problems === true
  // spawn part: the box that starts a session takes the place of a shown session, as the problems do.
  const isStarting = nav.starting !== undefined
  const detail = isProblems || isStarting ? undefined : view.detail
  const hasDetail = detail !== undefined || isProblems || isStarting
  const isLive = detail !== undefined && nav.tab === 'live'
  const live = isLive && mirror ? mirror : undefined
  const isTyping = live?.typing === true
  const hands = detail && model.hands && model.hands.key === detail.key ? model.hands : undefined
  const request = hands?.held ?? undefined

  // The held request: its title, its text in full, its buttons. Or one line of status.
  const requestText = request?.detail ? wrapText(request.detail, columns, 400) : []
  const optionWidths = request && request.kind !== 'permission' ? request.options.map(option => Math.min(40, displayWidth(option)) + chrome(false, false)) : []
  const optionLines = request ? (request.kind === 'permission' ? [[0]] : packWidths(optionWidths, columns, 1)) : []
  const interruptWidth = 1 + displayWidth('Interrupt') + chrome(false, false)
  const statusText = hands && !request ? (hands.note ? hands.note : hands.status === 'unknown' ? UNANSWERED : DRIVEN) : ''
  const status = statusText ? wrapText(statusText, Math.max(8, columns - interruptWidth), 4) : []
  const heldLines = request ? 1 + requestText.length + Math.max(1, optionLines.length) : status.length

  const hints = nav.help ? [] : isTyping ? [] : hintsOf(model)
  // While the person types into the session the footer is one line that says so.
  const footerWanted = isTyping ? 1 : packHints(hints, columns, model.hasPointer, footerCap(model.height)).length
  const waiting = view.queue.length
  const plan = planBoard({
    columns,
    rows: model.height,
    listCount: model.rows.length,
    selectedIndex: model.cursor,
    hasDetail,
    hasHeld: hands !== undefined,
    hasCoordinatorLine: model.coordinator !== undefined,
    footerLines: footerWanted,
    isTypingBarShown: isTyping,
    queueLines: Math.min(3, waiting) + (waiting > 3 ? 1 : 0),
    heldLines,
    hasProblems: Boolean(model.problems?.line),
    isZoomed: nav.zoom && hasDetail,
    // The line above the tree shows the filter, and only while there is one.
    hasCrumbs: nav.isFiltering || nav.filter !== '',
  })
  const none = { lines: [], rows: 0, window: windowAt(0, 0, 0, 'top') }
  if (plan.kind !== 'board') {
    return { plan, columns, footer: [], queue: { shown: 0, hasMoreRow: false }, held: { text: [], isWhole: true, options: [], status: [], statusText: '' }, box: 0, body: none }
  }
  const { regions } = plan

  const given = regions.queue
  const queue = waiting <= given ? { shown: waiting, hasMoreRow: false } : given >= 2 ? { shown: given - 1, hasMoreRow: true } : { shown: given, hasMoreRow: false }

  // The request's text gets what the box has beyond its title and its buttons.
  const textRows = Math.max(0, regions.held - 1 - Math.max(1, optionLines.length))
  const held = {
    text: request?.detail ? wrapText(request.detail, columns, textRows) : [],
    isWhole: requestText.length <= textRows,
    options: optionLines,
    status: status.slice(0, regions.held),
    statusText,
  }

  const hasBox = (detail !== undefined && (nav.composing || nav.briefing)) || isStarting
  const note = isStarting ? START_NOTE : nav.briefing && !nav.composing ? BRIEF_NOTE : COMPOSER_NOTE
  // The box keeps a row of the tab under it where it can; its note goes first.
  const box = hasBox ? Math.max(Math.min(1, regions.detail), Math.min(regions.detail - 1, 1 + Math.min(2, wrapText(note, columns, 2).length))) : 0
  const room = regions.detail - box

  const head = live ? headOf(live, columns, room + regions.typingBar) : undefined
  if (head) head.screen = Math.min(MAX_SCREEN_ROWS, head.screen)
  const lines = isLive ? [] : bodyLines(model, columns)
  const rows = isLive ? 0 : room
  const anchor = isStarting ? 'top' : (anchorOf(nav) ?? 'top')
  const body = { lines, rows, window: windowAt(lines.length, rows, nav.scroll ?? 0, anchor) }

  const detailTop = !hasDetail
    ? undefined
    : regions.coordinator + regions.header + regions.queue + (plan.rules.aboveList ? 1 : 0) + regions.crumbs + regions.list + (plan.rules.aboveDetail ? 1 : 0)
  return {
    plan,
    columns,
    footer: isTyping ? [] : packHints(hints, columns, model.hasPointer, regions.footer),
    queue,
    held,
    box,
    head,
    body,
    detailTop,
  }
}

// ---- Drawing -------------------------------------------------------------------

/** The terminal's board: the live view is a cell grid, repainted in place. */
export function drawBoardTerminal(ui: ElementTable<'terminal'>, model: BoardModel, on: BoardHandlers) {
  const { mirror } = model
  return drawBoard(
    ui,
    model,
    on,
    mirror && mirror.rows > 0 && <ui.Raster key={mirror.key} columns={mirror.columns} rows={mirror.rows} cells={mirror.cells} />,
  )
}

/** The desktop's board: the live view is a surface module that draws coloured text and hears keys. */
export function drawBoardDesktop(ui: ElementTable<'desktop'>, model: BoardModel, on: BoardHandlers) {
  const { mirror } = model
  return drawBoard(
    ui,
    model,
    on,
    mirror && mirror.rows > 0 && <ui.Client key={mirror.key} module="./mirror-client.tsx" props={{ rows: mirror.spans }} autoFocus />,
  )
}

/** `screen`: the surface's own live view of the shown session, when it has a pane. */
function drawBoard(ui: ElementTable, model: BoardModel, on: BoardHandlers, screen: RenderElement | null | undefined | false) {
  const { Box, Button, Input, Text } = ui
  const { view, nav, rows, cursor, mirror, layout } = model
  const { plan } = layout
  const width = layout.columns

  // ---- Too small ----
  if (plan.kind !== 'board') {
    return (
      <Text wrap="truncate-end">
        {clipText(`Too small. Make this pane at least ${plan.minColumns} columns wide and ${plan.minRows} rows tall: widen the terminal, or drag the pane's edge.`, Math.max(1, width))}
      </Text>
    )
  }
  const { regions } = plan
  const rule = '─'.repeat(width)

  // ---- Helpers ----
  const badgesOf = (tally: Tally) =>
    [
      tally.waiting > 0 ? ` ◆${tally.waiting}` : '',
      tally.stalled > 0 ? ` ▲${tally.stalled}` : '',
      tally.working > 0 ? ` ●${tally.working}` : '',
      tally.idle + tally.unknown > 0 ? ` ○${tally.idle + tally.unknown}` : '',
    ] as const

  // A control. With a mouse it is a button to press; without one it reads as
  // the key that presses it. The letter works either way.
  const hint = (item: Hint, isFirst: boolean) => {
    const letter = item.letter
    if (!letter) {
      return (
        <Box key="hint:arrows">
          <Text dimColor>{clipText(item.does, width)}</Text>
        </Box>
      )
    }
    const does = clipText(item.does, width - chrome(!model.hasPointer, true))
    return (
      <Box key={`hint:${letter}`}>
        {!isFirst && <Text dimColor>{model.hasPointer ? ' ' : ' · '}</Text>}
        {model.hasPointer ? (
          <Button key={`key:${letter}`} hotkey={letter} label={does} onPress={() => on.key(letter)} />
        ) : (
          <Button key={`key:${letter}`} hotkey={letter} plain dimColor label={does} onPress={() => on.key(letter)} />
        )}
      </Box>
    )
  }

  // A "more" mark: how many rows are out of sight that way, and a press that brings a page of them in.
  // Narrow panes get the short form, with no brackets.
  const isMarkPlain = !model.hasPointer || width < 32
  const markLabel = (isUp: boolean, count: number) => (width >= 48 ? `${isUp ? '▲' : '▼'} ${count} more` : `${isUp ? '▲' : '▼'}${count}`)
  const markWidth = (label: string) => 1 + displayWidth(label) + chrome(isMarkPlain, false)
  const mark = (where: 'list' | 'detail', isUp: boolean, count: number, page: number) => {
    const by = Math.max(1, page - 1) * (isUp ? -1 : 1)
    const label = markLabel(isUp, count)
    return (
      <Box key={`mark:${where}:${isUp ? 'up' : 'down'}`}>
        <Text> </Text>
        {isMarkPlain ? (
          <Button key={`${where}:${isUp ? 'up' : 'down'}`} plain dimColor label={label} onPress={() => on.scroll(where, by)} />
        ) : (
          <Button key={`${where}:${isUp ? 'up' : 'down'}`} label={label} onPress={() => on.scroll(where, by)} />
        )}
      </Box>
    )
  }
  /** The marks a row of a window carries: up on its first row, down on its last. */
  const marksFor = (where: 'list' | 'detail', window: ListWindow, index: number, page: number) => {
    const up = index === window.from && window.above > 0 ? window.above : 0
    const down = index === window.to - 1 && window.below > 0 ? window.below : 0
    return {
      width: (up ? markWidth(markLabel(true, up)) : 0) + (down ? markWidth(markLabel(false, down)) : 0),
      elements: [up ? mark(where, true, up, page) : null, down ? mark(where, false, down, page) : null],
    }
  }

  // ---- The list's rows: a tree ----
  // The guides before a row, cut from the left in a narrow pane so that the row itself still shows.
  const guideOf = (row: LevelRow) => lastColumns(row.guide, Math.max(0, Math.floor(width / 3)))

  const sessionRow = (row: Extract<LevelRow, { kind: 'session' }>, isAtCursor: boolean, index: number) => {
    const session = row.session
    const look = lookOf(session.state, session.isStalled)
    const guide = guideOf(row)
    const notes = [
      session.role === 'free' ? '' : session.role,
      session.kind === 'claude' ? '' : session.kind,
      session.isSelf ? 'this session' : '',
    ].filter(Boolean)
    const marks = marksFor('list', plan.window, index, regions.list)
    // The cursor, the guides and the mark take their columns; the rest is fitted.
    const fit = fitLine(
      [
        { id: 'name', text: session.name, priority: 90, min: 6, cut: 'middle' },
        { id: 'state', text: ` ${look.word} ${session.age}`, priority: 80, isWhole: true },
        // board part (background): a word, so that it reads without colour.
        { id: 'bg', text: session.isBackground ? ' bg' : '', priority: 85, isWhole: true },
        // What a session that needs the person waits for.
        { id: 'detail', text: session.detail ? ` · ${session.detail}` : '', priority: 70, min: 8 },
        { id: 'notes', text: notes.length ? ` · ${notes.join(' · ')}` : '', priority: 40, min: 8 },
        { id: 'trail', text: session.trail ? ` ${session.trail.slice(-10)}` : '', priority: 30, min: 4, cut: 'start' },
        { id: 'model', text: session.model ? ` · ${session.model}` : '', priority: 10, isWhole: true }, // provider part
      ],
      width - 4 - displayWidth(guide) - PROVIDER_COLUMNS - marks.width, // provider part: the provider's mark takes two
    )
    return (
      <Box key={`line:${session.key}`}>
        <Button key={`row:${session.key}`} plain onPress={() => on.open(session.key)}>
          <Text color={look.color}>{isAtCursor ? '▸' : ' '} </Text>
          <Text dimColor>{guide}</Text>
          {drawProvider(ui, session.provider, session.key) /* provider part */}
          {/* The coordinator of the scope is marked ◉; any other session by its state. */}
          <Text color={row.isLead ? BROWN : look.color} dimColor={!row.isLead && !look.color}>
            {row.isLead ? '◉' : look.glyph}{' '}
          </Text>
          <Text bold={isAtCursor || session.isSelected} inverse={session.isSelected} color={row.isLead ? BROWN : undefined}>
            {fit('name')}
          </Text>
          <Text color={look.color} dimColor={!look.color}>
            {fit('state')}
          </Text>
          <Text dimColor>{fit('bg')}</Text>
          <Text color={look.color}>{fit('detail')}</Text>
          <Text dimColor>
            {fit('notes')}
            {fit('trail')}
            {fit('model') /* provider part */}
          </Text>
        </Button>
        {marks.elements}
      </Box>
    )
  }

  // spawn part: the start buttons go on the row of the scope the cursor is in, beside the row's own
  // button. Without a mouse they read as the keys that do the same: s, and S for a coordinator.
  const cursorScope = nav.starting ? undefined : scopeOfRow(view, rows[cursor])
  // The longest labels that leave the row its name: shorter ones in a narrow pane, then the
  // session's alone, then none (the keys still work).
  const START_LABELS = model.hasPointer
    ? [['start session', 'start coordinator'], ['start', 'coord'], ['start']]
    : [['s start', 'S coordinator'], ['s', 'S'], ['s']]
  const startButtons = (row: Extract<LevelRow, { kind: 'scope' }>, room: number) => {
    const none = { width: 0, elements: [] as RenderElement[] }
    const can = cursorScope?.id === row.scope.id ? row.scope.canStart : undefined
    if (!can) return none
    const widthOf = (labels: string[]) => labels.reduce((sum, label) => sum + 1 + displayWidth(label) + chrome(!model.hasPointer, false), 0)
    const labels = START_LABELS.map(set => set.slice(0, can === 'both' ? 2 : 1)).find(set => widthOf(set) <= room)
    if (!labels) return none
    const wanted = labels.map((label, index) =>
      index === 0 ? { key: 'start:session', role: 'session' as const, label } : { key: 'start:coordinator', role: 'coordinator' as const, label },
    )
    return {
      width: widthOf(labels),
      elements: wanted.map(item => (
        <Box key={`${item.key}-box`}>
          <Text> </Text>
          {model.hasPointer ? (
            <Button key={item.key} label={item.label} onPress={() => on.startIn(row.scope.id, item.role)} />
          ) : (
            <Button key={item.key} plain dimColor label={item.label} onPress={() => on.startIn(row.scope.id, item.role)} />
          )}
        </Box>
      )),
    }
  }

  const scopeRow = (row: Extract<LevelRow, { kind: 'scope' }>, isAtCursor: boolean, index: number) => {
    const marks = marksFor('list', plan.window, index, regions.list)
    const guide = guideOf(row)
    // The name keeps 8 columns at least.
    const starts = startButtons(row, width - 6 - displayWidth(guide) - marks.width - 8)
    const [waiting, stalled, working, idle] = badgesOf(row.scope.tally)
    // ▾ open, ▹ folded: pressing the row, → or Enter switches it. A scope with nothing in it has no mark.
    const fold = !row.hasContents ? '  ' : row.isOpen ? '▾ ' : '▹ '
    const fit = fitLine(
      [
        { id: 'name', text: row.scope.name, priority: 90, min: 6, cut: 'middle' },
        {
          id: 'lead',
          text: row.scope.coordinator ? ` ${row.scope.coordinator}` : row.scope.isVacant ? ' no coordinator' : ` ${row.sessions} session${row.sessions === 1 ? '' : 's'}`,
          priority: 50,
          min: 6,
        },
        { id: 'waiting', text: waiting, priority: 80, isWhole: true },
        { id: 'stalled', text: stalled, priority: 79, isWhole: true },
        { id: 'working', text: working, priority: 60, isWhole: true },
        { id: 'idle', text: idle, priority: 59, isWhole: true },
        { id: 'folded', text: row.isOpen || !row.hasContents ? '' : ' · folded', priority: 20, isWhole: true },
      ],
      width - 6 - displayWidth(guide) - marks.width - starts.width,
    )
    return (
      <Box key={`line:${row.id}`}>
        <Button key={`row:${row.id}`} plain onPress={() => on.open(row.id)}>
          <Text color={GREEN}>{isAtCursor ? '▸' : ' '} </Text>
          <Text dimColor>{guide}</Text>
          <Text color={GREEN}>{fold}▣ </Text>
          <Text bold>{fit('name')}</Text>
          <Text color={row.scope.coordinator ? GREEN : row.scope.isVacant ? AMBER : undefined} dimColor={!row.scope.coordinator && !row.scope.isVacant}>
            {fit('lead')}
          </Text>
          <Text color={AMBER}>{fit('waiting')}</Text>
          <Text color={RED}>{fit('stalled')}</Text>
          <Text color={BLUE}>{fit('working')}</Text>
          <Text dimColor>
            {fit('idle')}
            {fit('folded')}
          </Text>
        </Button>
        {starts.elements}
        {marks.elements}
      </Box>
    )
  }

  // The list shows the window of rows the plan gives: it keeps the cursor in view.
  const shown = rows.slice(plan.window.from, plan.window.to)

  // ---- The tabs line (or the title of the list of problems) ----
  const detail = nav.problems || nav.starting ? undefined : view.detail
  const starting = nav.starting
  const tabsWidth = (isShort: boolean) =>
    TABS.reduce((sum, tab, index) => sum + (index > 0 ? 1 : 0) + (isShort && tab.id !== nav.tab ? 1 : displayWidth(tab.label)) + chrome(true, true), 0)
  // All five in full; else the others by their first letter; else the shown one alone. The keys 1 to 5 and Tab work in each.
  // board part (tree): the `hide` button at the end of the line stops showing the session; Esc does the same.
  const hideWidth = 1 + displayWidth('hide') + chrome(!model.hasPointer, false)
  const tabsRoom = width - hideWidth
  const tabsForm = tabsWidth(false) <= tabsRoom ? 'full' : tabsWidth(true) <= tabsRoom ? 'short' : 'one'
  const tabsUsed = tabsForm === 'one' ? displayWidth(TABS.find(tab => tab.id === nav.tab)?.label ?? '') + chrome(true, true) : tabsWidth(tabsForm === 'short')
  // spawn part: the box that starts a session has a title line of its own, with the way out.
  const startTitle = starting && `Start ${starting.role === 'coordinator' ? 'a coordinator' : 'a session'} in ${starting.scopeName}`
  const tabs = starting ? (
    <Box>
      <Text bold>{clipText(startTitle ?? '', Math.max(1, width - 1 - displayWidth('cancel') - chrome(!model.hasPointer, false)))}</Text>
      <Text> </Text>
      {model.hasPointer ? (
        <Button key="start:cancel" label="cancel" onPress={() => on.startCancel()} />
      ) : (
        <Button key="start:cancel" plain dimColor label="cancel" onPress={() => on.startCancel()} />
      )}
    </Box>
  ) : nav.problems ? (
    <Box>
      <Text bold>{clipText(`Problems · ${model.problems?.entries.length ?? 0}`, Math.max(1, width - 1 - displayWidth('close') - chrome(!model.hasPointer, false)))}</Text>
      <Text> </Text>
      {model.hasPointer ? (
        <Button key="problems:close" label="close" onPress={() => on.problems('close')} />
      ) : (
        <Button key="problems:close" plain dimColor label="close" onPress={() => on.problems('close')} />
      )}
    </Box>
  ) : (
    detail && (
      <Box>
        {TABS.filter(tab => tabsForm !== 'one' || tab.id === nav.tab).map((tab, index) => (
          <Box key={`tab:${tab.id}`}>
            {index > 0 && <Text> </Text>}
            <Button key={`tab-press:${tab.id}`} hotkey={String(TABS.indexOf(tab) + 1)} plain onPress={() => on.tab(tab.id)}>
              <Text inverse={nav.tab === tab.id} bold={nav.tab === tab.id} dimColor={nav.tab !== tab.id}>
                {tabsForm === 'short' && tab.id !== nav.tab ? tab.label.slice(0, 1) : tab.label}
              </Text>
            </Button>
          </Box>
        ))}
        {tabsRoom - tabsUsed - 2 >= 6 && <Text bold>{`  ${clipMiddle(detail.name, tabsRoom - tabsUsed - 2)}`}</Text>}
        {tabsUsed + hideWidth <= width && (
          <Box key="hide-box">
            <Text> </Text>
            {model.hasPointer ? (
              <Button key="hide" label="hide" onPress={() => on.hide()} />
            ) : (
              <Button key="hide" plain dimColor label="hide" onPress={() => on.hide()} />
            )}
          </Box>
        )}
      </Box>
    )
  )

  // ---- The live view: its head (the typing bar), then the session's screen ----
  const head = layout.head
  const headButton = (button: HeadButton) => (
    <Button
      key={button.key}
      label={button.label}
      onPress={() =>
        button.act === 'interrupt'
          ? on.interrupt()
          : // mirror part: only reached if no hook took the press; `f` is the same way in, as a key.
            button.act === 'full'
            ? on.key('f')
            : button.act === 'stop'
            ? on.stopTyping()
            : on.bare(button.act === 'line' ? 'line' : button.act === 'escape' ? 'escape' : 'interrupt')
      }
    />
  )
  const headButtonsWidth = (buttons: HeadButton[]) => buttons.reduce((sum, button) => sum + 1 + displayWidth(button.label) + chrome(false, false), 0)
  const caption = mirror && captionOf(mirror, mirror.width > mirror.columns || mirror.height > mirror.rows)
  const live = mirror && head && (
    <Box flexDirection="column">
      {/* The typing bar: where the person's keys go, and the way back to the board. */}
      {head.caption > 0 && caption && (
        <Box>
          {head.caption === 1 ? (
            <Text color={mirror.typing ? AMBER : undefined} bold={mirror.typing} dimColor={!mirror.typing} wrap="truncate-end">
              {clipText(caption, Math.max(1, width - headButtonsWidth(head.inline)))}
            </Text>
          ) : (
            <Text color={mirror.typing ? AMBER : undefined} bold={mirror.typing} dimColor={!mirror.typing} wrap="wrap" maxLines={head.caption}>
              {caption}
            </Text>
          )}
          {head.inline.map(button => (
            <Box key={`head:${button.key}`}>
              <Text> </Text>
              {headButton(button)}
            </Box>
          ))}
        </Box>
      )}
      {head.below.length > 0 && (
        <Box>
          {head.below.map((button, index) => (
            <Box key={`head:${button.key}`}>
              {index > 0 && <Text> </Text>}
              {headButton(button)}
            </Box>
          ))}
        </Box>
      )}
      {head.hasPrompt && (
        <Text wrap="truncate-end">
          <Text color={AMBER}>› </Text>
          {lastColumns(mirror.line ?? '', Math.max(1, width - 3))}
          <Text color={AMBER}>▏</Text>
        </Text>
      )}
      {head.lineButtons.map((line, row) => (
        <Box key={`line-buttons:${row}`}>
          {row === 0 && mirror.source !== 'remote' && <Text dimColor>{LINE_LEAD}</Text>}
          {line.map((button, index) => (
            <Box key={`head:${button.key}`}>
              {index > 0 && <Text> </Text>}
              {headButton(button)}
            </Box>
          ))}
        </Box>
      ))}
      {head.warning > 0 && (
        <Text dimColor wrap="wrap" maxLines={head.warning}>
          {LINE_WARNING}
        </Text>
      )}
      {head.screen > 0 && screen}
    </Box>
  )

  // ---- The shown tab's text: a window on its rows ----
  const bodyLine = (line: BodyLine, room: number) => {
    if (line.kind === 'said') {
      return (
        <Text>
          <Text color={WHO[line.who].color} dimColor={!WHO[line.who].color}>
            {line.isFirst ? WHO[line.who].label : ' '.repeat(WHO_WIDTH - 1)}{' '}
          </Text>
          <Text dimColor={line.who === 'tool'}>{clipText(line.text, room - WHO_WIDTH)}</Text>
        </Text>
      )
    }
    if (line.kind === 'diff') {
      // The sign says it without colour: red for a removed line, green for an added one.
      const color = line.sign === '-' ? RED : line.sign === '+' ? GREEN : undefined
      return (
        <Text>
          <Text>{' '.repeat(WHO_WIDTH)}</Text>
          <Text color={color} dimColor={!color}>
            {clipText(`${line.sign} ${line.text}`, Math.max(1, room - WHO_WIDTH))}
          </Text>
        </Text>
      )
    }
    if (line.kind === 'sent') {
      const fit = fitLine(
        [
          { id: 'time', text: `${line.time} `, priority: 50, isWhole: true },
          { id: 'marker', text: `${line.marker} `, priority: 60, min: 4 },
          { id: 'subject', text: line.subject, priority: 90, min: 6 },
          { id: 'ack', text: line.ack ? ` · ${line.ack.text}` : '', priority: 70, min: 6 },
        ],
        room,
      )
      const ack = line.ack
      return (
        <Text>
          <Text dimColor>{fit('time')}</Text>
          <Text color={BLUE}>{fit('marker')}</Text>
          {fit('subject')}
          {ack && (
            <Text color={ack.tone === 'done' ? GREEN : ack.tone === 'late' ? AMBER : undefined} dimColor={ack.tone === 'waiting'}>
              {fit('ack')}
            </Text>
          )}
        </Text>
      )
    }
    if (line.kind === 'fact') {
      return (
        <Text>
          <Text dimColor>{line.label.padEnd(FACT_WIDTH)}</Text>
          {clipText(line.value, room - FACT_WIDTH)}
        </Text>
      )
    }
    if (line.kind === 'copy') {
      return (
        <Box>
          <Button key={line.key} label={clipText(line.label, Math.max(1, room - chrome(false, false)))} onPress={() => on.copy(line.text)} />
        </Box>
      )
    }
    if (line.kind === 'problem') {
      const lead = line.isFirst ? `${line.time} ` : ' '.repeat(WHO_WIDTH)
      return (
        <Text>
          <Text dimColor>{lead}</Text>
          <Text color={AMBER}>{line.isFirst ? `${line.where} ` : ' '.repeat(displayWidth(line.where) + 1)}</Text>
          {clipText(line.what, room - WHO_WIDTH - displayWidth(line.where) - 1)}
        </Text>
      )
    }
    return (
      <Text dimColor={line.isDim} color={line.color}>
        {clipText(line.text, room)}
      </Text>
    )
  }
  const { window } = layout.body
  const text = (detail || nav.problems || starting) && layout.body.rows > 0 && (
    <Box flexDirection="column">
      {layout.body.lines.slice(window.from, window.to).map((line, offset) => {
        const marks = marksFor('detail', window, window.from + offset, layout.body.rows)
        return marks.width === 0 ? (
          bodyLine(line, width)
        ) : (
          <Box>
            {bodyLine(line, width - marks.width)}
            {marks.elements}
          </Box>
        )
      })}
    </Box>
  )

  const body =
    detail && nav.tab === 'live'
      ? (live ??
        (regions.detail - layout.box > 0 && (
          <Text dimColor wrap="wrap" maxLines={regions.detail - layout.box}>
            {liveNote(model)}
          </Text>
        )))
      : text

  // ---- The session driven from inside: the request it holds, or that it is watched ----
  const held = model.hands?.held
  const handsBox = detail && model.hands && model.hands.key === detail.key && regions.held > 0 && (
    <Box flexDirection="column">
      {held ? (
        <Box flexDirection="column">
          <Text color={AMBER} bold wrap="truncate-end">
            {clipText(`◆ ${held.kind === 'permission' ? `It asks to use ${held.title}` : held.title}`, width)}
          </Text>
          {/* Shown whole: a request is allowed only by someone who has read all of it. */}
          {layout.held.text.map(line => (
            <Text>{line}</Text>
          ))}
          {regions.held >= 2 &&
            (held.kind === 'permission' ? (
              <Box>
                {held.options.includes('allow') && layout.held.isWhole && (
                  <Box key="hands-allow-box">
                    <Button key="hands:allow" hotkey="y" label="Allow once" variant="primary" onPress={() => on.reply('allow')} />
                    <Text> </Text>
                  </Box>
                )}
                <Button key="hands:deny" hotkey="d" label="Deny" onPress={() => on.reply('deny')} />
                {!layout.held.isWhole && <Text dimColor>{clipText(' Not all of it fits: make the pane taller to allow it.', Math.max(0, width - 8))}</Text>}
              </Box>
            ) : (
              layout.held.options.slice(0, Math.max(1, regions.held - 1 - layout.held.text.length)).map((line, row) => (
                <Box key={`hands-options:${row}`}>
                  {line.map((index, place) => (
                    <Box key={`hands-option-box:${index}`}>
                      {place > 0 && <Text> </Text>}
                      <Button
                        key={`hands:option:${index}`}
                        label={clipText(held.options[index] ?? '', Math.max(1, Math.min(40, width - chrome(false, false))))}
                        onPress={() => on.reply(held.options[index] ?? '')}
                      />
                    </Box>
                  ))}
                </Box>
              ))
            ))}
        </Box>
      ) : (
        layout.held.status.length > 0 && (
          // One text, so that the sentence reads whole; it wraps on the rows the layout gave it.
          <Box>
            <Text dimColor wrap="wrap" maxLines={layout.held.status.length}>
              {layout.held.statusText}
            </Text>
            <Text> </Text>
            <Button key="hands:interrupt" label="Interrupt" onPress={() => on.stop()} />
          </Box>
        )
      )}
    </Box>
  )

  // ---- The brief box and the message box: rows taken from the top of the tab ----
  const briefBox = detail && nav.briefing && layout.box > 0 && (
    <Box flexDirection="column">
      {model.bus.canBrief ? (
        <Input
          key="brief"
          placeholder={`A brief for ${clipMiddle(detail.name, 30)}`}
          submitLabel="Send brief"
          autoFocus
          onSubmit={value => {
            void on.brief(value)
          }}
        />
      ) : (
        <Text color={AMBER} wrap="truncate-end">
          {clipText(model.bus.whyNot ?? 'No agent-messaging@1 provider is available.', width)}
        </Text>
      )}
      {layout.box > 1 && (
        <Text dimColor wrap="wrap" maxLines={layout.box - 1}>
          {BRIEF_NOTE}
        </Text>
      )}
    </Box>
  )

  // spawn part: the brief of the session to start. Its name and folder are shown under it, fixed.
  const startBox = starting && layout.box > 0 && (
    <Box flexDirection="column">
      <Input
        key="start:brief"
        placeholder={starting.role === 'coordinator' ? `A brief for ${clipMiddle(starting.name, 30)}, or nothing` : `A brief for ${clipMiddle(starting.name, 30)}`}
        submitLabel="Review"
        autoFocus
        onSubmit={value => {
          void on.start(value)
        }}
      />
      {layout.box > 1 && (
        <Text dimColor wrap="wrap" maxLines={layout.box - 1}>
          {START_NOTE}
        </Text>
      )}
    </Box>
  )

  const composer = detail && nav.composing && layout.box > 0 && (
    <Box flexDirection="column">
      <Input
        key="message"
        placeholder={`A message to ${clipMiddle(detail.name, 30)}`}
        submitLabel="Send"
        autoFocus
        onSubmit={value => {
          void on.message(value)
        }}
      />
      {layout.box > 1 && (
        <Text dimColor wrap="wrap" maxLines={layout.box - 1}>
          {COMPOSER_NOTE}
        </Text>
      )}
    </Box>
  )

  // ---- The list of keys: taller than a short pane, which the engine then scrolls ----
  if (nav.help) {
    return (
      <Box flexDirection="column">
        <Text bold>Keys</Text>
        {HELP.filter(line => !line.keys.startsWith('s ') || view.scopes.some(scope => scope.canStart)).map(line => (
          <Text wrap="truncate-end">
            <Text color={BLUE}>{clipText(line.keys.padEnd(20), Math.max(1, width))}</Text>
            {clipText(line.does, Math.max(0, width - 20))}
          </Text>
        ))}
        <Text dimColor>{clipText('Esc or ? closes this.', width)}</Text>
      </Box>
    )
  }

  // ---- Zoom: the shown session alone ----
  if (nav.zoom && (detail || nav.problems || starting)) {
    return (
      <Box flexDirection="column">
        {regions.tabs > 0 && tabs}
        {handsBox}
        {composer}
        {briefBox}
        {startBox}
        {body}
      </Box>
    )
  }

  const lead = model.coordinator
  const leadLook = lead && lookOf(lead.session.state, lead.session.isStalled)
  const leadFit =
    lead &&
    leadLook &&
    fitLine(
      [
        { id: 'name', text: `◉ ${lead.session.name}`, priority: 90, min: 8, cut: 'middle' },
        { id: 'scope', text: ` coordinator of ${lead.scope}`, priority: 60, min: 16 },
        { id: 'state', text: ` · ${leadLook.glyph} ${leadLook.word} ${lead.session.age}`, priority: 80, isWhole: true },
        { id: 'detail', text: lead.session.detail ? ` · ${lead.session.detail}` : '', priority: 70, min: 8 },
        { id: 'self', text: lead.session.isSelf ? ' · this session' : '', priority: 30, isWhole: true },
      ],
      width - chrome(true, true) - PROVIDER_COLUMNS, // provider part
    )
  const waiting = view.queue.length
  const titleFit = fitLine(
    [
      { id: 'title', text: 'Agents', priority: 100, isWhole: true },
      { id: 'need', text: waiting > 0 ? ` · ${waiting} need you` : ' · nothing needs you', priority: 90, min: 8 },
      { id: 'summary', text: ` · ${view.summary}`, priority: 50, min: 10 },
      { id: 'here', text: model.here ? ` · in ${model.here}` : '', priority: 40, min: 8 },
    ],
    width,
  )

  // The line above the tree: the filter, while there is one.
  const filterText = nav.isFiltering
    ? `Filter: ${nav.filter}▏ · Enter keeps it, Esc clears it`
    : nav.filter
      ? `Filter: ${nav.filter} · Esc clears it`
      : ''

  const problemsLine = model.problems?.line
  const problemButtons = [
    ...(nav.problems ? [] : [{ key: 'problems:open', label: 'list', what: 'open' as const }]),
    { key: 'problems:clear', label: 'clear', what: 'clear' as const },
  ]
  const problemButtonsWidth = problemButtons.reduce((sum, button) => sum + 1 + displayWidth(button.label) + chrome(!model.hasPointer, false), 0)

  return (
    <Box flexDirection="column">
      {/* The coordinator of this scope, pinned on top. */}
      {regions.coordinator > 0 && lead && leadLook && leadFit && (
        <Button key="coordinator" hotkey="c" plain onPress={() => on.coordinator()}>
          {drawProvider(ui, lead.session.provider, 'coordinator') /* provider part */}
          <Text color={BROWN} bold>
            {leadFit('name')}
          </Text>
          <Text color={BROWN}>{leadFit('scope')}</Text>
          <Text color={leadLook.color} dimColor={!leadLook.color}>
            {leadFit('state')}
          </Text>
          <Text color={leadLook.color}>{leadFit('detail')}</Text>
          <Text dimColor>{leadFit('self')}</Text>
        </Button>
      )}
      {/* The header: the counts. */}
      {regions.header > 0 && (
        <Box>
          <Text bold>{titleFit('title')}</Text>
          <Text color={waiting > 0 ? AMBER : undefined} bold={waiting > 0} dimColor={waiting === 0}>
            {titleFit('need')}
          </Text>
          <Text dimColor>
            {titleFit('summary')}
            {titleFit('here')}
          </Text>
        </Box>
      )}

      {/* The queue: the sessions that need the person, those that can be answered here first. */}
      {view.queue.slice(0, layout.queue.shown).map((row, index) => {
        const left = waiting - layout.queue.shown
        const fit = fitLine(
          [
            { id: 'name', text: row.name, priority: 90, min: 6, cut: 'middle' },
            { id: 'state', text: ` ${row.reason} ${row.age}`, priority: 80, isWhole: true },
            { id: 'detail', text: row.detail ? ` · ${row.detail}` : '', priority: 70, min: 8 },
            // One row for several: the last one shown says how many are not.
            { id: 'more', text: !layout.queue.hasMoreRow && left > 0 && index === layout.queue.shown - 1 ? ` +${left}` : '', priority: 85, isWhole: true },
          ],
          width - 3 - PROVIDER_COLUMNS, // provider part
        )
        return (
          <Button key={`queue:${row.key}`} plain onPress={() => on.goTo(row)}>
            <Text color={row.reason === 'stalled' ? RED : AMBER}> {row.reason === 'stalled' ? '▲' : '◆'} </Text>
            {drawProvider(ui, row.provider, `queue:${row.key}`) /* provider part */}
            <Text bold>{fit('name')}</Text>
            <Text color={row.reason === 'stalled' ? RED : AMBER}>{fit('state')}</Text>
            <Text dimColor>
              {fit('detail')}
              {fit('more')}
            </Text>
          </Button>
        )
      })}
      {layout.queue.hasMoreRow && <Text dimColor>{clipText(` and ${waiting - layout.queue.shown} more: n steps through them`, width)}</Text>}

      {plan.rules.aboveList && <Text dimColor>{rule}</Text>}
      {/* The filter, on the line above the tree. */}
      {regions.crumbs > 0 && filterText && <Text color={AMBER}>{clipText(filterText, width)}</Text>}
      {/* The list: a window that keeps the cursor in view, with a mark for the rows out of sight. */}
      {rows.length === 0 && <Text dimColor>{clipText(` Nothing here${nav.filter ? ' matches the filter' : ''}.`, width)}</Text>}
      {shown.map((row, offset) => {
        const index = plan.window.from + offset
        return row.kind === 'scope' ? scopeRow(row, index === cursor, index) : sessionRow(row, index === cursor, index)
      })}

      {/* The shown session: its tabs, the request it holds, a box to write in, and the tab's own text. */}
      {plan.rules.aboveDetail && <Text dimColor>{rule}</Text>}
      {regions.tabs > 0 && tabs}
      {handsBox}
      {composer}
      {briefBox}
      {startBox}
      {body}

      {/* The footer: the controls, or where the person's keys go. */}
      {plan.rules.aboveFooter && <Text dimColor>{rule}</Text>}
      {regions.footer > 0 &&
        (mirror?.typing ? (
          <Text dimColor wrap="truncate-end">
            {clipText(
              `${mirror.line !== undefined ? 'Your keys join the line' : 'Your keys go to the session'} · ${model.hasPointer ? 'press Stop typing, or ' : ''}press Ctrl+], to use the board again · Esc twice works too${mirror.line !== undefined ? '' : ', but the first Esc goes to the session'}`,
              width,
            )}
          </Text>
        ) : (
          <Box flexDirection="column">
            {layout.footer.map((line, row) => (
              <Box key={`footer:${row}`}>{line.map((item, index) => hint(item, index === 0))}</Box>
            ))}
          </Box>
        ))}

      {/* What went wrong lately: one line, the way to the list, and the way to forget it. */}
      {regions.problems > 0 && problemsLine && (
        <Box>
          <Text color={AMBER} dimColor wrap="truncate-end">
            {clipText(problemsLine, Math.max(1, width - problemButtonsWidth))}
          </Text>
          {problemButtons.map(button => (
            <Box key={`problems-box:${button.key}`}>
              <Text> </Text>
              {model.hasPointer ? (
                <Button key={button.key} label={button.label} onPress={() => on.problems(button.what)} />
              ) : (
                <Button key={button.key} plain dimColor label={button.label} onPress={() => on.problems(button.what)} />
              )}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}
