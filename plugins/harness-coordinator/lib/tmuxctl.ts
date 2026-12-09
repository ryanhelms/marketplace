// tmux control mode (`tmux -C`), as text in and events out. Pure: the caller
// holds the child process, feeds what it prints to `feed`, and writes the
// command lines these helpers build.
//
// The child is attached with `ignore-size` so it never resizes the session it
// watches. It is never attached `read-only`: that flag makes other programs'
// `send-keys` to the session fail.

export const ATTACH_FLAGS = 'ignore-size'

export type ControlEvent =
  /** A pane printed something. The bytes are not a screen; this is only "it changed". */
  | { kind: 'output'; pane: string }
  /**
   * One reply block. `number` is tmux's command number and `flags` the last
   * field of the block's `%begin` line: 1 for a command this client wrote, 0
   * for a block the server produced by itself (the one that follows attaching,
   * for example). Pass the event to `settle` to learn what it answers.
   */
  | { kind: 'reply'; lines: string[]; isError: boolean; number: number; flags: number }
  /** The server or the session went away. */
  | { kind: 'exit' }

export type ControlState = { rest: string; block?: string[]; number?: number; flags?: number }

export function controlState(): ControlState {
  return { rest: '' }
}

const BEGIN = /^%begin \d+ (\d+) (\d+)$/
const CLOSE = /^%(end|error) \d+ (\d+) \d+$/

/**
 * Feed one piece of the child's output. Whole lines become events; a part line waits.
 *
 * A block closes only on an `%end` or `%error` line that carries the command
 * number of its `%begin`. A captured screen is printed inside a block as it
 * is, so a pane that merely shows a line starting `%end ` no longer cuts its
 * own reply short. tmux does not escape that text: a pane that prints the
 * exact closing line, with the right number, can still close the block.
 */
export function feed(state: ControlState, piece: string): ControlEvent[] {
  const events: ControlEvent[] = []
  const lines = (state.rest + piece).split('\n')
  state.rest = lines.pop() ?? ''
  for (const raw of lines) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
    if (state.block) {
      const close = CLOSE.exec(line)
      if (close && Number(close[2]) === state.number) {
        events.push({
          kind: 'reply',
          lines: state.block,
          isError: close[1] === 'error',
          number: state.number,
          flags: state.flags ?? 0,
        })
        state.block = undefined
        state.number = undefined
        state.flags = undefined
      } else state.block.push(line)
      continue
    }
    const begin = BEGIN.exec(line)
    if (begin) {
      state.block = []
      state.number = Number(begin[1])
      state.flags = Number(begin[2])
    } else if (line.startsWith('%output ')) events.push({ kind: 'output', pane: line.split(' ', 2)[1] ?? '' })
    else if (line === '%exit' || line.startsWith('%exit ')) events.push({ kind: 'exit' })
  }
  return events
}

/** What a reply to one of this client's commands answers. */
export type Expected = 'screen' | 'size' | 'key'

/**
 * The replies still to come, oldest first: one entry per command line written
 * to the child. There is no entry for attaching. That block is the server's
 * own (flags 0) and `settle` never takes an entry for it.
 */
export type Pending = readonly { kind: Expected }[]

/** What each command line of `frameCommands` is answered by, in order. */
export const FRAME_REPLIES: readonly Expected[] = ['screen', 'size']
/** What the command line of `keyCommand` is answered by. */
export const KEY_REPLIES: readonly Expected[] = ['key']

/** The list after writing commands that will be answered by `kinds`, in that order. */
export function expectReplies(pending: Pending, kinds: readonly Expected[]): Pending {
  return [...pending, ...kinds.map(kind => ({ kind }))]
}

/**
 * The list without `entries`, for a write that failed: tmux never saw those
 * commands and will never answer them. Entries are matched by identity, so
 * pass the very objects `expectReplies` added.
 */
export function forgetReplies(pending: Pending, entries: Pending): Pending {
  return pending.filter(entry => !entries.includes(entry))
}

