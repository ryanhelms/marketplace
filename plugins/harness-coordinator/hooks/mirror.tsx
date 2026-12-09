import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { encodeCells, screenGrid, screenRows } from '../lib/ansi'
import { agentKindOf, parsePs } from '../lib/discover'
import { FEATURES, LIVE_PANE, targetOf } from '../lib/features'
import {
  bareKeyScript,
  lineBytes,
  lineKey,
  lineLabel,
  tabKey,
  readDelay,
  runsClaude,
  screenScript,
  stillInTab,
  typeScript,
  type BareKey,
  type TerminalApp,
} from '../lib/terminal'
import {
  ATTACH_FLAGS,
  FRAME_REPLIES,
  KEY_REPLIES,
  controlState,
  expectReplies,
  feed,
  forgetReplies,
  frameCommands,
  frameWait,
  isLeaveKey,
  isOverdue,
  isKeyBatch,
  isShown,
  keyCommand,
  keySteps,
  mayAskFrame,
  PASTE_LIMIT,
  settle,
  takeBatch,
  textCommands,
  type Key,
  type KeyStep,
} from '../lib/tmuxctl'
import { tailRange, takeTail, transcriptPath } from '../lib/transcript'
// A cycle: board.tsx imports this file too. Both are used only inside functions.
import { boardClosed, keyPressed } from './board'
import { tell } from './hands'
import { tick } from './scan'
import { MIRROR_KEY, PANE, SNAPSHOT_TAG, run, type Live, type On, type State } from './state'
import { LIVE_HEAD_ROWS, LIVE_KEYS, LIVE_SCREEN, type LiveModel } from '../views/mirror-full'

// The live view and typing: the tmux control child, reading a terminal tab,
// writing a line, bare keys, following a transcript, and the key hooks.

const FRAME_MS = 33
const HEARTBEAT_MS = 1000
const LEAVE_TYPING_MS = 400
// A surface with no cell grid is redrawn for each frame, ten times a second at most.
const TEXT_FRAME_MS = 100
// A line of plain text longer than this is treated as a prompt, not as keys. A line of 43
// characters was submitted by its Enter in a live run, and one of 66 was not.
const LONG_LINE = 40
// A terminal program's tab is read, and a transcript file followed, on a timer: neither can say when it changed.
// Each read that finds nothing new doubles the wait, up to the slow rate; a change, a key or a press
// on the board puts it back to the fast one.
const TERMINAL_READ_MS = 1000
const TERMINAL_SLOW_MS = 8000
const TRANSCRIPT_READ_MS = 2000
const TRANSCRIPT_SLOW_MS = 16000

// The atoms this file reads or writes. An atom is declared in each file that uses it: the engine
// lists a module's state from declarations it can read in the file itself, and refuses an atom
// imported from another file. state.ts lists them all, and holds the tags and the first values
// that are more than a literal, so the copies cannot differ in those.
const snapshotAtom = atom({ plugin: 'harness-coordinator', key: 'snapshot' } as const, null, SNAPSHOT_TAG)
const frameAtom = atom({ plugin: 'harness-coordinator', key: 'frame' } as const, 0)
const transcriptAtom = atom({ plugin: 'harness-coordinator', key: 'transcript' } as const, null)
const handsAtom = atom({ plugin: 'harness-coordinator', key: 'hands' } as const, null)
const mirrorAtom = atom({ plugin: 'harness-coordinator', key: 'mirror' } as const, null)

/**
 * Ask the held child for the pane's screen and size. One ask at a time; a change meanwhile asks
 * again. `isOutput`: the pane printed something. Such asks are one for each `FRAME_MS` at most,
 * and one more is made when that time has passed: a burst of output costs one frame, and the last
 * change is still shown. An ask for any other reason (a key typed, a new size, the beat) is made at once.
 */
export async function askFrame($: EngineInterface, live: Live, isOutput = false) {
  if (!live.token || !live.pane) return
  // The clock is read before the checks, so nothing waits between testing `isAsking` and setting it.
  const now = await $.clock.now()
  const token = live.token
  if (!token || !live.pane) return
  // An ask whose answer never came is given up, or the mirror would stay frozen for good.
  if (live.isAsking && !isOverdue(live.askedAt, now)) {
    live.isDirty = true
    return
  }
  const wait = isOutput ? frameWait(live.lastAsk, now, FRAME_MS) : 0
  if (wait > 0) {
    live.trailing ??= $.clock.after(wait, () => {
      live.trailing = undefined
      void askFrame($, live, true).catch(() => undefined)
    })
    return
  }
  // A child that answers nothing is not asked for ever more frames.
  if (!mayAskFrame(live.pending)) return
  const commands = frameCommands(live.pane)
  if (!commands) return
  live.isAsking = true
  live.askedAt = now
  live.lastAsk = now
  live.isDirty = false
  // Expected in the same step as the write: tmux answers in the order the lines reach it.
  const prior = live.pending
  live.pending = expectReplies(prior, FRAME_REPLIES)
  const added = live.pending.slice(prior.length)
  const isSent = await $.process.send({ token, text: commands }).then(
    () => true,
    () => false,
  )
  if (!isSent && live.token === token) {
    live.pending = forgetReplies(live.pending, added)
    live.isAsking = false
    live.askedAt = undefined
  }
}

