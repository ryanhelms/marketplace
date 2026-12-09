import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import {
  DECLINE_MS,
  HOLD_MS,
  KEEPALIVE_MS,
  MARK,
  NO_ANSWER,
  WATCH_MS,
  decode,
  describeAsk,
  describeQuestion,
  encode,
  noAnswerText,
  nonceOf,
  questionResult,
  readsSigned,
  secretFromHex,
  secretOf,
  sessionIdOf,
  type Decoded,
  type Held,
  type Instruction,
} from '../lib/hands'
import { fingerprint } from '../lib/sign'
// A cycle: board.tsx imports this file too. `boardClosed` is used only inside a function.
import { boardClosed } from './board'
import { PANE, readText, type On, type State } from './state'

/** How often a held request looks for its answer. */
const HOLD_CHECK_MS = 250
/** How often a watched session looks for a watch that lapsed, to take its line down. */
const LAPSE_CHECK_MS = 2000
/** The secret file is read again at most this often. */
const SECRET_RECHECK_MS = 5000
/**
 * The file the secret is kept in. Not `secret`, which versions before signing made with a weak
 * source and sent in clear inside every message: this version never reads that file, and those
 * versions never read this one, so they cannot send this secret anywhere.
 */
const SECRET_FILE = 'secret-v2'

// The atoms this file reads or writes. An atom is declared in each file that uses it: the engine
// lists a module's state from declarations it can read in the file itself, and refuses an atom
// imported from another file. state.ts lists them all, and holds the tags and the first values
// that are more than a literal, so the copies cannot differ in those.
const handsAtom = atom({ plugin: 'harness-coordinator', key: 'hands' } as const, null)
const askedAtom = atom({ plugin: 'harness-coordinator', key: 'asked' } as const, null)
const watchedByAtom = atom({ plugin: 'harness-coordinator', key: 'watchedBy' } as const, null)

// ---- The secret ---------------------------------------------------------------

/**
 * A new secret from the strongest source of randomness there is here.
 *
 * First the runtime's own `crypto.getRandomValues`, which the engine declares for a hooks module;
 * it is looked for at run time, because a module that names a global that is absent does not
 * load. Failing that, 32 bytes of `/dev/urandom` read by `od`: as strong, but it starts a
 * program, and the bytes pass through that program's output on their way here. There is no
 * third way: with neither, no secret is made, and this session is not driven and drives nothing.
 */
async function makeSecret($: EngineInterface): Promise<string | undefined> {
  try {
    const source = (globalThis as { crypto?: { getRandomValues?: (bytes: Uint8Array) => Uint8Array } }).crypto
    if (source && typeof source.getRandomValues === 'function') {
      const made = secretOf(source.getRandomValues(new Uint8Array(32)))
      if (made) return made
    }
  } catch {
    // Fall through to the system's device.
  }
  const printed = await $.process.run(['od', '-An', '-N32', '-tx1', '/dev/urandom'], { timeoutMs: 5000 }).catch(() => undefined)
  return printed && printed.exitCode === 0 ? secretFromHex(printed.stdout) : undefined
}

/** What the secret file holds now, or undefined when it is absent or empty. */
async function readSecret($: EngineInterface, state: State): Promise<string | undefined> {
  if (!state.dir) return undefined
  return (await readText($, `${state.dir}/${SECRET_FILE}`))?.trim() || undefined
}

/**
 * Put a new secret in the file, in place of the one that stands at `version` (0: no file yet).
 * A conditional write: of two sessions that do this at once, one wins and the other's write is
 * refused. Both then read the file, so both hold the winner's secret.
 */
async function writeSecret($: EngineInterface, state: State, version: number): Promise<string | undefined> {
  if (!state.dir) return undefined
  const made = await makeSecret($)
  if (made) await $.fs.write(`${state.dir}/${SECRET_FILE}`, made, { ifVersion: version }).catch(() => undefined)
  return readSecret($, state)
}

/**
 * The secret instructions are signed with. Made once, in the state folder only this person can
 * read; every session of this version reads the same file. Also what this session says about
 * itself in its presence file, and a clean start for what it remembers of other sessions.
 */
