// A rendered terminal screen, as `tmux capture-pane -e` prints it, turned into
// the cell grid a Raster draws, or into rows of text for a surface that has
// no cell grid. Pure. Colour survives in both. A Raster cell has one width-1
// glyph and two colours and nothing else: there bold, italic and underline are
// dropped, and a wide character becomes a placeholder so the columns after it
// stay aligned. Rows of text keep the three attributes and the wide character.

/** A Raster colour for "the terminal's default". */
export const DEFAULT_COLOR = 0x01000000

const BASE16 = [
  0x000000, 0xcd3131, 0x0dbc79, 0xe5e510, 0x2472c8, 0xbc3fbc, 0x11a8cd, 0xe5e5e5,
  0x666666, 0xf14c4c, 0x23d18b, 0xf5f543, 0x3b8eea, 0xd670d6, 0x29b8db, 0xffffff,
]
const STEPS = [0, 95, 135, 175, 215, 255]
const WIDE_PLACEHOLDER = 0x25a1 // □
const SPACE = 0x20

/** An xterm 256-colour index as 0xRRGGBB. */
export function color256(index: number): number {
  const n = Math.min(255, Math.max(0, Math.floor(index)))
  if (n < 16) return BASE16[n] as number
  if (n >= 232) {
    const grey = 8 + (n - 232) * 10
    return (grey << 16) | (grey << 8) | grey
  }
  const cube = n - 16
  const r = STEPS[Math.floor(cube / 36)] as number
  const g = STEPS[Math.floor(cube / 6) % 6] as number
  const b = STEPS[cube % 6] as number
  return (r << 16) | (g << 8) | b
}

type Style = { fg: number; bg: number; dim: boolean; inverse: boolean; attrs: number }

/** The attributes a row of text can show and a Raster cell cannot, as bits. */
const BOLD = 1
const ITALIC = 2
const UNDERLINE = 4

const plain = (): Style => ({ fg: DEFAULT_COLOR, bg: DEFAULT_COLOR, dim: false, inverse: false, attrs: 0 })

/** Apply one SGR sequence's parameters (`1;38;5;196`) to the style. */
export function applySgr(style: Style, params: string): void {
  // `4:3` (a curly underline) is the code before the colon.
  const codes = params === '' ? [0] : params.split(';').map(part => Number(part.split(':')[0] || 0))
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i] as number
    if (code === 0) Object.assign(style, plain())
    else if (code === 1) style.attrs |= BOLD
    else if (code === 2) style.dim = true
    else if (code === 22) {
      style.dim = false
      style.attrs &= ~BOLD
    } else if (code === 3) style.attrs |= ITALIC
    else if (code === 23) style.attrs &= ~ITALIC
    else if (code === 4 || code === 21) style.attrs |= UNDERLINE
    else if (code === 24) style.attrs &= ~UNDERLINE
    else if (code === 7) style.inverse = true
    else if (code === 27) style.inverse = false
    else if (code >= 30 && code <= 37) style.fg = BASE16[code - 30] as number
    else if (code >= 90 && code <= 97) style.fg = BASE16[code - 82] as number
    else if (code >= 40 && code <= 47) style.bg = BASE16[code - 40] as number
    else if (code >= 100 && code <= 107) style.bg = BASE16[code - 92] as number
    else if (code === 39) style.fg = DEFAULT_COLOR
    else if (code === 49) style.bg = DEFAULT_COLOR
    else if (code === 38 || code === 48) {
      let color: number | undefined
      if (codes[i + 1] === 5) {
        color = color256(codes[i + 2] ?? 0)
        i += 2
      } else if (codes[i + 1] === 2) {
        color = (((codes[i + 2] ?? 0) & 255) << 16) | (((codes[i + 3] ?? 0) & 255) << 8) | ((codes[i + 4] ?? 0) & 255)
        i += 4
      }
      if (color !== undefined) {
        if (code === 38) style.fg = color
        else style.bg = color
      }
    }
    // The rest (blink, strike, underline colour) is not shown.
  }
}

/** The two colours a cell is painted with: inverse swaps them, dim fades the glyph. */
function paint(style: Style): [number, number] {
  let fg = style.fg
  let bg = style.bg
  if (style.inverse) {
    const text = fg === DEFAULT_COLOR ? 0xd0d0d0 : fg
    fg = bg === DEFAULT_COLOR ? 0x101010 : bg
    bg = text
  }
  if (style.dim) {
    const from = fg === DEFAULT_COLOR ? 0xd0d0d0 : fg
    fg = (((from >> 16) & 255) >> 1 << 16) | (((from >> 8) & 255) >> 1 << 8) | ((from & 255) >> 1)
    fg += 0x282828
  }
  return [fg, bg]
}

function isWide(point: number): boolean {
  return (
    point >= 0x10000 ||
    (point >= 0x1100 && point <= 0x115f) ||
    (point >= 0x2e80 && point <= 0xa4cf) ||
    (point >= 0xac00 && point <= 0xd7a3) ||
    (point >= 0xf900 && point <= 0xfaff) ||
    (point >= 0xfe30 && point <= 0xfe4f) ||
    (point >= 0xff00 && point <= 0xff60) ||
    (point >= 0xffe0 && point <= 0xffe6)
  )
}

function isInvisible(point: number): boolean {
  return (
    point < 0x20 ||
    (point >= 0x7f && point < 0xa0) ||
    (point >= 0x300 && point <= 0x36f) ||
    (point >= 0x200b && point <= 0x200f) ||
    (point >= 0xfe00 && point <= 0xfe0f) ||
    point === 0x2060 ||
    point === 0xfeff
  )
}