/** Paint the last screen into the mounted Raster. No redraw: the cells are swapped in place. */
async function paint($: EngineInterface, live: Live) {
  // The full-window view is the one on screen: it is painted at its own size, in its own pane.
  if (live.full) return paintFull($, live, live.full)
  const { screen, columns, rows } = live
  if (screen === undefined || !columns || !rows) return
  // The same text in the same grid as last time: nothing is converted and nothing is painted.
  if (live.cells !== undefined && isShown(live.painted, screen, columns, rows)) return
  const cells = encodeCells(screenGrid(screen, columns, rows).words)
  live.painted = { screen, columns, rows }
  if (cells === live.cells) return
  live.cells = cells
  if (live.drawsText) {
    const wait = frameWait(live.lastTextFrame, await $.clock.now(), TEXT_FRAME_MS)
    if (wait === 0) await redrawText($, live)
    // Too soon after the last redraw: one redraw waits for its turn, so the last frame is always drawn.
    else {
      live.textTimer ??= $.clock.after(wait, () => {
        live.textTimer = undefined
        void redrawText($, live).catch(() => undefined)
      })
    }
  }
  await $.ui.blit({ requestId: PANE, key: MIRROR_KEY, cells, columns, rows }).catch(() => undefined)
}

/** Paint the last screen into the full-window view, at that view's size. */
async function paintFull($: EngineInterface, live: Live, full: NonNullable<Live['full']>) {
  const screen = live.screen
  const { columns, rows } = full
  if (screen === undefined || !columns || !rows) return
  if (full.cells !== undefined && isShown(full.painted, screen, columns, rows)) return
  const cells = encodeCells(screenGrid(screen, columns, rows).words)
  full.painted = { screen, columns, rows }
  if (cells === full.cells) return
  full.cells = cells
  if (full.drawsText) {
    const wait = frameWait(live.lastTextFrame, await $.clock.now(), TEXT_FRAME_MS)
    if (wait === 0) await redrawText($, live)
    else {
      live.textTimer ??= $.clock.after(wait, () => {
        live.textTimer = undefined
        void redrawText($, live).catch(() => undefined)
      })
    }
  }
  await $.ui.blit({ requestId: LIVE_PANE, key: LIVE_SCREEN, cells, columns, rows }).catch(() => undefined)
}

/** Redraw a surface that has no cell grid: it draws the screen as text, from the frame counter. */
async function redrawText($: EngineInterface, live: Live) {
  live.lastTextFrame = await $.clock.now()
  await update($, frameAtom, frame => frame + 1)
}

/**
 * A read repeated on a timer, for something that cannot say when it changed. `look` answers
 * whether it found something new. Each read that did not doubles the wait, from `fast` up to
 * `slow`; a change puts it back to `fast`, and so does `wake`, at once.
 */
function repeatRead($: EngineInterface, fast: number, slow: number, look: () => Promise<boolean>) {
  let unchanged = 0
  let armedFor = 0
  let isStopped = false
  let isLooking = false
  let isWoken = false
  let timer: { cancel: () => void } | undefined
  const arm = () => {
    if (isStopped) return
    armedFor = readDelay(unchanged, fast, slow)
    timer = $.clock.after(armedFor, () => {
      timer = undefined
      isLooking = true
      void look()
        .catch(() => false)
        .then(isChanged => {
          isLooking = false
          unchanged = isChanged || isWoken ? 0 : unchanged + 1
          isWoken = false
          arm()
        })
    })
  }
  arm()
  return {
    cancel: () => {
      isStopped = true
      timer?.cancel()
    },
    wake: () => {
      unchanged = 0
      if (isStopped) return
      if (isLooking) isWoken = true
      // A wait already at the fast rate is left alone: a key for each wait would put the read off for good.
      else if (armedFor > fast) {
        timer?.cancel()
        arm()
      }
    },
  }
}

/** The person did something: the timed reads go back to their fast rate. */
function stir(state: State) {
  state.live.wake?.()
  state.transcript.wake?.()
}

