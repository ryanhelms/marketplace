// Sessions outside tmux: which terminal program shows a session, and the
// commands that read its screen, bring it to the front, or would move the
// session into tmux. Pure: the caller runs what these build.
//
// Nothing here types into a terminal: these build the scripts, and
// `stillInTab` says whether one that types may be run at all.

import type { PsRow } from './discover'
// mirror part: the one key table.
import { keyLabel, keyRow } from './tmuxctl'

/** Terminal programs whose tabs can be found by tty and read or raised with AppleScript. */
export type TerminalApp = 'terminal-app' | 'iterm'

const APPS: { app: TerminalApp; pattern: RegExp }[] = [
  { app: 'terminal-app', pattern: /\/Terminal\.app\// },
  { app: 'iterm', pattern: /\/iTerm(2)?\.app\// },
]

const TTY = /^\/dev\/ttys?\d+$/

/** Claude Code's own terminal host and daemon, which own a background session's pseudo-terminal. */
const PTY_HOST = /(^|\/)claude (bg-pty-host|daemon)\b/

/** The terminal device a process runs on, and the terminal program above it in the process tree. */
export function terminalOf(pid: number, ps: Map<number, PsRow>): { tty?: string; terminal?: TerminalApp } {
  const tty = ps.get(pid)?.tty
  let at: number | undefined = pid
  for (let hops = 0; at !== undefined && hops < 30; hops++) {
    const row = ps.get(at)
    if (!row) break
    // A pseudo-terminal Claude Code hosts itself (a background session's): no terminal program shows it,
    // whatever started the host.
    if (PTY_HOST.test(row.args)) return {}
    const hit = APPS.find(({ pattern }) => pattern.test(row.args))
    if (hit) return { tty, terminal: hit.app }
    at = row.ppid
  }
  return { tty }
}

export function canRead(terminal: string | undefined, tty: string | undefined): terminal is TerminalApp {
  return (terminal === 'terminal-app' || terminal === 'iterm') && tty !== undefined && TTY.test(tty)
}

/**
 * A script that finds the tab (Terminal) or session (iTerm2) on a tty and runs
 * `each` on it. `it` in `each` is the tab or session, addressed by index.
 *
 * Tabs are addressed by index and never through a `repeat with t in tabs`
 * variable. Such a variable is a reference to a list item, and `contents of`
 * a reference gives the object it refers to: the tab, printed as "tab 1 of
 * window id 259", not the tab's `contents` property.
 */
function forTty(app: TerminalApp, tty: string, each: (it: string) => string[]): string | undefined {
  if (!TTY.test(tty)) return undefined
  if (app === 'terminal-app') {
    return [
      'tell application "Terminal"',
      '  repeat with w in windows',
      '    repeat with i from 1 to (count of tabs of w)',
      `      if tty of tab i of w is "${tty}" then`,
      ...each('tab i of w').map(line => `        ${line}`),
      '      end if',
      '    end repeat',
      '  end repeat',
      'end tell',
    ].join('\n')
  }
  return [
    'tell application "iTerm2"',
    '  repeat with w in windows',
    '    repeat with i from 1 to (count of tabs of w)',
    '      repeat with j from 1 to (count of sessions of tab i of w)',
    `        if tty of session j of tab i of w is "${tty}" then`,
    ...each('session j of tab i of w').map(line => `          ${line}`),
    '        end if',
    '      end repeat',
    '    end repeat',
    '  end repeat',
    'end tell',
  ].join('\n')
}

/** AppleScript that returns what the session's tab shows, as plain text. It changes nothing. */
export function screenScript(app: TerminalApp, tty: string): string | undefined {
  return forTty(app, tty, it => [`return contents of ${it}`])
}

/** AppleScript that brings the session's tab and window to the front. */
export function focusScript(app: TerminalApp, tty: string): string | undefined {
  return forTty(app, tty, it =>
    app === 'terminal-app'
      ? [`set selected tab of w to ${it}`, 'set index of w to 1', 'activate', 'return "ok"']
      : [`select ${it}`, 'select tab i of w', 'select w', 'activate', 'return "ok"'],
  )
}

/** A word quoted for a POSIX shell. */
export function shellQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`
}

/**
 * The command that starts a Claude session again inside tmux, keeping its id.
 * The session must be ended first: what it was running does not carry over.
 */
export function tmuxCommand(session: { key: string; name: string; cwd: string }): string | undefined {
  const id = /^claude:([A-Za-z0-9-]+)$/.exec(session.key)?.[1]
  if (!id || !session.cwd) return undefined
  const name = session.name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || `claude-${id.slice(0, 8)}`
  return `tmux new-session -d -s ${shellQuote(name)} -c ${shellQuote(session.cwd)} ${shellQuote(`claude --resume ${id}`)}`
}

// ---- Typing into a Terminal.app tab ---------------------------------------
//
// Terminal's `do script … in <tab>` delivers exact bytes into one tab, in
// front or not, and always adds one carriage return. So a tab can be typed
// into a line at a time: the keys of a line are collected, and Enter sends
// them. A key that must arrive without a return (Escape, Ctrl+C, a lone
// digit) cannot go this way; `bareKeyScript` covers those, at a cost.

export type Key = { key: string; ctrl?: boolean; shift?: boolean; meta?: boolean }

const ESC = '\x1b'
/**
 * What a key adds to a line: the bytes a full-screen program expects, and how
 * the board shows it. Undefined for a key that cannot be part of a line:
 * Enter sends the line, Backspace edits it, and Escape or a Ctrl key would be
 * read together with the bytes that follow it.
 */
export function lineKey(key: Key): { bytes: string; label: string } | undefined {
  if (key.ctrl || key.meta) return undefined
  const name = key.key.toLowerCase()
  if (name === 'tab' && key.shift) return { bytes: `${ESC}[Z`, label: '⇤' }
  // mirror part: the bytes come from the one key table (lib/tmuxctl.ts).
  const named = keyRow(name)
  if (named) return named.bytes === undefined ? undefined : { bytes: named.bytes, label: named.label }
  const points = [...key.key]
  if (points.length !== 1) return undefined
  const code = (points[0] as string).codePointAt(0) ?? 0
  return code >= 0x20 && code !== 0x7f ? { bytes: points[0] as string, label: points[0] as string } : undefined
}

/** A line as the board shows it: sequences as arrows, with a space around each. */
export function lineLabel(keys: Key[]): string {
  let out = ''
  for (const key of keys) {
    const part = lineKey(key)
    if (!part) continue
    out += part.bytes.length > 1 || part.bytes === '\t' ? `${out && !out.endsWith(' ') ? ' ' : ''}${part.label} ` : part.label
  }
  return out
}

export function lineBytes(keys: Key[]): string {
  return keys.map(key => lineKey(key)?.bytes ?? '').join('')
}

/**
 * Text as an AppleScript string expression. Plain printable ASCII is quoted;
 * everything else, quotes and backslashes included, is given by character id,
 * so nothing in the text can end the string or the script.
 */
export function appleString(text: string): string {
  const parts: string[] = []
  let run = ''
  const flush = () => {
    if (run) parts.push(`"${run}"`)
    run = ''
  }
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0
    if (code >= 0x20 && code <= 0x7e && char !== '"' && char !== '\\') run += char
    else {
      flush()
      parts.push(`(character id ${code})`)
    }
  }
  flush()
  return parts.length ? parts.join(' & ') : '""'
}

/** AppleScript that types `text` into the session's Terminal.app tab. Terminal adds one return after it. */
export function typeScript(app: TerminalApp, tty: string, text: string): string | undefined {
  if (app !== 'terminal-app') return undefined
  return forTty(app, tty, it => [`do script ${appleString(text)} in ${it}`, 'return "ok"'])
}

// ---- mirror part: what a Terminal.app tab does with each key ------------------

/**
 * What one key does while a line is written for a Terminal.app tab. `line`:
 * it joins the line. `send`: Enter, the line goes. `erase`: Backspace takes
 * the last key back. `clear`: Escape clears the line. `refuse`: the tab
 * cannot take it this way, and `say` tells the person why and what to do.
 *
 * A tab is typed into with `do script`, which delivers a whole line and adds a
 * return. A key whose bytes would be read together with the next ones (Ctrl,
 * Alt, Escape), or that has no bytes in a line at all (F1 to F12, Insert),
 * cannot go that way.
 */
export type TabKey =
  | { kind: 'line'; bytes: string; label: string }
  | { kind: 'send' }
  | { kind: 'erase' }
  | { kind: 'clear' }
  | { kind: 'refuse'; say: string }

export function tabKey(key: Key): TabKey {
  const name = key.key.toLowerCase()
  const plain = !key.ctrl && !key.meta
  if (plain && (name === 'return' || name === 'enter')) return { kind: 'send' }
  if (plain && name === 'backspace') return { kind: 'erase' }
  if (plain && name === 'escape') return { kind: 'clear' }
  const part = lineKey(key)
  if (part) return { kind: 'line', ...part }
  const label = keyLabel(key)
  if (key.meta) {
    return { kind: 'refuse', say: `Not sent: ${label} cannot go to a Terminal tab from here. A Terminal tab takes a line at a time. Press o to go to the tab and press it there (Alt keys need "Use Option as Meta key" in Terminal's settings).` }
  }
  if (key.ctrl) {
    return { kind: 'refuse', say: `Not sent: ${label} cannot go to a Terminal tab from here. A Terminal tab takes a line at a time. Use the Ctrl+C button, or press o to go to the tab.` }
  }
  return { kind: 'refuse', say: `Not sent: ${label} cannot go to a Terminal tab from here. A Terminal tab takes a line at a time. Press o to go to the tab and press it there.` }
}
// ---- mirror part: end ----------------------------------------------------------

/** A key that can be pressed alone, with no return after it. */
export type BareKey = { kind: 'escape' } | { kind: 'interrupt' } | { kind: 'keys'; keys: Key[] }

/** The System Events lines that press a bare key, or undefined when it has none. */
function pressLines(key: BareKey): string[] | undefined {
  if (key.kind === 'escape') return ['key code 53']
  if (key.kind === 'interrupt') return ['keystroke "c" using control down']
  const lines: string[] = []
  for (const item of key.keys) {
    if (item.ctrl || item.meta) return undefined
    const code = keyRow(item.key)?.code
    if (code !== undefined) lines.push(`key code ${code}${item.shift ? ' using shift down' : ''}`)
    else if (lineKey(item) && [...item.key].length === 1) lines.push(`keystroke ${appleString(item.key)}`)
    else return undefined
  }
  return lines.length ? lines : undefined
}

/**
 * AppleScript that presses a key in the session's Terminal.app tab with no
 * return after it. A key event goes to whatever has the keyboard, so the tab
 * is raised, the key pressed, and the window that was in front restored. What
 * the person types in Terminal in between goes to that tab.
 *
 * It answers `not-front` and does nothing when Terminal is not the app in
 * front: the key would go to another program. It answers `gone` when no tab
 * is on the tty.
 */
export function bareKeyScript(app: TerminalApp, tty: string, key: BareKey): string | undefined {
  const press = pressLines(key)
  if (app !== 'terminal-app' || !TTY.test(tty) || !press) return undefined
  // `before` and `target` would be shorter names; `before` is a reserved word in AppleScript.
  return [
    'tell application "Terminal"',
    '  if not frontmost then return "not-front"',
    '  set priorWindow to id of front window',
    '  set goalWindow to missing value',
    '  repeat with w in windows',
    '    repeat with i from 1 to (count of tabs of w)',
    `      if tty of tab i of w is "${tty}" then set goalWindow to id of w`,
    '    end repeat',
    '  end repeat',
    '  if goalWindow is missing value then return "gone"',
    '  set index of window id goalWindow to 1',
    'end tell',
    'delay 0.05',
    'tell application "System Events"',
    ...press.map(line => `  ${line}`),
    'end tell',
    'delay 0.05',
    'tell application "Terminal" to set index of window id priorWindow to 1',
    'return "ok"',
  ].join('\n')
}

// ---- Is the session still in that tab? ---------------------------------------
//
// A line or a key is addressed to a tab by its tty, and the tty comes from a
// snapshot that can be a minute old. If the agent has ended since, the tab
// shows a shell and the line would run as a command. If the tab was closed,
// the tty may belong to another tab by now. So the process list is read again
// right before every send, and this decides.

const RUNNERS = new Set(['node', 'bun', 'deno', 'python', 'python3', 'npx'])

function programName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/\.(m?js|cjs|py)$/, '')
}