/**
 * One screen line as cells, the style carried in and out. A cell is
 * `[glyph, fg, bg, attrs, text]`: the first three are what a Raster takes.
 * `text` is present for the two cells of a wide character: the character
 * itself in the first, and 0 in the second, which a row of text leaves out.
 */
function lineCells(line: string, style: Style): number[][] {
  const cells: number[][] = []
  let at = 0
  while (at < line.length) {
    const point = line.codePointAt(at) as number
    if (point === 0x1b) {
      const next = line[at + 1]
      if (next === '[') {
        // CSI: parameters, then one final byte. Only `m` (SGR) changes anything.
        let end = at + 2
        while (end < line.length && !/[@-~]/.test(line[end] as string)) end++
        if (line[end] === 'm') applySgr(style, line.slice(at + 2, end))
        at = end + 1
      } else if (next === ']') {
        // OSC (a hyperlink): runs to BEL or ESC \.
        const bel = line.indexOf('\x07', at)
        const st = line.indexOf('\x1b\\', at + 2)
        const end = st >= 0 && (bel < 0 || st < bel) ? st + 2 : bel >= 0 ? bel + 1 : line.length
        at = end
      } else at += 2
      continue
    }
    at += point > 0xffff ? 2 : 1
    if (isInvisible(point)) continue
    const [fg, bg] = paint(style)
    if (isWide(point)) cells.push([WIDE_PLACEHOLDER, fg, bg, style.attrs, point], [SPACE, fg, bg, style.attrs, 0])
    else cells.push([point, fg, bg, style.attrs])
  }
  return cells
}

export type Grid = { columns: number; rows: number; words: Uint32Array }

/**
 * The screen as a grid of `columns` by `rows`. A screen taller than the grid
 * shows its last rows, where an agent's prompt is; a wider one is cut on the
 * right. `left` pans a wide screen.
 */
/** The screen's last `rows` lines as cells: where an agent's prompt is. */
function lastLines(screen: string, rows: number): number[][][] {
  const lines = screen.replace(/\n$/, '').split('\n')
  const style = plain()
  const all = lines.map(line => lineCells(line, style))
  // Blank rows at the foot of the screen are not worth the room.
  let last = all.length
  while (last > 0 && (all[last - 1] as number[][]).every(cell => cell[0] === SPACE && cell[2] === DEFAULT_COLOR)) last--
  return all.slice(Math.max(0, last - rows), last)
}

/**
 * A run of characters drawn one way. `f` and `b` are `#rrggbb`; absent is the
 * default. `w` is bold (weight), `i` italic, `u` underlined; absent is not.
 */
export type Span = { t: string; f?: string; b?: string; w?: true; i?: true; u?: true }

const hex = (color: number) => (color === DEFAULT_COLOR ? undefined : `#${color.toString(16).padStart(6, '0')}`)

/**
 * The screen as rows of coloured runs, for a surface that draws text and has
 * no cell grid. Cropped as `screenGrid` crops: the last rows, the left edge.
 * A wide character is drawn as itself, once, where the grid has a placeholder
 * and a blank; one cut in half by the left edge leaves a blank.
 */
export function screenRows(screen: string, columns: number, rows: number, left = 0): Span[][] {
  return lastLines(screen, rows).map(cells => {
    const spans: Span[] = []
    const window = cells.slice(left, left + columns)
    for (let index = 0; index < window.length; index++) {
      const [glyph, fg, bg, attrs, text] = window[index] as [number, number, number, number, number | undefined]
      // The second half of a wide character: drawn already, with its first half.
      if (text === 0 && index > 0) continue
      const char = String.fromCodePoint(text || glyph)
      const f = hex(fg)
      const b = hex(bg)
      const w = (attrs & BOLD) !== 0
      const i = (attrs & ITALIC) !== 0
      const u = (attrs & UNDERLINE) !== 0
      const last = spans[spans.length - 1]
      if (last && last.f === f && last.b === b && (last.w === true) === w && (last.i === true) === i && (last.u === true) === u) last.t += char
      else spans.push({ t: char, ...(f ? { f } : {}), ...(b ? { b } : {}), ...(w ? { w } : {}), ...(i ? { i } : {}), ...(u ? { u } : {}) })
    }
    return spans
  })
}

export function screenGrid(screen: string, columns: number, rows: number, left = 0): Grid {
  const shown = lastLines(screen, rows)
  const words = new Uint32Array(columns * rows * 3)
  for (let row = 0; row < rows; row++) {
    const cells = shown[row] ?? []
    for (let column = 0; column < columns; column++) {
      const cell = cells[column + left]
      const at = (row * columns + column) * 3
      words[at] = cell?.[0] ?? SPACE
      words[at + 1] = cell?.[1] ?? DEFAULT_COLOR
      words[at + 2] = cell?.[2] ?? DEFAULT_COLOR
    }
  }
  return { columns, rows, words }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** A grid's cells as a Raster wants them: padded base64 of little-endian u32 triplets. */
export function encodeCells(words: Uint32Array): string {
  const bytes = new Uint8Array(words.length * 4)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < words.length; i++) view.setUint32(i * 4, words[i] as number, true)
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    out += B64[a >> 2]
    out += B64[((a & 3) << 4) | ((b ?? 0) >> 4)]
    out += b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]
    out += c === undefined ? '=' : B64[c & 63]
  }
  return out
}