/** Read what the held child prints until it ends. Runs detached, for the child's life. */
async function follow($: EngineInterface, live: Live, token: NonNullable<Live['token']>) {
  let hasEnded = false
  while (!hasEnded && live.token === token) {
    const piece = await $.process.read({ token }).catch(() => undefined)
    if (!piece || 'exit' in piece) break
    // Another child took this one's place while the read waited: its text is not this mirror's.
    if (live.token !== token) break
    if (!('text' in piece) || piece.stream !== 'stdout') continue
    for (const event of feed(live.control, piece.text)) {
      if (event.kind === 'exit') {
        hasEnded = true
        break
      }
      if (live.token !== token) break
      if (event.kind === 'output') {
        if (event.pane === live.pane) void askFrame($, live, true).catch(() => undefined)
        continue
      }
      // A block tmux made by itself answers nothing; a reply to a key is counted and dropped.
      const settled = settle(live.pending, event)
      live.pending = settled.rest
      const what = settled.kind
      if (what === 'screen' && !event.isError) live.screen = event.lines.join('\n')
      if (what === 'size') {
        live.isAsking = false
        live.askedAt = undefined
        const [width, height] = (event.lines[0] ?? '').split(' ').map(Number)
        const pane = live.pane ?? ''
        const sized = live.sized
        // Written only when it changed: a write redraws the pane, a blit does not. What was written
        // last is remembered here, so a frame of the same size reads nothing either.
        if (width && height && !(sized && sized.pane === pane && sized.width === width && sized.height === height)) {
          live.sized = { pane, width, height }
          await update($, mirrorAtom, () => ({ pane, width, height, typing: live.isTyping, source: 'tmux' }))
        }
        await paint($, live)
        // The pane changed while this frame was on its way: ask again, once a frame's time has passed.
        if (live.isDirty) void askFrame($, live, true).catch(() => undefined)
      }
    }
  }
  // The mirror this child feeds is stopped with it. A child that is no longer the mirror's own is
  // closed by itself, so the mirror that replaced it is left alone and no child is left running.
  if (live.token === token) await stopMirror($, live)
  else await $.process.close({ token }).catch(() => undefined)
}

export async function stopMirror($: EngineInterface, live: Live) {
  const token = live.token
  // The full-window view shows this mirror: it goes with it.
  const wasFull = live.full !== undefined
  live.full = undefined
  live.beat?.cancel()
  live.trailing?.cancel()
  live.textTimer?.cancel()
  live.generation++
  Object.assign(live, {
    token: undefined,
    session: undefined,
    pane: undefined,
    control: controlState(),
    pending: [],
    isAsking: false,
    askedAt: undefined,
    isDirty: false,
    screen: undefined,
    cells: undefined,
    isTyping: false,
    beat: undefined,
    tab: undefined,
    line: [],
    remote: false,
    lastAsk: undefined,
    trailing: undefined,
    painted: undefined,
    sized: undefined,
    textTimer: undefined,
    wake: undefined,
  })
  if (token) await $.process.close({ token }).catch(() => undefined)
  if (wasFull) await $.ui.close({ id: LIVE_PANE }).catch(() => undefined)
  await update($, mirrorAtom, () => null)
}

/**
 * Show a pane live. The child attaches with `ignore-size`, so it never resizes
 * the session it watches, and never `read-only`, which would make other
 * programs' send-keys to that session fail.
 */
export async function startMirror($: EngineInterface, state: State, session: string, pane: string) {
  const live = state.live
  // No pane to show: the session shown before must not stay mirrored in its place.
  if (!/^%\d+$/.test(pane)) return stopMirror($, live)
  if (live.token && live.session === session) {
    // The same tmux session: keep the child, show another of its panes.
    Object.assign(live, { pane, screen: undefined, cells: undefined, isTyping: false, painted: undefined, sized: undefined })
    await update($, mirrorAtom, () => ({ pane, width: 0, height: 0, typing: false, source: 'tmux' }))
    return askFrame($, live)
  }
  const stopped = stopMirror($, live)
  // Read before the first wait: a later start or stop moves it on, and this start then gives way.
  const mine = live.generation
  await stopped
  if (live.generation !== mine) return
  const opened = await $.process
    .open({ argv: ['tmux', '-C', 'attach', '-t', `=${session}`, '-f', ATTACH_FLAGS] })
    .catch(() => undefined)
  if (!opened) return
  if (live.generation !== mine) {
    // Overtaken while the child was opening: it belongs to no mirror, so it is closed here.
    await $.process.close({ token: opened.token }).catch(() => undefined)
    return
  }
  // All set before the next wait, so that a stop during it finds the child and the timer.
  Object.assign(live, { token: opened.token, session, pane, pending: [] })
  // A change that prints nothing (a cursor move) is caught by a slow beat, which also
  // checks that the board is still on screen.
  live.beat = $.clock.every(HEARTBEAT_MS, () => {
    void askFrame($, live)
    void checkBoard($, state).catch(() => undefined)
  })
  void follow($, live, opened.token).catch(() => undefined)
  await update($, mirrorAtom, () => ({ pane, width: 0, height: 0, typing: false, source: 'tmux' }))
  await askFrame($, live)
}

/**
 * Show the tab of a terminal program in place of a tmux pane. Read-only: the
 * tab's text is read on a timer, and nothing is ever typed into it.
 */
