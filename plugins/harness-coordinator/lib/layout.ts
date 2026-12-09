// The board's row and column arithmetic. Pure: the caller passes the pane's
// size and what there is to show, and draws what comes back without doing any
// sums of its own. Nothing here knows how a row is drawn.

// ---- Display width ---------------------------------------------------------
//
// How many terminal columns a string takes. A compact range table, not the
// full Unicode tables. Its limits:
//
// - Wide (2 columns): Hangul Jamo, CJK and kana, Hangul syllables, fullwidth
//   forms, and the main emoji blocks (U+1F300 to U+1FAFF). Symbols that a
//   terminal draws wide only with an emoji presentation selector (U+2600 to
//   U+27BF, for example) count as 1.
// - Zero: control characters, combining marks of the common blocks, zero-width
//   spaces and joiners, variation selectors, and emoji skin-tone modifiers.
//   Combining marks of scripts outside those blocks count as 1.
// - An emoji joined from several (a family, a flag) counts as the sum of its
//   parts, so it is counted wider than most terminals draw it. The error is
//   always on the safe side: a line may come out shorter than the pane, never
//   longer.
// - "Ambiguous width" characters count as 1.

const ZERO: [number, number][] = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x00ad, 0x00ad],
  [0x0300, 0x036f],
  [0x0483, 0x0489],
  [0x0591, 0x05bd],
  [0x0610, 0x061a],
  [0x064b, 0x065f],
  [0x0e31, 0x0e31],
  [0x0e34, 0x0e3a],
  [0x0e47, 0x0e4e],
  [0x1ab0, 0x1aff],
  [0x1dc0, 0x1dff],
  [0x200b, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x2064],
  [0x20d0, 0x20ff],
  [0x3099, 0x309a],
  [0xfe00, 0xfe0f],
  [0xfe20, 0xfe2f],
  [0xfeff, 0xfeff],
  [0x1f3fb, 0x1f3ff],
  [0xe0001, 0xe007f],
  [0xe0100, 0xe01ef],
]

const WIDE: [number, number][] = [
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xa960, 0xa97f],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe4f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f64f],
  [0x1f680, 0x1f6ff],
  [0x1f900, 0x1faff],
  [0x20000, 0x3fffd],
]

function isIn(table: [number, number][], code: number): boolean {
  for (const [from, to] of table) if (code >= from && code <= to) return true
  return false
}

function widthOf(code: number): number {
  if (code >= 0x20 && code < 0x7f) return 1
  if (isIn(ZERO, code)) return 0
  return isIn(WIDE, code) ? 2 : 1
}

/** How many columns the text takes. See the limits above. */
export function displayWidth(text: string): number {
  let width = 0
  for (const char of String(text ?? '')) width += widthOf(char.codePointAt(0) ?? 0)
  return width
}

type Piece = { text: string; width: number }

/**
 * The text as pieces that are never split: one code point (so never half a
 * surrogate pair) with the zero-width marks that follow it.
 */
function pieces(text: string): Piece[] {
  const out: Piece[] = []
  for (const char of text) {
    const width = widthOf(char.codePointAt(0) ?? 0)
    const last = out[out.length - 1]
    if (width === 0 && last) last.text += char
    else out.push({ text: char, width })
  }
  return out
}

const whole = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0)