export async function loadSecret($: EngineInterface, state: State) {
  const now = Math.floor(await $.clock.now())
  // An instruction made before this copy of the plugin loaded is never taken: what an earlier
  // copy already obeyed cannot be played back into this one, which remembers none of it.
  state.hands.seen = { floor: now, entries: [] }
  state.hands.declined = new Map()
  state.hands.strangers = []
  state.hands.lapse?.cancel()
  state.hands.lapse = undefined
  await update($, watchedByAtom, () => null).catch(() => undefined)
  state.hands.mode = await readMode($)
  state.hands.version = (await readVersion($)) ?? 'unknown'
  if (!state.dir) return
  state.hands.secret = (await readSecret($, state)) ?? (await writeSecret($, state, 0))
  state.hands.secretReadAt = now
}

/**
 * Replace the secret with a new one, for every session. Returns the new secret's fingerprint,
 * or undefined when none could be written.
 *
 * Sessions of this version pick the new secret up by themselves: each reads the file again
 * before it sends, at most every few seconds, and when a message arrives signed with a secret
 * that is not its own. A board and the session it watches agree again within one repeat of the
 * watch. An instruction signed with the old secret is refused from then on.
 */
export async function rotateSecret($: EngineInterface, state: State): Promise<string | undefined> {
  if (!state.dir) return undefined
  const path = `${state.dir}/${SECRET_FILE}`
  const before = state.hands.secret
  const version = (await $.fs.stat(path).catch(() => undefined))?.version ?? 0
  const now = await $.clock.now()
  const found = await writeSecret($, state, version)
  if (!found || found === before) return undefined
  state.hands.secret = found
  state.hands.secretReadAt = now
  return fingerprint(found)
}

/**
 * Read the secret file again, unless it was read in the last few seconds. True when the secret
 * changed. A file that is gone or empty changes nothing: the secret held stays.
 */
async function refreshSecret($: EngineInterface, state: State, now: number): Promise<boolean> {
  if (now - (state.hands.secretReadAt ?? -Infinity) < SECRET_RECHECK_MS) return false
  state.hands.secretReadAt = now
  const found = await readSecret($, state)
  if (!found || found === state.hands.secret) return false
  state.hands.secret = found
  return true
}

/** This session's permission mode, as the engine publishes it; undefined where it does not. */
async function readMode($: EngineInterface): Promise<string | undefined> {
  const held = await $.state.get({ plugin: 'engine', key: 'mode' } as const).catch(() => undefined)
  return typeof held?.value === 'string' && held.value ? held.value : undefined
}

/** The version of this copy of the plugin, from its manifest. */
async function readVersion($: EngineInterface): Promise<string | undefined> {
  try {
    const manifest = await readText($, `${$.plugin.root}/.claude-plugin/plugin.json`)
    return String((JSON.parse(manifest ?? '{}') as { version?: unknown }).version ?? '') || undefined
  } catch {
    return undefined
  }
}

// ---- Driving a session from inside it ---------------------------------------

/**
 * Send an instruction to another session's copy of the plugin, signed. False when it could not
 * be signed or was not delivered. Delivered means queued there: the engine does not say whether
 * that session took it or holds it for its person.
 */
export async function tell($: EngineInterface, state: State, sessionId: string, instruction: Instruction) {
  const from = sessionIdOf(state.selfKey)
  if (!from) return false
  const now = Math.floor(await $.clock.now())
  await refreshSecret($, state, now).catch(() => false)
  const secret = state.hands.secret
  if (!secret) return false
  let message: string
  try {
    const count = (state.hands.sent ?? 0) + 1
    state.hands.sent = count
    message = encode(secret, instruction, { to: sessionId, from, at: now, nonce: nonceOf(from, now, count) })
  } catch {
    // Signing refuses what no receiver could accept: nothing is sent.
    return false
  }
  const sent = await $.session.send({ to: { sessionId }, text: message }).catch(() => undefined)
  return sent?.isDelivered === true
}

/** Whether a board is watching this session now. Watches that were not repeated have lapsed. */
function isWatched(state: State, now: number): boolean {
  for (const [from, until] of state.hands.watchers) if (until < now) state.hands.watchers.delete(from)
  return state.hands.watchers.size > 0
}

/** Whether that board is watching this session now: only a watching board is obeyed. */
function isWatchedBy(state: State, from: string, now: number): boolean {
  return isWatched(state, now) && state.hands.watchers.has(from)
}

/** Tell each watching board what this session is doing and what it holds. */
async function report($: EngineInterface, state: State, status?: string, waitingFor?: string) {
  for (const watcher of [...state.hands.watchers.keys()]) {
    await tell($, state, watcher, { op: 'state', status: status ?? (state.hands.held ? 'waiting' : 'watched'), waitingFor, held: state.hands.held ?? null })
  }
}