export async function startTerminalMirror($: EngineInterface, state: State, app: TerminalApp, tty: string, pid: number, kind: string) {
  const live = state.live
  const stopped = stopMirror($, live)
  const mine = live.generation
  await stopped
  if (live.generation !== mine) return
  const script = screenScript(app, tty)
  if (!script) return
  live.tab = { app, tty, pid, kind }
  // Terminal.app takes a line at a time; another terminal program is read-only.
  const line = app === 'terminal-app' ? '' : undefined
  /** Read the tab's text. True when it is not what the last read found. */
  const readTab = async () => {
    if (live.tab?.tty !== tty) return false
    const shot = await run($, ['osascript', '-e', script])
    if (live.tab?.tty !== tty || !shot || shot.exitCode !== 0) return false
    const isChanged = shot.stdout !== live.screen
    live.screen = shot.stdout
    await paint($, live)
    return isChanged
  }
  // The read slows down while the tab shows the same text. The look at the board does not: it is
  // one call to the engine, and it is what ends typing when the board leaves the screen.
  const reads = repeatRead($, TERMINAL_READ_MS, TERMINAL_SLOW_MS, readTab)
  const looks = $.clock.every(HEARTBEAT_MS, () => void checkBoard($, state).catch(() => undefined))
  // Set before the next wait, so that a stop during it finds the timers.
  live.beat = {
    cancel: () => {
      reads.cancel()
      looks.cancel()
    },
  }
  live.wake = reads.wake
  await update($, mirrorAtom, () => ({ pane: '', width: 0, height: 0, typing: false, source: 'terminal' as const, line }))
  await readTab()
}

/**
 * The mirror's own look at the board's pane, on its beat. A pane that is gone
 * ends the mirror, typing, the transcript and the watching, however it was
 * closed. A pane that is open but not on screen ends typing only. When the
 * engine cannot say, nothing changes.
 */
async function checkBoard($: EngineInterface, state: State) {
  const panes = await $.ui.panes().catch(() => undefined)
  if (!panes) return
  const board = panes.find(pane => pane.id === PANE)
  if (!board) return boardClosed($, state)
  // The full-window view covers the board while the person types in it: that is not the board leaving.
  if ((board.isPlaced === false || board.isShown === false) && state.live.isTyping && !state.live.full) await setTyping($, state.live, false)
}

export async function setTyping($: EngineInterface, live: Live, isTyping: boolean) {
  // A tmux pane is typed into key by key; a Terminal.app tab a line at a time.
  live.isTyping = isTyping && (live.token !== undefined || live.tab?.app === 'terminal-app' || live.remote)
  live.line = []
  live.wake?.()
  await update($, mirrorAtom, before => (before ? { ...before, typing: live.isTyping, line: before.line === undefined ? undefined : '' } : before))
}

/**
 * Whether the session shown still owns its terminal tab, asked right before anything is typed
 * there. The board can be a minute old: an agent that has ended leaves a shell in its tab, and a
 * line typed then would run as a command. Returns what to tell the person, or nothing when it is safe.
 */
async function tabRefusal($: EngineInterface, state: State): Promise<string | undefined> {
  const tab = state.live.tab
  if (!tab) return 'Not sent: no terminal tab is shown.'
  const ps = await run($, ['ps', '-axo', 'pid=,ppid=,tty=,args='])
  const rows = ps && ps.exitCode === 0 ? parsePs(ps.stdout) : []
  const settings = state.settings
  const kind = tab.kind
  const verdict = stillInTab(rows, tab.pid, tab.tty, kind === 'claude' ? runsClaude : (args: string) => agentKindOf(args, settings) === kind)
  if (verdict.ok) return undefined
  // The board is out of date: scan now.
  void tick($, state, true).catch(() => undefined)
  return verdict.say
}

/**
 * One key while typing a line for a Terminal.app tab. Characters and arrows
 * join the line, Backspace takes the last one back, and Enter sends the line:
 * Terminal delivers it into the tab and adds the return itself.
 */