/**
 * What one reply answers, and the replies still to come.
 *
 * tmux answers every command this client writes, in the order written, with
 * a block whose flags are 1; an error block answers its command just the
 * same. So such a reply takes the oldest entry. A block the server produced
 * by itself (flags 0) answers nothing and takes nothing, and so does a reply
 * when nothing is expected. In both cases `kind` is undefined and the list
 * is returned as it was.
 */
export function settle(pending: Pending, reply: { flags: number }): { kind?: Expected; rest: Pending } {
  const first = pending[0]
  if ((reply.flags & 1) !== 1 || !first) return { rest: pending }
  return { kind: first.kind, rest: pending.slice(1) }
}

/** How long a frame may stay asked for before the ask is given up, in milliseconds. */
export const ASK_TIMEOUT_MS = 2000

/**
 * Whether a frame asked for at `askedAt` has waited too long at `now` (both
 * in milliseconds on one clock). The caller then stops waiting and may ask
 * again; without this, one lost write or one reply that never comes stops
 * the mirror for good. Nothing asked (`undefined`) is never overdue. A clock
 * that went backwards is overdue, so a jump cannot hold the ask either.
 */
export function isOverdue(askedAt: number | undefined, now: number, limit: number = ASK_TIMEOUT_MS): boolean {
  if (askedAt === undefined) return false
  return now < askedAt || now - askedAt >= limit
}

const PANE = /^%\d+$/