/** One line: line breaks and tabs become one space, other control characters go. */
function oneLine(text: string): string {
  return String(text ?? '')
    .replace(/[\t\n\v\f\r\u2028\u2029]+/g, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
}

export const ELLIPSIS = '…'

/**
 * The text cut to at most `width` columns, on one line. A cut text ends with
 * an ellipsis, which counts as one of the columns. A width of 0 gives ''.
 */
export function clipText(text: string, width: number): string {
  const room = whole(width)
  const line = oneLine(text)
  if (room === 0) return ''
  if (displayWidth(line) <= room) return line
  let out = ''
  let used = 0
  for (const piece of pieces(line)) {
    if (used + piece.width > room - 1) break
    out += piece.text
    used += piece.width
  }
  return `${out}${ELLIPSIS}`
}

/**
 * The text cut to at most `width` columns by taking out its middle: the start
 * and the end stay, with an ellipsis between them. For names whose end tells
 * them apart.
 */
export function clipMiddle(text: string, width: number): string {
  const room = whole(width)
  const line = oneLine(text)
  if (room === 0) return ''
  if (displayWidth(line) <= room) return line
  const all = pieces(line)
  const headRoom = Math.ceil((room - 1) / 2)
  const tailRoom = room - 1 - headRoom
  let head = ''
  let used = 0
  let from = 0
  for (; from < all.length; from++) {
    const piece = all[from] as Piece
    if (used + piece.width > headRoom) break
    head += piece.text
    used += piece.width
  }
  let tail = ''
  used = 0
  for (let at = all.length - 1; at >= from; at--) {
    const piece = all[at] as Piece
    if (used + piece.width > tailRoom) break
    tail = piece.text + tail
    used += piece.width
  }
  return `${head}${ELLIPSIS}${tail}`
}

/**
 * The text as at most `maxLines` lines of at most `width` columns. Lines break
 * at spaces; a word longer than a line is broken inside. A line break in the
 * text starts a new line. When text is left over, the last line ends with an
 * ellipsis. A character wider than the whole line is left out.
 */
export function wrapText(text: string, width: number, maxLines: number): string[] {
  const room = whole(width)
  const most = whole(maxLines)
  if (room === 0 || most === 0) return []
  const lines: string[] = []
  let isCut = false
  // Empty lines wait until text follows them: empty lines at the end say nothing.
  let blank = 0
  const push = (line: string): boolean => {
    for (const next of [...Array<string>(blank).fill(''), line]) {
      if (lines.length >= most) {
        isCut = true
        return false
      }
      lines.push(next)
    }
    blank = 0
    return true
  }
  const paragraphs = String(text ?? '')
    .split(/\r\n|[\n\r\u2028\u2029]/)
    .map(oneLine)
  outer: for (const paragraph of paragraphs) {
    const words = paragraph.split(' ').filter(word => word !== '')
    if (words.length === 0) {
      blank = Math.min(blank + 1, most)
      continue
    }
    let line = ''
    let used = 0
    for (const word of words) {
      const wordWidth = displayWidth(word)
      if (line !== '' && used + 1 + wordWidth <= room) {
        line += ` ${word}`
        used += 1 + wordWidth
        continue
      }
      if (line !== '') {
        if (!push(line)) break outer
        line = ''
        used = 0
      }
      if (wordWidth <= room) {
        line = word
        used = wordWidth
        continue
      }
      // A word longer than a line: fill lines with it, piece by piece.
      for (const piece of pieces(word)) {
        if (piece.width > room) continue
        if (used + piece.width > room) {
          if (!push(line)) break outer
          line = ''
          used = 0
        }
        line += piece.text
        used += piece.width
      }
    }
    if (line !== '' && !push(line)) break
  }
  if (isCut && lines.length > 0) {
    const last = lines[lines.length - 1] as string
    lines[lines.length - 1] = displayWidth(last) + 1 <= room ? `${last}${ELLIPSIS}` : clipText(`${last}${ELLIPSIS}`, room)
  }
  return lines
}

// ---- One line made of parts ------------------------------------------------

export type ColumnPart = {
  id: string
  /** Higher matters more. Of two parts with the same priority, the later one goes first. */
  priority: number
  /** The fewest columns it is worth showing in. */
  min: number
  /** The columns it would like; it never gets more. */
  preferred: number
}

export type FittedPart = { id: string; width: number; isDropped: boolean }

/**
 * The width of each part of one line, in the order given. `gap`: the columns
 * between two parts that are shown.
 *
 * Parts are dropped, the lowest priority first, until the minimum widths of
 * the rest fit. Only when a single part is left and its minimum still does
 * not fit is that part cut below its minimum. What is left over is then
 * handed out up to each part's preferred width, the highest priority first.
 * The widths and gaps never add up to more than `columns`.
 */
export function fitColumns(parts: ColumnPart[], columns: number, gap = 0): FittedPart[] {
  const room = whole(columns)
  const between = whole(gap)
  const list = (Array.isArray(parts) ? parts : []).map((part, index) => {
    const min = whole(part?.min)
    return {
      index,
      id: String(part?.id ?? ''),
      priority: Number.isFinite(part?.priority) ? part.priority : 0,
      min,
      preferred: Math.max(min, whole(part?.preferred)),
    }
  })
  const out: FittedPart[] = list.map(part => ({ id: part.id, width: 0, isDropped: true }))
  // The most important first; of equals, the earlier one.
  const kept = [...list].sort((a, b) => b.priority - a.priority || a.index - b.index)
  const needs = () => kept.reduce((sum, part) => sum + part.min, 0) + between * Math.max(0, kept.length - 1)
  while (kept.length > 1 && needs() > room) kept.pop()
  if (room === 0 || kept.length === 0) return out
  let left = room - between * (kept.length - 1)
  for (const part of kept) {
    const width = Math.min(part.min, left)
    ;(out[part.index] as FittedPart).width = width
    left -= width
  }
  for (const part of kept) {
    const slot = out[part.index] as FittedPart
    const more = Math.min(part.preferred - slot.width, left)
    if (more > 0) {
      slot.width += more
      left -= more
    }
  }
  for (const part of kept) {
    const slot = out[part.index] as FittedPart
    slot.isDropped = slot.width === 0
  }
  return out
}

/**
 * Items of the given widths laid out on lines of `columns`, in order, with
 * `gap` columns between two on a line: the indexes on each line. An item
 * wider than a line gets a line to itself, and the caller clips it.
 */
export function packWidths(widths: number[], columns: number, gap = 0): number[][] {
  const room = whole(columns)
  const between = whole(gap)
  const lines: number[][] = []
  if (room === 0) return lines
  let used = 0
  for (const [index, raw] of (Array.isArray(widths) ? widths : []).entries()) {
    const width = whole(raw)
    const last = lines[lines.length - 1]
    if (last && last.length > 0 && used + between + width <= room) {
      last.push(index)
      used += between + width
      continue
    }
    lines.push([index])
    used = width
  }
  return lines
}

/**
 * A window of `rows` over `count` lines that the person scrolls. `scroll`: how
 * many lines the window has moved away from where it starts, which is the top
 * (`anchor: 'top'`) or the end (`anchor: 'end'`, for a log whose newest line
 * is the last). A scroll past the far edge stops at it: `scroll` in the
 * answer is the one used, and `max` the farthest there is.
 */
export function windowAt(count: number, rows: number, scroll: number, anchor: 'top' | 'end'): ListWindow & { scroll: number; max: number } {
  const total = whole(count)
  const size = Math.min(whole(rows), total)
  const max = total - size
  const moved = Math.min(whole(scroll), max)
  const from = anchor === 'top' ? moved : max - moved
  return { from, to: from + size, above: from, below: total - (from + size), scroll: moved, max }
}

// ---- The board's rows ------------------------------------------------------

/** Below this the board is not drawn: `planBoard` answers `tooSmall`. */
export const MIN_BOARD = { columns: 20, rows: 5 }

export type Region =
  | 'header'
  | 'coordinator'
  | 'queue'
  | 'crumbs'
  | 'list'
  | 'tabs'
  | 'held'
  | 'detail'
  | 'typingBar'
  | 'problems'
  | 'footer'
  | 'rules'

/**
 * What goes when there is not room, the first named going first. Each region
 * is gone completely before the next one loses a row. The list, the
 * held-request box, the detail body and the typing bar are not on it: they
 * shrink (the list to the selected row, the box to two rows, the body to one
 * row) and are never dropped.
 */
export const DROP_ORDER: Region[] = ['footer', 'rules', 'problems', 'queue', 'crumbs', 'coordinator', 'header', 'tabs']

export type BoardInput = {
  columns: number
  rows: number
  /** How many rows the list has in all. */
  listCount: number
  /** The row the cursor is on. Out of range: the nearest row. */
  selectedIndex: number
  /** A session is shown: the tabs line and the detail body are wanted. */
  hasDetail: boolean
  /** The shown session holds a request for an answer. */
  hasHeld: boolean
  /** The scope's coordinator is shown as the first line. */
  hasCoordinatorLine: boolean
  /** How many lines of key hints the footer would like. */
  footerLines: number
  /** The line that says the person's keys go to the session. */
  isTypingBarShown: boolean
  /** How many lines the "needs you" queue would like. Absent: none. */
  queueLines?: number
  /** How many rows the held-request box would like. Absent: 4. At least 1. */
  heldLines?: number
  /** The "problems" line is wanted: one row, the last of the board. */
  hasProblems?: boolean
  /**
   * The shown session fills the pane: only its tabs, the held-request box, the
   * typing bar and the detail body are drawn, and the list gets no row.
   */
  isZoomed?: boolean
  /** The line above the list (region `crumbs`) is wanted: the filter. Absent: wanted. */
  hasCrumbs?: boolean
}

export type ListWindow = {
  /** The first row shown, and one past the last. Empty list: both 0. */
  from: number
  to: number
  /** Rows above and below the window, for the "N more" marks. The marks take no row of their own. */
  above: number
  below: number
}

export type BoardPlan =
  | { kind: 'tooSmall'; columns: number; rows: number; minColumns: number; minRows: number }
  | {
      kind: 'board'
      columns: number
      rows: number
      /** Rows for each region, top to bottom as the board draws them. They never add up to more than `rows`. */
      regions: Record<Region, number>
      /** Which of the separator lines counted under `regions.rules` are drawn. */
      rules: { aboveList: boolean; aboveDetail: boolean; aboveFooter: boolean }
      window: ListWindow
      /** Regions that were wanted and got no row, in `DROP_ORDER`. */
      dropped: Region[]
      /** Rows nothing asked for. */
      spare: number
    }

/**
 * How many rows each part of the board gets.
 *
 * Rows are handed out in this order, each step taking what is left:
 *
 * 1. What is never dropped: one list row (the selected one, or the "nothing
 *    here" line), two rows of the held-request box (one when it asks for
 *    one), the typing bar, one row of the detail body.
 * 2. The tabs line; the held-request box up to three rows; the header; the
 *    detail body up to four rows; the list up to three rows.
 * 3. The coordinator line, the crumbs line, the queue, the problems line,
 *    the rules above the list and above the detail, then the footer (its rule
 *    comes with its first line when two rows are left).
 * 4. The held-request box up to what it asked for. Then the rest: with a
 *    session shown, the list grows to about a third of the pane and the
 *    detail body takes everything else; without one, the list takes it.
 *
 * So the footer is the first to go and the selected row and a held request
 * never go: `DROP_ORDER`.
 *
 * Zoomed (`isZoomed`, with a session shown), only the tabs line, the
 * held-request box, the typing bar and the detail body get rows.
 */
export function planBoard(input: BoardInput): BoardPlan {
  const columns = whole(input.columns)
  const rows = whole(input.rows)
  if (columns < MIN_BOARD.columns || rows < MIN_BOARD.rows) {
    return { kind: 'tooSmall', columns, rows, minColumns: MIN_BOARD.columns, minRows: MIN_BOARD.rows }
  }
  const listCount = whole(input.listCount)
  const hasDetail = input.hasDetail === true
  const hasHeld = input.hasHeld === true
  const wantFooter = whole(input.footerLines)
  const wantQueue = whole(input.queueLines ?? 0)
  const wantHeld = hasHeld ? Math.max(1, whole(input.heldLines ?? 4)) : 0
  const isZoomed = input.isZoomed === true && hasDetail
  const hasProblems = input.hasProblems === true && !isZoomed
  // An empty list still takes one row, to say so.
  const listMost = Math.max(1, listCount)
  const wantCrumbs = input.hasCrumbs !== false

  const regions: Record<Region, number> = {
    header: 0,
    coordinator: 0,
    queue: 0,
    crumbs: 0,
    list: 0,
    tabs: 0,
    held: 0,
    detail: 0,
    typingBar: 0,
    problems: 0,
    footer: 0,
    rules: 0,
  }
  const rules = { aboveList: false, aboveDetail: false, aboveFooter: false }
  let left = rows
  /** Raise a region to `target` rows, as far as what is left allows. */
  const grow = (region: Region, target: number): number => {
    const more = Math.max(0, Math.min(target - regions[region], left))
    regions[region] += more
    left -= more
    return more
  }

  if (isZoomed) {
    if (hasHeld) grow('held', Math.min(2, wantHeld))
    if (input.isTypingBarShown === true) grow('typingBar', 1)
    grow('detail', 1)
    grow('tabs', 1)
    if (hasHeld) grow('held', wantHeld)
    grow('detail', rows)
  } else {
    // 1. Never dropped. At most five rows, which MIN_BOARD guarantees.
    grow('list', 1)
    if (hasHeld) grow('held', Math.min(2, wantHeld))
    if (input.isTypingBarShown === true) grow('typingBar', 1)
    if (hasDetail) grow('detail', 1)

    // 2. What makes the board usable.
    if (hasDetail) grow('tabs', 1)
    if (hasHeld) grow('held', Math.min(3, wantHeld))
    grow('header', 1)
    if (hasDetail) grow('detail', 4)
    grow('list', Math.min(3, listMost))

    // 3. What a short pane does without.
    if (input.hasCoordinatorLine === true) grow('coordinator', 1)
    if (wantCrumbs) grow('crumbs', 1)
    grow('queue', wantQueue)
    if (hasProblems) grow('problems', 1)
    if (grow('rules', regions.rules + 1) === 1) rules.aboveList = true
    if (hasDetail && grow('rules', regions.rules + 1) === 1) rules.aboveDetail = true
    if (wantFooter > 0 && left >= 2 && grow('rules', regions.rules + 1) === 1) rules.aboveFooter = true
    grow('footer', wantFooter)

    // 4. The rest.
    if (hasHeld) grow('held', wantHeld)
    if (hasDetail) {
      grow('list', Math.min(listMost, Math.max(3, Math.floor(rows * 0.3))))
      grow('detail', rows)
    } else {
      grow('list', listMost)
    }
  }

  const size = listCount === 0 ? 0 : Math.min(regions.list, listCount)
  const selected = Math.min(Math.max(0, whole(input.selectedIndex)), Math.max(0, listCount - 1))
  const from = Math.max(0, Math.min(selected - Math.floor(size / 2), listCount - size))
  const window: ListWindow = { from, to: from + size, above: from, below: listCount - (from + size) }

  const wanted: Record<Region, boolean> = {
    footer: !isZoomed && wantFooter > 0,
    rules: !isZoomed,
    problems: hasProblems,
    queue: !isZoomed && wantQueue > 0,
    crumbs: !isZoomed && wantCrumbs,
    coordinator: !isZoomed && input.hasCoordinatorLine === true,
    header: !isZoomed,
    tabs: hasDetail,
    list: !isZoomed,
    held: hasHeld,
    detail: hasDetail,
    typingBar: input.isTypingBarShown === true,
  }
  const dropped = DROP_ORDER.filter(region => wanted[region] && regions[region] === 0)
  return { kind: 'board', columns, rows, regions, rules, window, dropped, spare: left }
}