async function lineKeyPressed($: EngineInterface, state: State, key: Key) {
  const live = state.live
  if (live.remote) return promptKeyPressed($, state, key)
  const tab = live.tab
  if (!tab) return
  const name = key.key.toLowerCase()
  if ((name === 'return' || name === 'enter') && !key.ctrl && !key.meta) {
    const bytes = lineBytes(live.line)
    // The line is taken and cleared before the first wait: a key pressed while it is being sent
    // starts the next line, and is not lost with this one.
    live.line = []
    // A long burst of text is taken as a paste by the program in the tab, and the Enter after a
    // paste does not submit it. A long line of plain text is a prompt: where the session's own
    // copy of the plugin is listening, it submits the prompt there.
    const watching = state.hands.watching
    const isLongText = bytes.length > LONG_LINE && !bytes.includes('\x1b') && !bytes.includes('\t')
    const isAnswering = (await read($, handsAtom))?.status !== 'unknown'
    if (isLongText && watching && isAnswering) {
      await tell($, state, watching.sessionId, { op: 'submit', text: bytes.trim() })
      const rest = lineLabel(live.line)
      await update($, mirrorAtom, before => (before ? { ...before, line: rest } : before))
      return
    }
    const script = typeScript(tab.app, tab.tty, bytes)
    if (script) {
      const refusal = await tabRefusal($, state)
      if (refusal) {
        live.line = []
        $.ui.toast(refusal)
        await update($, mirrorAtom, before => (before ? { ...before, line: '' } : before))
        return
      }
      const sent = await run($, ['osascript', '-e', script])
      if (!sent || sent.exitCode !== 0 || !sent.stdout.includes('ok')) $.ui.toast('The line could not be sent to that terminal tab.')
    }
  } else {
    // mirror part: what the tab does with the key comes from the key table; a key it cannot take is refused aloud.
    const does = tabKey(key)
    if (does.kind === 'erase') live.line = live.line.slice(0, -1)
    else if (does.kind === 'clear') live.line = []
    else if (does.kind === 'line') live.line = [...live.line, key]
    else if (does.kind === 'refuse') $.ui.toast(does.say)
  }
  const line = lineLabel(live.line)
  await update($, mirrorAtom, before => (before && before.line !== line ? { ...before, line } : before))
}

/**
 * One key while writing a prompt for a session that is driven from inside it.
 * Only text joins it. Enter hands the prompt to the session's own copy of the
 * plugin, which submits it there.
 */
async function promptKeyPressed($: EngineInterface, state: State, key: Key) {
  const live = state.live
  const name = key.key.toLowerCase()
  const part = lineKey(key)
  if (name === 'return' && !key.ctrl && !key.meta) {
    const text = lineBytes(live.line).trim()
    live.line = []
    const watching = state.hands.watching
    if (text && watching) {
      const sent = await tell($, state, watching.sessionId, { op: 'submit', text })
      if (!sent) $.ui.toast('The prompt was not delivered: that session is not running.')
    }
  } else if (name === 'backspace') live.line = live.line.slice(0, -1)
  else if (part && part.bytes.length === 1 && part.bytes !== '\t') live.line = [...live.line, key]
  const line = lineLabel(live.line)
  await update($, mirrorAtom, before => (before && before.line !== line ? { ...before, line } : before))
}

/**
 * Press a key in a Terminal.app tab with no return after it. The tab is
 * raised for a moment, so this is only ever done on the person's own press.
 */
export async function bareKey($: EngineInterface, state: State, key: BareKey) {
  const live = state.live
  const tab = live.tab
  stir(state)
  const script = tab ? bareKeyScript(tab.app, tab.tty, key) : undefined
  if (!script) return $.ui.toast('That cannot be sent as a single key.')
  const refusal = await tabRefusal($, state)
  if (refusal) return $.ui.toast(refusal)
  const pressed = await run($, ['osascript', '-e', script])
  const said = pressed?.stdout.trim()
  if (said === 'not-front') return $.ui.toast('Not sent: Terminal is not the app in front, so the key would go to another program.')
  if (said === 'gone') return $.ui.toast('Not sent: that terminal tab is no longer there.')
  if (!pressed || pressed.exitCode !== 0 || said !== 'ok') {
    return $.ui.toast('The key could not be sent. macOS may need to allow this terminal to control the computer (Accessibility).')
  }
  if (key.kind === 'keys') {
    live.line = []
    await update($, mirrorAtom, before => (before ? { ...before, line: '' } : before))
  }
}

/** Type one key into the mirrored pane, over the held child's pipe. */
export async function sendKey($: EngineInterface, live: Live, key: Key) {
  if (!live.token || !live.pane) return
  const token = live.token
  const command = keyCommand(live.pane, key)
  if (command) {
    const prior = live.pending
    live.pending = expectReplies(prior, KEY_REPLIES)
    const added = live.pending.slice(prior.length)
    const isSent = await $.process.send({ token, text: command }).then(
      () => true,
      () => false,
    )
    if (!isSent && live.token === token) live.pending = forgetReplies(live.pending, added)
  }
  // The key's echo is asked for at once, not after the wait between frames.
  void askFrame($, live).catch(() => undefined)
}

// ---- mirror part: full window, and every key delivered ------------------------

/** Type text into the mirrored pane in one send: literally, or as a paste when it holds a newline. */
async function sendText($: EngineInterface, live: Live, text: string) {
  if (!live.token || !live.pane) return
  const token = live.token
  live.pastes = (live.pastes ?? 0) + 1
  // A tmux buffer is shared by every client of the server: each paste gets a name of its own.
  const buffer = `cm-paste-${live.generation}-${live.pastes}-${Math.floor(Math.random() * 1e6)}`
  const built = textCommands(live.pane, text, buffer)
  if (!built) {
    if ([...text].length > PASTE_LIMIT) $.ui.toast(`Not sent: the paste is longer than ${PASTE_LIMIT.toLocaleString('en-CA')} characters. Paste it in smaller parts.`)
    return
  }
  const prior = live.pending
  live.pending = expectReplies(prior, built.replies)
  const added = live.pending.slice(prior.length)
  const isSent = await $.process.send({ token, text: built.text }).then(
    () => true,
    () => false,
  )
  if (!isSent && live.token === token) live.pending = forgetReplies(live.pending, added)
  void askFrame($, live).catch(() => undefined)
}