/**
 * Keep the line above this session's prompt true: which board watches it, if any. While one
 * does, a timer looks for a watch that lapsed, so the line comes down without a new message.
 */
async function showWatchers($: EngineInterface, state: State) {
  const isAny = isWatched(state, await $.clock.now())
  const sessionId = isAny ? [...state.hands.watchers.keys()][0] : undefined
  const name = sessionId ? state.known?.snapshot.sessions.find(member => member.key === `claude:${sessionId}`)?.name : undefined
  const shown = sessionId ? (name ? { sessionId, name } : { sessionId }) : null
  if (isAny && !state.hands.lapse) {
    state.hands.lapse = $.clock.every(LAPSE_CHECK_MS, () => void showWatchers($, state).catch(() => undefined))
  } else if (!isAny) {
    state.hands.lapse?.cancel()
    state.hands.lapse = undefined
  }
  await update($, watchedByAtom, before => (JSON.stringify(before) === JSON.stringify(shown) ? before : shown))
}

/**
 * The person here pressed `Stop being watched`: every watching board is let go and told, and a
 * watch from one of them is ignored for ten minutes.
 */
export async function declineWatching($: EngineInterface, state: State) {
  const now = await $.clock.now()
  const boards = [...state.hands.watchers.keys()]
  const declined = state.hands.declined ?? new Map<string, number>()
  state.hands.declined = declined
  // Let go before the first wait: a request made meanwhile is not held.
  state.hands.watchers.clear()
  for (const board of boards) declined.set(board, now + DECLINE_MS)
  await showWatchers($, state)
  for (const board of boards) await tell($, state, board, { op: 'state', status: 'declined', held: null })
}

/** Say once, to the person here, that a message could not be read as one of this plugin's. */
function noteStranger($: EngineInterface, state: State, refused: Extract<Decoded, { ok: false }>) {
  const said = state.hands.strangers ?? []
  state.hands.strangers = said
  const name = refused.reason === 'old-format' ? 'old-format' : refused.reason === 'bad-signature' && refused.otherKey ? refused.otherKey : undefined
  if (!name || said.includes(name) || said.length >= 8) return
  said.push(name)
  $.ui.toast(
    name === 'old-format'
      ? 'A session running an older version of harness-coordinator tried to reach this one. It was ignored. Reload that session\'s plugins.'
      : `A message for harness-coordinator was signed with another secret (${name}) and was ignored. If two of your sessions cannot work together, reload their plugins.`,
  )
}

/** Whether a held request's wait is over: answered, out of time, or nobody watches any more. */
function isHoldOver(state: State, started: number, now: number): boolean {
  return state.hands.reply !== undefined || now - started >= HOLD_MS || !isWatched(state, now)
}

/**
 * Wait for the answer to the held request, for up to `HOLD_MS`.
 *
 * The engine gives a hook a time budget and counts a sleep against it: a wait made of sleeps was
 * cut at 40 seconds, and the engine's own dialog then opened under the held request. A read from
 * a child process is not counted. So the wait is one read from a `cat` that prints nothing until
 * a timer here writes it a line, which it does when the wait is over. If no child can be
 * started, the wait falls back to sleeps, which holds for as long as the engine allows.
 */
async function waitHeld($: EngineInterface, state: State, started: number): Promise<string | undefined> {
  const opened = await $.process.open({ argv: ['cat'] }).catch(() => undefined)
  if (!opened) {
    for (;;) {
      await $.clock.sleep(HOLD_CHECK_MS)
      if (isHoldOver(state, started, await $.clock.now())) return state.hands.reply
    }
  }
  const token = opened.token
  let isLetGo = false
  const check = $.clock.every(HOLD_CHECK_MS, () => {
    void $.clock.now().then(now => {
      if (isLetGo || !isHoldOver(state, started, now)) return
      isLetGo = true
      return $.process.send({ token, text: '\n' })
    }).catch(() => undefined)
  })
  try {
    for (;;) {
      const piece = await $.process.read({ token }).catch(() => undefined)
      // The child ended by itself, or printed: either way the wait is over.
      if (!piece || 'exit' in piece || isLetGo) break
    }
  } finally {
    check.cancel()
    await $.process.close({ token }).catch(() => undefined)
  }
  return state.hands.reply
}

/**
 * Hold a request for an answer, from the person here or from a watching
 * board. It resolves to the answer, or to `fallback` when nobody answers in
 * time, the dialog is dismissed, or the watching ends: the engine's own dialog
 * then asks, as if this plugin were not there.
 */