/**
 * Whether a command line runs the program `name`: as the program itself
 * (`claude`, `/opt/bin/claude --resume x`) or as a script given to a runner
 * (`node /opt/lib/claude.js`). A login shell (`-zsh`) runs nothing.
 */
export function runsProgram(args: string, name: string): boolean {
  if (!name) return false
  const tokens = args.trim().split(/\s+/)
  const first = tokens[0] ?? ''
  if (!first || first.startsWith('-')) return false
  if (programName(first) === name) return true
  if (!RUNNERS.has(programName(first))) return false
  const script = tokens.slice(1).find(token => !token.startsWith('-'))
  return script !== undefined && programName(script) === name
}

/**
 * Whether a command line runs Claude Code: the program `claude`, or an
 * installed version run by its own path (`…/claude/versions/2.1.0`), which is
 * how a session that updated itself appears in the process list.
 */
export function runsClaude(args: string): boolean {
  if (runsProgram(args, 'claude')) return true
  return /^\S*\/claude\/versions\/\d[\w.-]*$/.test(args.trim().split(/\s+/)[0] ?? '')
}

/**
 * `ended`: no such process. `moved`: it runs on another terminal device, or on
 * none. `changed`: the process with that number is no longer the agent.
 * `unknown`: the snapshot gave no process number or device to check against.
 */