/** Text as the keys of a line for a terminal tab: a newline is Enter, and a CR LF pair is one. */
function textKeys(text: string): Key[] {
  return [...text.replace(/\r\n/g, '\r')].map(char => (char === '\r' || char === '\n' ? { key: 'return' } : { key: char }))
}

/** Deliver steps to the shown session, in order. Ctrl+] among them leaves typing, and what follows it is dropped. */
async function deliverSteps($: EngineInterface, state: State, steps: readonly KeyStep[]) {
  const live = state.live
  for (const step of steps) {
    if (!live.isTyping) return
    if (step.kind === 'leave') return leaveTyping($, state)
    if (live.tab || live.remote) {
      for (const key of step.kind === 'text' ? textKeys(step.text) : [step.key]) await lineKeyPressed($, state, key)
    } else if (step.kind === 'text') await sendText($, live, step.text)
    else await sendKey($, live, step.key)
  }
}

/** How long one delivery may hold up the keys behind it: a script waiting on a macOS dialog must not hold Ctrl+]. */
const DELIVERY_MS = 3000

/**
 * Queue steps behind the ones still being sent, so no key overtakes another.
 * Not awaited by a hook: a key hook has 50 ms, and a send takes longer. A
 * delivery that has not ended after `DELIVERY_MS` stops holding the queue: it
 * runs on, and the keys behind it, Ctrl+] above all, go on.
 */
function queueSteps($: EngineInterface, state: State, steps: readonly KeyStep[]) {
  const live = state.live
  if (!steps.length) return
  live.chain = (live.chain ?? Promise.resolve())
    .then(() => {
      let timer: { cancel: () => void } | undefined
      const late = new Promise<void>(resolve => {
        timer = $.clock.after(DELIVERY_MS, () => resolve())
      })
      const done = deliverSteps($, state, steps).catch(() => undefined)
      return Promise.race([done, late]).finally(() => timer?.cancel())
    })
    .catch(() => undefined)
}

/** Whether a key on the board, not typing, opens the full window: `f` on the Live tab of a session that can be typed into. */
function opensFull(state: State, key: Key): boolean {
  const nav = state.nav
  return key.key === 'f' && !key.ctrl && !key.meta && !nav.isFiltering && !nav.composing && !nav.briefing && nav.tab === 'live' && canFull(state.live)
}

/** Leave typing: the full window closes and the board gets the keys; on the board, typing just stops. */
async function leaveTyping($: EngineInterface, state: State) {
  if (state.live.full) return leaveFull($, state)
  await setTyping($, state.live, false)
}

/** Whether the shown session can be typed into in the full window: a tmux pane, or a Terminal.app tab. */
function canFull(live: Live): boolean {
  return (live.token !== undefined && live.pane !== undefined) || live.tab?.app === 'terminal-app'
}

/** The shown session's name, for the full window's title and caption. */
async function shownName($: EngineInterface, state: State): Promise<string> {
  const key = state.nav.selected
  const member = key ? (await read($, snapshotAtom))?.sessions.find(item => item.key === key) : undefined
  return member?.name ?? 'this session'
}

/**
 * Open the full-window live view and type into it. Called on the person's own
 * press or key, which is what lets the window be taken: an open the person did
 * not ask for gets no full seat.
 */
export async function enterFull($: EngineInterface, state: State) {
  const live = state.live
  if (!canFull(live)) {
    $.ui.toast('Full window is for a session you can type into: one in tmux, or in a Terminal tab.')
    return
  }
  live.full ??= { seated: false, columns: 0, rows: 0, drawsText: false }
  const name = await shownName($, state)
  const opened = await $.ui.open({ id: LIVE_PANE, title: `Typing into ${name}`, placement: 'full', focus: true }).catch(() => undefined)
  if (!opened || opened.isPlaced === false) {
    live.full = undefined
    $.ui.toast('The full window could not be opened here. Keep typing on the board.')
    return
  }
  await setTyping($, live, true)
}

/** Close the full-window view: typing stops, and the board is where it was, with the keys. */
export async function leaveFull($: EngineInterface, state: State) {
  const live = state.live
  if (!live.full) return
  live.full = undefined
  await setTyping($, live, false)
  await $.ui.close({ id: LIVE_PANE }).catch(() => undefined)
  // The board's own view is painted again at its own size.
  live.cells = undefined
  live.painted = undefined
  await $.ui.open({ id: PANE, title: 'Agents', focus: true }).catch(() => undefined)
  void askFrame($, live).catch(() => undefined)
}