async function hold($: EngineInterface, state: State, held: Held): Promise<string> {
  if (state.hands.held || !isWatched(state, await $.clock.now())) return 'fallback'
  let reply = 'fallback'
  // Everything after the request is taken is inside the `try`: whatever fails, `finally` lets
  // go of it, so one failure cannot leave every later request unheld.
  try {
    state.hands.held = held
    state.hands.reply = undefined
    await update($, askedAtom, () => held)
    const started = await $.clock.now()
    await report($, state, 'waiting', held.kind === 'permission' ? 'permission prompt' : 'input needed')
    // The request shows in the band above the prompt, which is always drawn; a pane of this
    // plugin's own would wait unplaced in a narrow terminal.
    const answered = await waitHeld($, state, started)
    if (answered !== undefined && held.options.includes(answered)) reply = answered
  } catch {
    reply = 'fallback'
  } finally {
    state.hands.held = undefined
    state.hands.reply = undefined
    await update($, askedAtom, () => null).catch(() => undefined)
    await report($, state, 'working').catch(() => undefined)
  }
  return reply
}

/** Carry out an instruction from a board, or take in a watched session's report. `from`: the sender its signature covers. */
async function obey($: EngineInterface, state: State, instruction: Instruction, from: string) {
  const now = await $.clock.now()
  if (instruction.op === 'watch') {
    const declined = state.hands.declined
    const until = declined?.get(from)
    if (until !== undefined && until > now) {
      // The person here said no to this board: it is told again, in case it missed it.
      await tell($, state, from, { op: 'state', status: 'declined', held: null })
      return
    }
    declined?.delete(from)
    state.hands.watchers.set(from, now + WATCH_MS)
    await showWatchers($, state)
    await report($, state)
  } else if (instruction.op === 'unwatch') {
    // A held request notices by itself that nobody watches any more.
    state.hands.watchers.delete(from)
    await showWatchers($, state)
  } else if (instruction.op === 'submit') {
    // Only a board that is watching may type here.
    if (isWatchedBy(state, from, now)) void $.prompt.submit({ text: instruction.text, asUser: true })
  } else if (instruction.op === 'abort') {
    if (isWatchedBy(state, from, now) && state.hands.turnId) await $.turn.abort({ turnId: state.hands.turnId }).catch(() => undefined)
  } else if (instruction.op === 'answer') {
    const held = state.hands.held
    if (isWatchedBy(state, from, now) && held && held.id === instruction.id && held.options.includes(instruction.value)) {
      state.hands.reply = instruction.value
    }
  } else if (instruction.op === 'state') {
    // On the board's side: what the watched session says about itself.
    const watching = state.hands.watching
    if (watching?.sessionId !== from) return
    const key = `claude:${from}`
    if (instruction.status === 'declined') {
      // The person there pressed `Stop being watched`: stop asking, and say so on the board.
      watching.timer.cancel()
      state.hands.watching = undefined
      await update($, handsAtom, () => ({ key, status: 'declined', held: null, note: NO_ANSWER.declined }))
      return
    }
    await update($, handsAtom, () => ({ key, status: instruction.status, waitingFor: instruction.waitingFor, held: instruction.held }))
  }
}

/** Stop watching the session this board watched, and take down what the board said about it. */
export async function stopWatching($: EngineInterface, state: State) {
  const watching = state.hands.watching
  if (!watching && !state.hands.isShown) return
  state.hands.isShown = false
  if (watching) {
    watching.timer.cancel()
    state.hands.watching = undefined
    await tell($, state, watching.sessionId, { op: 'unwatch' })
  }
  await update($, handsAtom, () => null)
}

/**
 * Watch a Claude session from inside it: tell its copy of the plugin, and
 * repeat it while the board shows the session. Only a session whose presence
 * says it can be driven is watched, and only one whose copy of the plugin
 * reads signed instructions: an older copy would hand each one to its model.
 */