/** A word quoted for tmux's command parser. */
export function quote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`
}

/**
 * One command line from its words, or undefined when a word could end the
 * line early. Every helper below builds its lines here, so a value from the
 * caller can never add a second command: a control character (a newline
 * above all) is refused in any word, and a `;` or a backslash can only arrive
 * inside the single quotes of `quote`, where tmux reads them as text.
 */
function commandLine(...words: string[]): string | undefined {
  if (words.some(word => [...word].some(char => char < ' ' || char === '\x7f'))) return undefined
  return `${words.join(' ')}\n`
}

/**
 * The commands for one frame of a pane: its screen with colours, then its
 * size. Two lines, so two replies: `FRAME_REPLIES`.
 */
export function frameCommands(pane: string): string | undefined {
  if (!PANE.test(pane)) return undefined
  const screen = commandLine('capture-pane', '-p', '-e', '-t', pane)
  const size = commandLine('display-message', '-p', '-t', pane, quote('#{pane_width} #{pane_height}'))
  return screen && size ? screen + size : undefined
}

export type Key = { key: string; ctrl?: boolean; shift?: boolean; meta?: boolean }

// ---- mirror part: the key table ---------------------------------------------
//
// One row for each named key the engine hands a plugin, spelled as the engine
// spells it (`ClientKeyEvent.key`). `tmux`: tmux's `send-keys` name for it.
// `bytes`: what it adds to a line written for a Terminal.app tab, absent when
// it cannot be part of a line. `code`: the macOS virtual key code (HIToolbox
// `kVK_`) that System Events presses for it in a tab, absent when the Mac
// keyboard has no such key. `label`: how the board names it.
//
// The engine documents `up`, `down`, `left`, `right`, `return`, `tab`,
// `backspace`, `delete`, `pageup`, `home`, `escape` and `space`. The others
// (`end`, `pagedown`, `insert`, `f1` to `f12`) are the spellings its key
// parser uses; `enter` is kept for a surface that says `enter`.

export type KeyRow = { tmux: string; label: string; bytes?: string; code?: number }

const ESC = '\x1b'

export const KEYS: Readonly<Record<string, KeyRow>> = {
  up: { tmux: 'Up', label: '↑', bytes: `${ESC}[A`, code: 126 },
  down: { tmux: 'Down', label: '↓', bytes: `${ESC}[B`, code: 125 },
  left: { tmux: 'Left', label: '←', bytes: `${ESC}[D`, code: 123 },
  right: { tmux: 'Right', label: '→', bytes: `${ESC}[C`, code: 124 },
  home: { tmux: 'Home', label: 'Home', bytes: `${ESC}[H`, code: 115 },
  end: { tmux: 'End', label: 'End', bytes: `${ESC}[F`, code: 119 },
  pageup: { tmux: 'PPage', label: 'PgUp', bytes: `${ESC}[5~`, code: 116 },
  pagedown: { tmux: 'NPage', label: 'PgDn', bytes: `${ESC}[6~`, code: 121 },
  return: { tmux: 'Enter', label: 'Enter', code: 36 },
  enter: { tmux: 'Enter', label: 'Enter', code: 36 },
  tab: { tmux: 'Tab', label: '⇥', bytes: '\t', code: 48 },
  space: { tmux: 'Space', label: ' ', bytes: ' ', code: 49 },
  backspace: { tmux: 'BSpace', label: 'Backspace', code: 51 },
  delete: { tmux: 'DC', label: 'Del', bytes: `${ESC}[3~`, code: 117 },
  insert: { tmux: 'IC', label: 'Insert' },
  escape: { tmux: 'Escape', label: 'Esc', code: 53 },
  f1: { tmux: 'F1', label: 'F1', code: 122 },
  f2: { tmux: 'F2', label: 'F2', code: 120 },
  f3: { tmux: 'F3', label: 'F3', code: 99 },
  f4: { tmux: 'F4', label: 'F4', code: 118 },
  f5: { tmux: 'F5', label: 'F5', code: 96 },
  f6: { tmux: 'F6', label: 'F6', code: 97 },
  f7: { tmux: 'F7', label: 'F7', code: 98 },
  f8: { tmux: 'F8', label: 'F8', code: 100 },
  f9: { tmux: 'F9', label: 'F9', code: 101 },
  f10: { tmux: 'F10', label: 'F10', code: 109 },
  f11: { tmux: 'F11', label: 'F11', code: 103 },
  f12: { tmux: 'F12', label: 'F12', code: 111 },
}

/** The table's row for a key's name, whatever its case; undefined for a character or an unknown name. */
export function keyRow(name: string): KeyRow | undefined {
  const lower = name.toLowerCase()
  return Object.prototype.hasOwnProperty.call(KEYS, lower) ? KEYS[lower] : undefined
}

/** How a key is named to a person: `Ctrl+Alt+Up`, `Shift+Tab`, `F5`, `a`. */
export function keyLabel(key: Key): string {
  const row = keyRow(key.key)
  const name = key.key.toLowerCase() === 'space' ? 'Space' : row ? (row.label.length === 1 && !/[A-Za-z]/.test(row.label) ? capitalize(key.key) : row.label) : key.key
  return `${key.ctrl ? 'Ctrl+' : ''}${key.meta ? 'Alt+' : ''}${key.shift && (row || key.ctrl || key.meta) ? 'Shift+' : ''}${name}`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
}
// ---- mirror part: end of the key table -------------------------------------

/**
 * The command that types one key into a pane, or undefined for a key that
 * cannot be sent. A character goes literally (`-l`); a named or modified key
 * goes by tmux's name for it (`KEYS`). One line, so one reply: `KEY_REPLIES`.
 *
 * Ctrl goes with a letter, a digit, a space or one of `[ ] \ ^ _ @ / -`: the
 * characters a terminal has a control code for. Alt goes with any printable
 * ASCII character. A modified character is quoted unless it is a letter or a
 * digit. Ctrl-\ is a real key (it sends SIGQUIT), so it is kept and not
 * refused. Bare, it would end the line `C-\`, and tmux joins a line that
 * ends in a backslash to the next one: the following command would be
 * swallowed. Inside single quotes a backslash is only text.
 */
export function keyCommand(pane: string, key: Key): string | undefined {
  if (!PANE.test(pane) || !key.key) return undefined
  const named = keyRow(key.key)?.tmux
  if (named) {
    const prefix = `${key.ctrl ? 'C-' : ''}${key.meta ? 'M-' : ''}${key.shift && named !== 'Tab' ? 'S-' : ''}`
    const name = key.shift && named === 'Tab' ? 'BTab' : named
    return commandLine('send-keys', '-t', pane, `${prefix}${name}`)
  }
  const points = [...key.key]
  if (points.length !== 1) return undefined
  const char = points[0] as string
  if (char < ' ' || char === '\x7f') return undefined
  if (key.ctrl || key.meta) {
    const isAscii = char <= '~'
    if (key.ctrl && !/^[a-zA-Z0-9\[\]\\^_@/ -]$/.test(char)) return undefined
    if (!isAscii) return undefined
    const name = `${key.ctrl ? 'C-' : ''}${key.meta ? 'M-' : ''}${char === ' ' ? 'Space' : char.toLowerCase()}`
    return commandLine('send-keys', '-t', pane, /^[a-zA-Z0-9]$/.test(char) || char === ' ' ? name : quote(name))
  }
  return commandLine('send-keys', '-t', pane, '-l', '--', quote(char))
}

// ---- mirror part: text, pastes, and batches of keys ---------------------------

/** The most characters one `send-keys -l` carries; longer text goes in several. */
export const TEXT_CHUNK = 512
/** The most characters of one paste. More is not sent, and the person is told. */
export const PASTE_LIMIT = 65536

/**
 * Text as a tmux double-quoted word. Inside double quotes tmux reads `\\`,
 * `\"`, `\$` and octal `\ooo` escapes, so every control character, a newline
 * above all, travels inside the one command line. `$` is escaped so that no
 * environment variable is expanded. Characters above ASCII pass as they are.
 */
export function tmuxString(text: string): string {
  let out = '"'
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (char === '\\' || char === '"' || char === '$') out += `\\${char}`
    else if (code < 0x20 || code === 0x7f) out += `\\${code.toString(8).padStart(3, '0')}`
    else out += char
  }
  return `${out}"`
}

/**
 * The commands that deliver `text` to a pane as typed or pasted text, and
 * what tmux answers them with. Text with no control character goes literally
 * with `send-keys -l`, in pieces of `TEXT_CHUNK`. Text with one (a newline: a
 * paste of several lines) is put in a tmux buffer of its own and pasted with
 * `paste-buffer -p`, which wraps it in bracketed-paste marks when the program
 * asked for them: the program then takes it as a paste, and a newline in it
 * does not submit. `buffer` names the buffer; it is deleted by the paste.
 * Undefined for no text, text over `PASTE_LIMIT`, or a bad pane or buffer.
 */
export function textCommands(pane: string, text: string, buffer: string): { text: string; replies: Expected[] } | undefined {
  if (!PANE.test(pane) || !text || [...text].length > PASTE_LIMIT || !/^[A-Za-z0-9_-]+$/.test(buffer)) return undefined
  const hasControl = [...text].some(char => char < ' ' || char === '\x7f')
  if (hasControl) {
    const set = commandLine('set-buffer', '-b', buffer, '--', tmuxString(text))
    const paste = commandLine('paste-buffer', '-p', '-d', '-b', buffer, '-t', pane)
    return set && paste ? { text: set + paste, replies: ['key', 'key'] } : undefined
  }
  const points = [...text]
  let out = ''
  const replies: Expected[] = []
  for (let at = 0; at < points.length; at += TEXT_CHUNK) {
    const line = commandLine('send-keys', '-t', pane, '-l', '--', quote(points.slice(at, at + TEXT_CHUNK).join('')))
    if (!line) return undefined
    out += line
    replies.push('key')
  }
  return { text: out, replies }
}

/** One key from a surface's batch: its number in that surface's count, and the key. */
export type NumberedKey = Key & { n: number }

/** What a surface module posts: its own id, and the keys not yet known to be taken, oldest first. */
export type KeyBatch = { id: string; keys: NumberedKey[] }

/**
 * The keys of a batch not taken before, and the new last number taken from
 * that batch's id. `after` is the last number taken from it (0 for none).
 * A surface posts at most once a frame, and a later post replaces one not yet
 * delivered, so each post carries every key not yet acknowledged: a key is
 * delivered by whichever post arrives, and a key already taken is skipped by
 * its number.
 */
export function takeBatch(after: number, batch: KeyBatch): { keys: Key[]; n: number } {
  const keys: Key[] = []
  let top = after
  for (const item of batch.keys) {
    if (!Number.isInteger(item.n) || item.n <= after || typeof item.key !== 'string') continue
    keys.push({ key: item.key, ...(item.ctrl ? { ctrl: true } : {}), ...(item.shift ? { shift: true } : {}), ...(item.meta ? { meta: true } : {}) })
    top = Math.max(top, item.n)
  }
  return { keys, n: top }
}

/** Whether a message from a surface module is a batch of numbered keys. */
export function isKeyBatch(data: unknown): data is KeyBatch {
  const batch = data as { id?: unknown; keys?: unknown } | null
  return !!batch && typeof batch.id === 'string' && Array.isArray(batch.keys)
}

/** One step of sending a run of keys: a stretch of plain text, or one key on its own. */
export type KeyStep = { kind: 'text'; text: string } | { kind: 'key'; key: Key } | { kind: 'leave' }

/**
 * A run of keys as steps, in order. Characters typed one after another with
 * no modifier join into one text step, so a burst of typing is one literal
 * send. A key whose `key` is more than one character and has no name in
 * `KEYS` is text too: a surface that hands a paste over as one key. So is
 * Space. Ctrl+]
 * ends the run: it becomes a `leave` step, and nothing after it is sent.
 */
export function keySteps(keys: readonly Key[]): KeyStep[] {
  const steps: KeyStep[] = []
  const addText = (text: string) => {
    const before = steps[steps.length - 1]
    if (before?.kind === 'text') before.text += text
    else steps.push({ kind: 'text', text })
  }
  for (const key of keys) {
    if (isLeaveKey(key)) {
      steps.push({ kind: 'leave' })
      break
    }
    // Space is named by the engine, but it is text: it joins the run.
    if (!key.ctrl && !key.meta && key.key.toLowerCase() === 'space') {
      addText(' ')
      continue
    }
    const isPlain = !key.ctrl && !key.meta && !keyRow(key.key)
    const points = [...key.key]
    if (isPlain && points.length === 1 && points[0] !== undefined && points[0] >= ' ' && points[0] !== '\x7f') addText(key.key)
    else if (isPlain && points.length > 1 && !/^ctrl\+|^alt\+|^meta\+|^shift\+/i.test(key.key)) addText(key.key)
    else steps.push({ kind: 'key', key })
  }
  return steps
}
// ---- mirror part: end of text, pastes, and batches ----------------------------

/**
 * How long to wait before the next frame may be asked for, in milliseconds: 0
 * when one may be asked for now. `last` is when the one before was asked for,
 * `every` the least time between two. A burst of output then costs one frame
 * for each `every`, and the caller asks once more when the wait is over, so the
 * last change is never missed. A clock that went backwards waits for nothing.
 */
export function frameWait(last: number | undefined, now: number, every: number): number {
  if (last === undefined || now < last) return 0
  return Math.max(0, last + every - now)
}

/** The most frames that may be waiting for their replies at once. */
export const MAX_FRAMES_ASKED = 8

/**
 * Whether one more frame may be asked for. A child that has stopped answering
 * is asked again each time an ask is given up; without this limit the list of
 * replies still to come would grow for as long as the mirror is shown. Keys
 * are not counted: a key the person typed is always written.
 */
export function mayAskFrame(pending: Pending, limit: number = MAX_FRAMES_ASKED): boolean {
  return pending.filter(entry => entry.kind === 'size').length < limit
}

/** What the mirror last turned into cells: the screen's text and the grid it was laid out for. */
export type Shown = { screen: string; columns: number; rows: number }

/** Whether a captured screen is the one already shown, in the same grid: nothing to convert, nothing to paint. */
export function isShown(shown: Shown | undefined, screen: string, columns: number, rows: number): boolean {
  return shown !== undefined && shown.screen === screen && shown.columns === columns && shown.rows === rows
}

/**
 * Whether a key leaves typing: Ctrl+]. It is never sent to the session. A
 * terminal that does not report modifiers hands the same key over as the
 * control character it stands for (U+001D), so that spelling counts too.
 * Ctrl+] is telnet's own "leave the session" key, and no agent's terminal
 * program binds it; Ctrl+C and Ctrl+D never reach a plugin, and Escape is a
 * key an agent needs.
 */
export function isLeaveKey(key: Key): boolean {
  if (key.meta) return false
  return (key.ctrl === true && key.key === ']') || key.key === '\x1d' || key.key.toLowerCase() === 'ctrl+]'
}