/** A key the window keeps for itself, sent from its button in the full view. The keys go back to the view after. */
async function sendHeldKey($: EngineInterface, state: State, what: 'escape' | 'interrupt' | 'tab' | 'backtab') {
  const live = state.live
  stir(state)
  if (live.tab) {
    if (what === 'escape' || what === 'interrupt') await bareKey($, state, { kind: what })
    else await lineKeyPressed($, state, { key: 'tab', shift: what === 'backtab' })
  } else {
    const key: Key = what === 'escape' ? { key: 'escape' } : what === 'interrupt' ? { key: 'c', ctrl: true } : { key: 'tab', shift: what === 'backtab' }
    queueSteps($, state, [{ kind: 'key', key }])
  }
  await $.ui.focus({ requestId: LIVE_PANE, key: LIVE_KEYS }).catch(() => undefined)
}
// ---- mirror part: end ------------------------------------------------------------

/**
 * Follow the shown session's transcript file while its Transcript tab is open:
 * when its size changes, only the bytes added since the last read are read.
 * The look at the file slows down while it does not grow. What is read stays
 * in this session.
 *
 * The board calls this for every key and press it acts on, so it is also where
 * the timed reads are put back to their fast rate.
 */
export function followTranscript($: EngineInterface, state: State) {
  const key = state.nav.tab === 'transcript' ? state.nav.selected : null
  stir(state)
  if (key === state.transcript.key) return
  state.transcript.beat?.cancel()
  state.transcript = { key, size: -1 }
  if (!key) {
    void update($, transcriptAtom, () => null)
    return
  }
  /** Read what the file gained. True when it had grown. */
  const readEnd = async () => {
    const mine = state.transcript
    if (mine.key !== key) return false
    const member = (await read($, snapshotAtom))?.sessions.find(item => item.key === key)
    const home = await $.env.get('HOME').catch(() => undefined)
    const path = member && home ? transcriptPath(home, member.cwd, key) : undefined
    if (!path) return false
    const stat = await $.fs.stat(path).catch(() => undefined)
    if (!stat || stat.size === mine.size || state.transcript !== mine) return false
    const range = tailRange(mine.at, stat.size)
    const text = range.length > 0 ? await $.fs.read(path, { offset: range.offset, length: range.length }).catch(() => undefined) : ''
    if (typeof text !== 'string' || state.transcript !== mine) return false
    const taken = takeTail(mine.rows ?? [], text, range, stat.size)
    mine.size = stat.size
    mine.at = taken.at
    mine.rows = taken.rows
    await update($, transcriptAtom, () => ({ key, rows: taken.rows }))
    return true
  }
  const reads = repeatRead($, TRANSCRIPT_READ_MS, TRANSCRIPT_SLOW_MS, readEnd)
  state.transcript.beat = reads
  state.transcript.wake = reads.wake
  void readEnd().catch(() => undefined)
}