export async function startWatching($: EngineInterface, state: State, key: string) {
  await stopWatching($, state)
  // Never this session itself, and never a session the board moved off while the line above waited.
  if (key === state.selfKey || state.nav.selected !== key) return false
  const sessionId = sessionIdOf(key)
  const from = sessionIdOf(state.selfKey)
  if (!sessionId || !from || !state.bus.presence.some(item => item.key === key && item.hands)) return false
  state.hands.mode = (await readMode($)) ?? state.hands.mode
  if (state.nav.selected !== key || state.hands.watching) return false
  state.hands.isShown = true
  if (!readsSigned(state.bus.presence.find(item => item.key === key))) {
    await update($, handsAtom, () => ({ key, status: 'older', held: null, note: NO_ANSWER.older }))
    return false
  }
  // Why it has not answered yet, from what the two sessions say about themselves now.
  const silence = () => noAnswerText({ mode: state.hands.mode, version: state.hands.version }, state.bus.presence.find(item => item.key === key))
  // Watching lasts only while the board is on screen. However the board was closed, the next
  // beat finds it gone and stops, with typing; the watched session then lets go of what it holds.
  const beat = () =>
    void (async () => {
      const panes = await $.ui.panes().catch(() => [])
      if (!panes.some(pane => pane.id === PANE)) return boardClosed($, state)
      await tell($, state, sessionId, { op: 'watch' })
      const note = silence()
      await update($, handsAtom, before => (before && before.key === key && before.status === 'unknown' && before.note !== note ? { ...before, note } : before))
    })().catch(() => undefined)
  state.hands.watching = { sessionId, timer: $.clock.every(KEEPALIVE_MS, beat) }
  await update($, handsAtom, () => ({ key, status: 'unknown', held: null, note: silence() }))
  return tell($, state, sessionId, { op: 'watch' })
}

/**
 * Check a message that carries this plugin's mark, and keep what the check learned. No wait
 * happens between the check and the write: a second copy of the same message, arriving while
 * the first is being obeyed, finds its nonce already taken.
 */
function taken(state: State, message: string, now: number): Decoded {
  const got = decode(message, state.hands.secret, { to: sessionIdOf(state.selfKey) ?? '', now, seen: state.hands.seen ?? { floor: now, entries: [] } })
  if (got.seen) state.hands.seen = got.seen
  return got
}

export function registerHands(on: On, state: State) {
  // An instruction from a board, or a watched session's report: taken here, so the model never
  // reads it. Only a message without this plugin's mark goes on as an ordinary message. One with
  // the mark that is not obeyed (the old unsigned form, which carries a secret; a damaged one;
  // one signed with another secret, for another session, too old, or already taken) stops here.
  on('session.receive', async ($, e, next) => {
    if (typeof e.text !== 'string' || !e.text.includes(`${MARK}{`)) return next(e)
    const now = await $.clock.now()
    let got = taken(state, e.text, now)
    // Signed with a secret that is not ours: the secret may have been replaced. Look once, and judge again.
    if (!got.ok && got.reason === 'bad-signature' && got.otherKey && (await refreshSecret($, state, now).catch(() => false))) {
      got = taken(state, e.text, now)
    }
    if (got.ok) await obey($, state, got.instruction, got.from).catch(() => undefined)
    else if (got.reason === 'not-ours') return next(e)
    else noteStranger($, state, got)
    return { consumed: 'an instruction for the harness-coordinator plugin' }
  })

  // The permission mode changed: the presence file says the new one at the next scan.
  on('state.set', { plugin: 'engine', key: 'mode' }, ($, e, next) => {
    if (typeof e.value === 'string' && e.value) state.hands.mode = e.value
    return next(e)
  })

  // While a board watches this session, a request that would open the engine's permission dialog is
  // held in this plugin's own dialog first, so it can be answered here or on the board. An allow
  // covers this one call. With no answer, the engine's verdict stands and its dialog asks as usual.
  // No `.catch`: if this hook fails it is skipped, which leaves the engine's verdict.
  on('tool.check', async ($, e, next) => {
    const verdict = await next(e)
    // A question is held as a question, below, not as a permission request.
    if (verdict.decision !== 'ask' || e.tool === 'AskUserQuestion' || !isWatched(state, await $.clock.now())) return verdict
    const reply = await hold($, state, describeAsk(e.tool_use_id ?? 'ask', e.tool, e.input))
    if (reply === 'allow') return { ...verdict, decision: 'allow' as const }
    if (reply === 'deny') return { ...verdict, decision: 'deny' as const, reason: 'Denied by the person, from the agent board.' }
    return verdict
  })

  // The same for a question with one choice to make.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const held = isWatched(state, await $.clock.now()) ? describeQuestion(e.tool_use_id ?? 'question', e) : undefined
    if (!held) return next(e)
    const reply = await hold($, state, held)
    return reply === 'fallback' ? next(e) : ({ result: questionResult(e, reply) } as never)
  })

  on('turn.start', async ($, e, next) => {
    state.hands.turnId = e.turnId
    // A mode changed between turns is read here too, where the engine tells no change.
    state.hands.mode = (await readMode($)) ?? state.hands.mode
    return next(e)
  })
}