export type TabCheck = { ok: true } | { ok: false; why: 'ended' | 'moved' | 'changed' | 'unknown'; say: string }

/**
 * Whether a session can still be typed into through the tab on `tty`: its
 * process is alive, still on that tty, and still runs the agent. `rows` is the
 * process list read right now. `isAgent`: the program's name (`claude`), or a
 * test of a command line. `say` is what to tell the person; nothing is sent.
 */
export function stillInTab(
  rows: PsRow[],
  pid: number,
  tty: string | undefined,
  isAgent: string | ((args: string) => boolean),
): TabCheck {
  const no = (why: 'ended' | 'moved' | 'changed' | 'unknown', say: string): TabCheck => ({ ok: false, why, say: `Not sent: ${say}` })
  if (!Number.isInteger(pid) || pid <= 1 || !tty || !TTY.test(tty)) {
    return no('unknown', 'this session cannot be checked against its terminal tab. Scan again, then retry.')
  }
  if (!rows.length) return no('unknown', 'the process list could not be read, so the tab cannot be checked. Try again.')
  const row = rows.find(item => item.pid === pid)
  if (!row) return no('ended', 'that session has ended. Its tab may now show a shell or another program.')
  if (row.tty !== tty) return no('moved', 'that session is no longer in that terminal tab.')
  const isSame = typeof isAgent === 'string' ? runsProgram(row.args, isAgent) : safely(isAgent, row.args)
  if (!isSame) return no('changed', 'the program in that terminal tab is no longer that session.')
  return { ok: true }
}

function safely(test: (args: string) => boolean, args: string): boolean {
  try {
    return test(args) === true
  } catch {
    return false
  }
}

/**
 * How long to wait before the next read of something that cannot say when it
 * changed (a terminal tab's text, a transcript file), in milliseconds.
 * `unchanged` counts the reads in a row that found nothing new: the wait
 * starts at `fast` and doubles with each one, up to `cap`. The caller puts
 * the count back to 0 when a read finds a change, or when the person types or
 * presses anything, so the fast rate is back at once.
 */
export function readDelay(unchanged: number, fast: number, cap: number): number {
  const count = Number.isFinite(unchanged) && unchanged > 0 ? Math.min(30, Math.floor(unchanged)) : 0
  return Math.max(1, Math.min(Math.max(fast, cap), fast * 2 ** count))
}