export function registerMirror(on: On, state: State) {
  const live = state.live

  // Keys from a surface module: the desktop's live view, and the full-window view on any surface.
  // A batch carries every key not yet acknowledged; the ones taken before are skipped by number.
  on('ui.message', async ($, e) => {
    const data = e.data as unknown
    let keys: Key[] = []
    if (isKeyBatch(data)) {
      const taken = (live.taken ??= new Map())
      const got = takeBatch(taken.get(data.id) ?? 0, data)
      // Set anew, so the id used longest ago is the first one forgotten.
      taken.delete(data.id)
      taken.set(data.id, got.n)
      live.lastBatch = data.id
      // Ids of modules long gone are forgotten.
      if (taken.size > 16) taken.delete(taken.keys().next().value as string)
      keys = got.keys
    } else {
      const key = data as { key?: unknown; ctrl?: unknown; shift?: unknown; meta?: unknown } | null
      if (key && typeof key.key === 'string') keys = [{ key: key.key, ctrl: key.ctrl === true, shift: key.shift === true, meta: key.meta === true }]
    }
    if (!keys.length) return {}
    stir(state)
    // Escape never reaches a surface module, so Ctrl+] is the key that stops typing there.
    // It is not sent to the session.
    if (live.isTyping) queueSteps($, state, keySteps(keys))
    else {
      for (const key of keys) {
        // f on the desktop's live view opens the full window, as it does on the terminal board.
        if (opensFull(state, key)) {
          void enterFull($, state).catch(() => undefined)
          break
        }
        keyPressed($, state, key)
      }
    }
    return {}
  })

  // Keys. While typing, every key goes to the mirrored session, wherever it
  // lands: a character the pane has no button for is offered at the prompt, so
  // the hook hears the prompt's keys too. Ctrl+] leaves typing and sends
  // nothing. Escape twice in a row leaves it too, but the first Escape still
  // reaches the session. The same holds while a filter
  // is being typed. Otherwise only the board's own keys are taken.
  on('ui.key', async ($, e, next) => {
    if (live.isTyping) {
      stir(state)
      // Ctrl+] leaves typing at once, and nothing is sent to the session.
      if (isLeaveKey(e)) {
        await leaveTyping($, state)
        return {}
      }
      if (e.key === 'escape') {
        const now = await $.clock.now()
        if (now - live.lastEscape < LEAVE_TYPING_MS) {
          await setTyping($, live, false)
          return {}
        }
        live.lastEscape = now
        // In a line, Escape clears what is written; it is not sent.
        if (live.tab || live.remote) {
          live.line = []
          await update($, mirrorAtom, before => (before ? { ...before, line: '' } : before))
          return {}
        }
      }
      // Not awaited: a key hook has 50 ms, and sending a line takes longer. The engine drops
      // work the hook is still waiting on when that time is up; detached work runs on. Queued,
      // so that each key waits for the one before it.
      queueSteps($, state, [{ kind: 'key', key: { key: e.key, ctrl: e.ctrl, shift: e.shift, meta: e.meta } }])
      return {}
    }
    const isOnBoard = e.component === 'Pane' && e.requestId === PANE
    // f on a live view opens the full window. Started here, on the person's key: that is what
    // lets the window be taken.
    if (isOnBoard && opensFull(state, e)) {
      void enterFull($, state).catch(() => undefined)
      return {}
    }
    if (!isOnBoard && !state.nav.isFiltering) return next(e)
    // Decided at once and not waited for: what the key does may run a scan or start a child.
    return keyPressed($, state, e) ? {} : next(e)
  })

  // ---- mirror part: full window, and every key delivered ----------------------

  // A burst of keys or a paste never raises `ui.key`: the engine puts it in the prompt box. While
  // typing, it goes to the session instead, as one literal send, and the prompt box is left as it was.
  on('prompt.edit', ($, e, next) => {
    if (!live.isTyping) return next(e)
    const steps: KeyStep[] = e.key ? keySteps([e.key]) : e.inputText ? [{ kind: 'text', text: e.inputText }] : []
    if (steps.length) {
      stir(state)
      queueSteps($, state, steps)
    }
    return { text: e.text, cursor: e.cursor }
  })

  // The board's Full window button. Taken here, on the person's press: that is what lets the window be taken.
  on('ui.press', { requestId: PANE, element: 'mirror:full' }, async ($, e) => {
    await enterFull($, state)
    return { element: e.element }
  })

  // The full-window view closed by the person (its close mark): typing stops, and the board gets the keys.
  on('ui.close', { id: LIVE_PANE }, async ($, e, next) => {
    if (live.full) {
      live.full = undefined
      await setTyping($, live, false)
      live.cells = undefined
      live.painted = undefined
      void $.ui.open({ id: PANE, title: 'Agents', focus: true }).catch(() => undefined)
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: LIVE_PANE }, async ($, e) => {
    const target = targetOf(e.surface)
    const mirrored = await read($, mirrorAtom)
    const full = live.full
    // Where the surface seated the pane, read on every drawing: Esc, Ctrl+C or a dialog give the window back.
    const isFull = e.props.placement === 'full'
    const columns = Math.max(1, e.props.bodyColumns)
    const rows = full && mirrored ? Math.max(0, e.props.scroll.bodyRows - LIVE_HEAD_ROWS) : 0
    if (full) {
      full.seated = isFull
      if (full.columns !== columns || full.rows !== rows) {
        Object.assign(full, { columns, rows, cells: undefined, painted: undefined })
        void askFrame($, live).catch(() => undefined)
      }
      full.drawsText = target !== 'terminal'
      // A surface with no cell grid draws each frame anew, from the frame counter.
      if (full.drawsText) await read($, frameAtom)
    }
    const screen = live.screen ?? ''
    const taken = live.lastBatch !== undefined ? live.taken?.get(live.lastBatch) : undefined
    const model: LiveModel = {
      name: await shownName($, state),
      source: live.tab ? 'line' : 'tmux',
      isFull,
      line: mirrored?.line,
      columns,
      rows,
      cells: target === 'terminal' && rows > 0 ? (full?.cells ?? encodeCells(screenGrid(screen, columns, rows).words)) : '',
      spans: target === 'terminal' || rows === 0 ? [] : screenRows(screen, columns, rows),
      ...(live.lastBatch !== undefined && taken !== undefined ? { ack: { id: live.lastBatch, n: taken } } : {}),
    }
    const handlers = {
      leave: () => leaveFull($, state),
      full: () => enterFull($, state),
      send: (what: 'escape' | 'interrupt' | 'tab' | 'backtab') => sendHeldKey($, state, what),
    }
    return target === 'terminal'
      ? FEATURES.live.render.terminal($.ui.resolve({ ...e, surface: 'terminal' }), model, handlers)
      : FEATURES.live.render.desktop($.ui.resolve({ ...e, surface: 'desktop' }), model, handlers)
  })
  // ---- mirror part: end --------------------------------------------------------
}
