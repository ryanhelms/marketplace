import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { encodeCells, screenGrid, screenRows } from '../lib/ansi'
import { formatSessions } from '../lib/discover'
import { prune, summary } from '../lib/errors'
import { FEATURES, HEADER_PANE, targetOf } from '../lib/features'
import type { Lease, Snapshot } from '../lib/model'
import { anchorOf, cursorOf, goTo, leadOf, levelRows, nextNeeding, press, scrollBy, startNav, wheel, withCursor, withoutStart, type Effect, type Nav, type Page } from '../lib/nav'
import { canRead, focusScript, tmuxCommand } from '../lib/terminal'
import { boardOnce, type BoardView, type QueueRow } from '../lib/views'
import { layoutBoard, type BoardShape } from '../views/board'
import { needText } from '../views/header'
import { busView, sendBrief } from './bus'
import { declineWatching, startWatching, stopWatching, tell } from './hands'
import { askFrame, bareKey, followTranscript, sendKey, setTyping, startMirror, startTerminalMirror, stopMirror } from './mirror'
import { declineOffer, scan, takeOffer, tick } from './scan'
import { confirmStart, prepareStart } from './spawn'
import { LEASES_TAG, MIRROR_KEY, NAV_TAG, PANE, SNAPSHOT_TAG, problem, readText, run, type On, type State } from './state'

// The board: its pane, the header, the band above the prompt, what a key or a
// click on it does (`apply`), and the two commands.

// The atoms this file reads or writes. An atom is declared in each file that uses it: the engine
// lists a module's state from declarations it can read in the file itself, and refuses an atom
// imported from another file. state.ts lists them all, and holds the tags and the first values
// that are more than a literal, so the copies cannot differ in those.
const snapshotAtom = atom({ plugin: 'harness-coordinator', key: 'snapshot' } as const, null, SNAPSHOT_TAG)
const leasesAtom = atom({ plugin: 'harness-coordinator', key: 'leases' } as const, [], LEASES_TAG)
const navAtom = atom({ plugin: 'harness-coordinator', key: 'nav' } as const, startNav(), NAV_TAG)
const frameAtom = atom({ plugin: 'harness-coordinator', key: 'frame' } as const, 0)
const transcriptAtom = atom({ plugin: 'harness-coordinator', key: 'transcript' } as const, null)
const handsAtom = atom({ plugin: 'harness-coordinator', key: 'hands' } as const, null)
const askedAtom = atom({ plugin: 'harness-coordinator', key: 'asked' } as const, null)
const watchedByAtom = atom({ plugin: 'harness-coordinator', key: 'watchedBy' } as const, null)
const seenVersionAtom = atom({ plugin: 'harness-coordinator', key: 'seenVersion' } as const, null)
const offerAtom = atom({ plugin: 'harness-coordinator', key: 'offer' } as const, null)
const mirrorAtom = atom({ plugin: 'harness-coordinator', key: 'mirror' } as const, null)
const problemsAtom = atom({ plugin: 'harness-coordinator', key: 'problems' } as const, 0)

/** Note a failure of the board's own, and redraw its "problems" line. */
async function boardFailed($: EngineInterface, state: State, where: string, error: unknown) {
  problem(state, where, error, await $.clock.now())
  await update($, problemsAtom, count => count + 1).catch(() => undefined)
}

/**
 * The board's pane has closed, by the plugin or by the person: nothing of it
 * runs on. Typing, the timers and the place on a session are let go before the
 * first wait, so no key pressed meanwhile goes to a session.
 */
export async function boardClosed($: EngineInterface, state: State) {
  state.live.isTyping = false
  // A pause for a held request ends with the board: opening it again starts no typing by itself.
  if (state.board) state.board.pausedFor = undefined
  state.transcript.beat?.cancel()
  state.transcript = { key: null, size: -1 }
  const nav: Nav = { ...withoutStart(state.nav), selected: null, zoom: false, isFiltering: false, composing: false, briefing: false }
  state.nav = nav
  // Both start at once: each cancels its timer before its own first wait.
  await Promise.all([stopMirror($, state.live), stopWatching($, state)])
  await update($, navAtom, () => nav)
  await update($, transcriptAtom, () => null)
}

/** After this session reloads into a new version of the plugin, show the board and say so. */
export async function openAfterUpdate($: EngineInterface) {
  const manifest = await readText($, `${$.plugin.root}/.claude-plugin/plugin.json`)
  let version: string | undefined
  try {
    version = String((JSON.parse(manifest ?? '{}') as { version?: unknown }).version ?? '') || undefined
  } catch {
    version = undefined
  }
  if (!version) return
  const seen = await read($, seenVersionAtom)
  await update($, seenVersionAtom, () => version)
  if (seen && seen !== version) {
    $.ui.toast(`harness-coordinator updated to ${version}`)
    await $.ui.open({ id: PANE, title: 'Agents' }).catch(() => undefined)
  }
}

/**
 * The board for these inputs. Built only when one of them differs from what
 * the last one was built from (`boardOnce`): a redraw that changes nothing
 * builds nothing. `selected` and `everywhere` are the place on the board.
 */
function boardOf(state: State, snapshot: Snapshot, leases: Lease[], now: number, nav: Pick<Nav, 'selected' | 'everywhere'>): BoardView {
  const board = (state.board ??= {})
  board.memo = boardOnce(board.memo, {
    snapshot,
    leases,
    settings: state.settings,
    now,
    selfKey: state.selfKey,
    selected: nav.selected ?? undefined,
    cwd: nav.everywhere ? undefined : state.cwd,
    // The sessions whose own copy of the plugin a board can drive from inside.
    driven: state.bus.presence
      .filter(item => item.hands)
      .map(item => item.key)
      .sort(),
    held: board.held,
  })
  return board.memo.view
}

/**
 * A request the shown session holds takes the keys back from typing. While a prompt or a line is
 * written for a session, every key goes into it, so `y` would join the line and never answer.
 * So when a request appears, typing stops and the board's pane asks for the keyboard again: `y`
 * and `d` then reach its buttons. When the request is gone, typing comes back, if the person is
 * still on that session and is not typing already.
 *
 * Judged as the board is drawn, which happens each time what the watched session holds changes.
 * A drawing may not write state ("drawing is pure", the engine says), so the change is made on a
 * timer of no length, which runs as an event of its own.
 */
function keepKeysForHeld($: EngineInterface, state: State, nav: Nav, hands: { key: string; held: { id: string } | null } | null) {
  const memory = (state.board ??= {})
  const live = state.live
  const paused = memory.pausedFor
  const holding = hands?.held && hands.key === nav.selected ? { key: hands.key, id: hands.held.id } : undefined
  if (holding) {
    if (paused && paused.key === holding.key && paused.id === holding.id) return
    if (!live.isTyping) {
      // A second request after the first: typing still comes back after it.
      if (paused?.key === holding.key) memory.pausedFor = holding
      return
    }
    memory.pausedFor = holding
    $.clock.after(0, () => void giveKeysToBoard($, state).catch((error: unknown) => boardFailed($, state, 'board.held', error)))
    return
  }
  if (!paused) return
  memory.pausedFor = undefined
  const isSame = nav.selected === paused.key && !nav.composing && !nav.briefing && !nav.problems
  if (isSame && !live.isTyping) $.clock.after(0, () => void giveKeysBack($, state, paused.key).catch((error: unknown) => boardFailed($, state, 'board.held', error)))
}

/** Stop typing for a held request, and ask for the keyboard for the board's pane. */
async function giveKeysToBoard($: EngineInterface, state: State) {
  if (!state.live.isTyping) return
  await setTyping($, state.live, false)
  // The keys may have gone to the prompt while typing: the board asks for them again.
  // The engine grants it only over an empty prompt, so nothing the person wrote there is lost.
  await $.ui.open({ id: PANE, title: 'Agents', focus: true })
}

/** The held request is gone: type into the session again, if the board still shows it. */
async function giveKeysBack($: EngineInterface, state: State, key: string) {
  if (state.nav.selected !== key || state.live.isTyping) return
  await setTyping($, state.live, true)
}

/** The sizes the board was last drawn at, which a page key or a wheel tick is judged against. */
function pageOf(state: State): (Page & { detailTop?: number }) | undefined {
  return state.board?.page
}

/** The header's model and handlers, or undefined when there is no other session to show. */
async function header($: EngineInterface, state: State) {
  const view = await boardNow($, state)
  if (!view || !view.scopes.length) return undefined
  return {
    model: {
      tally: view.tally,
      queue: view.queue.slice(0, 3),
      needing: view.queue.length,
      // In the session that coordinates a scope, the header says so.
      coordinates: view.scopes.find(scope => scope.coordinatorKey !== undefined && scope.coordinatorKey === state.selfKey)?.name,
    },
    handlers: {
      board: () => openBoard($, state),
      next: () => openBoard($, state, nextNeeding(view.queue, state.nav.selected)),
      goTo: (row: QueueRow) => openBoard($, state, row),
    },
  }
}

/** Open the board, on a session when one is named. */
async function openBoard($: EngineInterface, state: State, row?: QueueRow) {
  const opened = await $.ui.open({ id: PANE, title: 'Agents', focus: true }).catch(() => undefined)
  if (row) await apply($, state, goTo(state.nav, row.key, row.scope, await boardNow($, state)), { kind: 'show', key: row.key }, opened?.isPlaced === true)
}

/** The board as last known, built with no engine call. Undefined before the first round. */
function boardKnown(state: State): BoardView | undefined {
  const known = state.known
  if (!known) return undefined
  return boardOf(state, known.snapshot, known.leases, known.now, state.nav)
}

/** The board as it stands now: what a key press is judged against. */
async function boardNow($: EngineInterface, state: State): Promise<BoardView | undefined> {
  const snapshot = await read($, snapshotAtom)
  if (!snapshot) return undefined
  return boardOf(state, snapshot, await read($, leasesAtom), await $.clock.now(), state.nav)
}

/** Switch the person's own terminal to the session's real pane. Possible only inside tmux. */
async function jump($: EngineInterface, key: string) {
  const member = (await read($, snapshotAtom))?.sessions.find(item => item.key === key)
  const pane = member?.pane
  if (!pane) {
    // Outside tmux: bring the terminal tab that holds the session to the front.
    const script = member && canRead(member.terminal, member.tty) ? focusScript(member.terminal, member.tty ?? '') : undefined
    if (!script) return $.ui.toast('That session is in a terminal this plugin cannot bring forward.')
    const raised = await run($, ['osascript', '-e', script])
    if (!raised || raised.exitCode !== 0 || !raised.stdout.includes('ok')) {
      $.ui.toast('The terminal tab could not be brought forward. macOS may need to allow this app to control it.')
    }
    return
  }
  if (!(await $.env.get('TMUX').catch(() => undefined))) {
    return $.ui.toast(`This terminal is not inside tmux. In a terminal, run: tmux attach -t ${pane.session}`)
  }
  const moved = await run($, ['tmux', 'switch-client', '-t', pane.paneId])
  if (!moved || moved.exitCode !== 0) $.ui.toast('tmux could not switch to that pane.')
}

/** Send the shown session a message through the engine's own channel between sessions. */
async function sendMessage($: EngineInterface, state: State, text: string) {
  const id = /^claude:(.+)$/.exec(state.nav.selected ?? '')?.[1]
  const body = text.trim()
  if (!id || !body) return
  const sent = await $.session.send({ to: { sessionId: id }, text: body }).catch(async (error: unknown) => {
    await boardFailed($, state, 'session.send', error)
    return undefined
  })
  $.ui.toast(sent?.isDelivered ? 'Message sent.' : `The message was not delivered${sent?.reason ? `: ${sent.reason}` : '.'}`)
  if (sent?.isDelivered) await apply($, state, { ...state.nav, composing: false })
}

/** Two places on the board that are the same, field by field. */
function sameNav(a: Nav, b: Nav): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Keep the new place on the board, and do what the key asked beyond that.
 * `mayType` is false when the board's pane is not on screen: a session is then
 * shown without typing into it.
 */
async function apply($: EngineInterface, state: State, nav: Nav, effect?: Effect, mayType = true) {
  state.nav = nav
  // No write that changes nothing: each write of the atom draws the board again.
  if (!sameNav(await read($, navAtom), nav)) await update($, navAtom, () => nav)
  followTranscript($, state)
  if (!effect) return
  const live = state.live
  if (effect.kind === 'show') {
    // This session itself is never mirrored, typed into or watched: each key forwarded to it
    // would come back to this plugin and be forwarded again. Its tabs are shown, and no more.
    if (effect.key === state.selfKey) {
      await stopMirror($, live)
      await stopWatching($, state)
      return
    }
    const member = (await read($, snapshotAtom))?.sessions.find(item => item.key === effect.key)
    const pane = member?.pane
    const types = mayType && state.settings.board.typeOnOpen
    // Keys run one over another: after each wait, a later key may have moved the board elsewhere.
    const isStillShown = () => state.nav.selected === effect.key
    if (!isStillShown()) return
    if (pane) {
      await startMirror($, state, pane.session, pane.paneId)
      if (!isStillShown()) return
      // Opened to be used: the person's keys go to it at once, until Esc Esc.
      if (types) await setTyping($, live, true)
    } else if (member && canRead(member.terminal, member.tty)) {
      await startTerminalMirror($, state, member.terminal, member.tty ?? '', member.pid, member.kind)
      if (!isStillShown()) return
      // A Terminal.app tab is typed into a line at a time: start writing one.
      if (types) await setTyping($, live, true)
    } else await stopMirror($, live)
    if (!isStillShown()) return
    // A Claude session outside tmux is also driven from inside it, where its copy of the plugin allows.
    const isWatching = member && !pane ? await startWatching($, state, member.key) : (await stopWatching($, state), false)
    if (isWatching && !live.tab && isStillShown()) {
      // Nothing can be typed into its terminal: a prompt is written here and submitted there.
      live.remote = true
      await update($, mirrorAtom, () => ({ pane: '', width: 0, height: 0, typing: false, source: 'remote' as const, line: '' }))
      if (types) await setTyping($, live, true)
    }
  } else if (effect.kind === 'hide') {
    await stopMirror($, live)
    await stopWatching($, state)
  }
  else if (effect.kind === 'compose') await setTyping($, live, false)
  else if (effect.kind === 'type') {
    if (state.nav.selected !== state.selfKey) await setTyping($, live, true)
  }
  else if (effect.kind === 'jump') await jump($, effect.key)
  else if (effect.kind === 'start') await openStart($, state, effect.scope, effect.role)
  else if (effect.kind === 'refresh') await tick($, state, true)
  else if (effect.kind === 'close') {
    // The mirror, typing, the transcript and the watching all end with the pane.
    await boardClosed($, state)
    await $.ui.close({ id: PANE })
  }
}

/**
 * One key on the board, from a key hook. Whether the key means something is
 * decided at once, against the board as last known and with no engine call.
 * What the key does is started and not waited for: a key hook has 50 ms, and
 * the engine drops a call the hook is still waiting on when that time is up.
 * False when the key means nothing, or the board is not known yet.
 */
export function keyPressed($: EngineInterface, state: State, key: { key: string; ctrl?: boolean; shift?: boolean; meta?: boolean }): boolean {
  const view = boardKnown(state)
  const result = view && press(state.nav, key, view, pageOf(state))
  if (!result) return false
  void apply($, state, result.nav, result.effect).catch((error: unknown) => boardFailed($, state, 'board.key', error))
  return true
}

/** One key on the board. False when the key means nothing there. */
async function onKey($: EngineInterface, state: State, key: { key: string; ctrl?: boolean; shift?: boolean; meta?: boolean }) {
  const view = await boardNow($, state)
  const result = view && press(state.nav, key, view, pageOf(state))
  if (!result) return false
  await apply($, state, result.nav, result.effect)
  return true
}

/**
 * spawn part: open the box that starts a session in a scope, with the name, folder and way it
 * gets. Only where the board offers it: `coordination.spawn` is not `never`, and the scope has a
 * folder (and, for a coordinator, none yet).
 */
async function openStart($: EngineInterface, state: State, scopeId: string, role: 'session' | 'coordinator') {
  const view = boardKnown(state)
  const offered = view?.scopes.find(item => item.id === scopeId)?.canStart
  if (!offered || (role === 'coordinator' && offered !== 'both')) return
  const snapshot = await read($, snapshotAtom)
  const scope = snapshot?.scopes.find(item => item.id === scopeId)
  if (!scope) return
  const starting = await prepareStart($, scope, role, snapshot)
  if (typeof starting === 'string') return $.ui.toast(starting)
  // The person's keys leave a session they were typing into, for the box.
  await apply($, state, { ...state.nav, composing: false, briefing: false, problems: false, starting }, { kind: 'compose' })
}

// `/agent-sessions` lists; `/agent-sessions read <name|%pane> [lines]` shows one
// screen. Both are for the person alone: the text is not sent to the model.
async function answer($: EngineInterface, state: State, args: string): Promise<string> {
  const read = /^read\s+(\S+)(?:\s+(\d+))?$/.exec(args)
  if (args !== '' && args !== 'list' && !read) return 'Usage: /agent-sessions [list | read <name|%pane> [lines]]'
  const sessions = (await scan($, state, await $.clock.now())).found.map(item => item.session)
  if (!read) return formatSessions(sessions, state.selfKey)
  const wanted = read[1] ?? ''
  const target = wanted.toLowerCase()
  const hits = sessions.filter(
    session =>
      session.pane &&
      (session.pane.paneId === wanted ||
        session.pane.session.toLowerCase() === target ||
        session.name.toLowerCase().includes(target)),
  )
  const only = hits[0]
  if (hits.length !== 1 || !only) {
    return hits.length === 0
      ? `No tmux session matches "${wanted}". Only sessions in tmux have a screen to read.`
      : `"${wanted}" matches ${hits.length} sessions; use a pane id such as ${only?.pane?.paneId ?? '%1'}.`
  }
  const lines = Math.min(200, Math.max(1, Number(read[2] ?? 40)))
  const paneId = only.pane?.paneId ?? ''
  if (!/^%\d+$/.test(paneId)) return 'Not a tmux pane.'
  const shot = await run($, ['tmux', 'capture-pane', '-p', '-J', '-t', paneId, '-S', `-${lines}`])
  return shot && shot.exitCode === 0 ? shot.stdout.trimEnd() || '(the screen is empty)' : 'Could not read that pane.'
}

export function registerBoard(on: On, state: State) {
  const live = state.live

  on('command.run', { command: 'agent-sessions' }, async ($, e) => {
    return { text: await answer($, state, e.args.trim()), isTextDisplayOnly: true as const }
  })

  // `/agent-board` opens the board; `/agent-board <name>` opens it on one session.
  on('command.run', { command: 'agent-board' }, async ($, e) => {
    const opened = await $.ui.open({ id: PANE, title: 'Agents', focus: true })
    await tick($, state)
    const wanted = e.args.trim().toLowerCase()
    const sessions = wanted ? ((await read($, snapshotAtom))?.sessions ?? []) : []
    // The name as written wins (`worker-b` over `worker-bg`), its display name too (`name#2`); else a part of one name.
    const exact = sessions.filter(member => member.name.toLowerCase() === wanted || member.display?.toLowerCase() === wanted)
    const hits = exact.length ? exact : sessions.filter(member => member.name.toLowerCase().includes(wanted))
    const hit = hits.length === 1 ? hits[0] : undefined
    // A pane that was not placed is not on screen: the session is shown, and not typed into.
    if (hit) await apply($, state, goTo(state.nav, hit.key, hit.scope, await boardNow($, state)), { kind: 'show', key: hit.key }, opened.isPlaced)
    const which = !wanted || hit ? '' : hits.length ? ` ${hits.length} sessions match "${e.args.trim()}": pick one on the board.` : ` No session is named "${e.args.trim()}".`
    return {
      text: opened.isPlaced ? `Agent board opened.${which}` : `The agent board could not open: ${opened.reason}`,
      isTextDisplayOnly: true as const,
    }
  })

  // The board's pane closes: by this plugin, by its own close mark, or by a key of the engine's.
  // Whoever closed it, the mirror, typing, the transcript and the watching end with it.
  on('ui.close', { id: PANE }, async ($, e, next) => {
    await boardClosed($, state).catch((error: unknown) => boardFailed($, state, 'board.close', error))
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const target = targetOf(e.surface)
    const nav = await read($, navAtom)
    const all = await read($, snapshotAtom)
    if (!all) return <ui.Text dimColor>Looking for agent sessions…</ui.Text>
    const leases = await read($, leasesAtom)
    const now = await $.clock.now()
    // Read so that a problem noted, or the list cleared, draws the board again.
    await read($, problemsAtom)
    state.known = { snapshot: all, leases, now }
    const hands = await read($, handsAtom)
    const board = (state.board ??= {})
    // What the session watched from inside waits for: its queue row and its list row say so.
    board.held = hands?.held ? { key: hands.key, detail: hands.held.kind === 'permission' ? `permission: ${hands.held.title}` : hands.held.title } : undefined
    keepKeysForHeld($, state, nav, hands)
    const view = boardOf(state, all, leases, now, nav)
    const rows = levelRows(view, nav)

    // The scope the cursor is in, else this session's own: its coordinator is the panel's first line.
    const ownScope = all.sessions.find(member => member.key === state.selfKey)?.scope
    const lead = leadOf(view, nav)
    const leadScope = lead?.scope
    const leadRow = lead?.session
    const hasDetail = view.detail !== undefined && !nav.problems
    const mirrored = hasDetail && nav.tab === 'live' ? await read($, mirrorAtom) : null
    const chosen = all.sessions.find(member => member.key === nav.selected)
    const isClaude = chosen?.key.startsWith('claude:') === true
    const errors = state.errors ?? []
    // Forget what is more than an hour old; a log that loses nothing is left as it is.
    const kept = prune(errors, now, 60 * 60_000)
    if (kept.length !== errors.length) state.errors = kept
    const shape: BoardShape = {
      view,
      nav,
      hands,
      coordinator: leadScope && leadRow ? { session: leadRow, scope: leadScope.name } : undefined,
      bus: await busView($, state, all, chosen?.key),
      isClaude,
      isSelf: chosen !== undefined && chosen.key === state.selfKey,
      transcript: nav.tab === 'transcript' ? ((await read($, transcriptAtom))?.rows ?? undefined) : undefined,
      // Offered for a Claude session with no pane: the way to get the full live view and typing.
      tmuxCommand: chosen && isClaude && !chosen.pane && !chosen.background ? tmuxCommand(chosen) : undefined,
      // A desktop always has a pointer; a terminal reports clicks in its fullscreen layout.
      hasPointer:
        state.settings.board.input === 'auto'
          ? target !== 'terminal' || e.viewport?.isFullscreen === true
          : state.settings.board.input === 'mouse',
      rows,
      cursor: cursorOf(nav, rows),
      // The pane as the surface gives it: lib/layout.ts decides every size from these two.
      columns: e.props.bodyColumns,
      height: e.props.scroll.bodyRows,
      mirror: mirrored,
      // The session's own scope, by name; its shell's folder only when it is in no scope.
      here: nav.everywhere ? undefined : (all.scopes.find(scope => scope.id === ownScope)?.name ?? state.cwd.split('/').filter(Boolean).pop()),
      problems: { line: summary(state.errors ?? [], now)?.text, entries: state.errors ?? [] },
    }
    const layout = layoutBoard(shape)
    board.page = { list: layout.plan.kind === 'board' ? layout.plan.regions.list : 0, detail: layout.body.rows, detailMax: layout.body.window.max, detailTop: layout.detailTop }

    // The live view takes the rows the layout leaves it.
    const columns = layout.columns
    const screenRowsGiven = layout.head?.screen ?? 0
    const mirror = mirrored && layout.head ? mirrored : null
    if (mirror && screenRowsGiven > 0 && (live.columns !== columns || live.rows !== screenRowsGiven)) {
      live.columns = columns
      live.rows = screenRowsGiven
      live.cells = undefined
      void askFrame($, live)
    }
    // A surface with no cell grid cannot be repainted in place: reading the
    // frame counter redraws this pane for each new frame.
    live.drawsText = mirror !== null && target !== 'terminal'
    if (live.drawsText) await read($, frameAtom)
    const screen = live.screen ?? ''
    const model = {
      ...shape,
      layout,
      mirror: mirror && {
        ...mirror,
        key: MIRROR_KEY,
        columns,
        rows: screenRowsGiven,
        cells: target === 'terminal' && screenRowsGiven > 0 ? (live.cells ?? encodeCells(screenGrid(screen, columns, screenRowsGiven).words)) : '',
        spans: target === 'terminal' || screenRowsGiven === 0 ? [] : screenRows(screen, columns, screenRowsGiven),
      },
    }
    const handlers = {
      open: async (rowId: string) => {
        // A scope row opens or folds; a session row shows the session.
        const result = press(withCursor(state.nav, rowId), { key: 'right' }, view)
        if (result) await apply($, state, result.nav, result.effect)
      },
      goTo: (row: QueueRow) => apply($, state, goTo(state.nav, row.key, row.scope, view), { kind: 'show', key: row.key }),
      coordinator: async () => {
        if (leadScope && leadRow) await apply($, state, { ...state.nav, selected: leadRow.key, problems: false }, { kind: 'show', key: leadRow.key })
      },
      tab: (tab: Nav['tab']) => apply($, state, { ...state.nav, tab, ...(state.nav.scroll ? { scroll: 0 } : {}) }),
      // board part (tree): stop showing the session, as Esc does.
      hide: () => apply($, state, { ...state.nav, selected: null, zoom: false }, { kind: 'hide' }),
      key: (key: string) => onKey($, state, { key }),
      interrupt: () => sendKey($, live, { key: 'c', ctrl: true }),
      stopTyping: () => setTyping($, live, false),
      reply: async (value: string) => {
        const watched = await read($, handsAtom)
        const watching = state.hands.watching
        if (watched?.held && watching) await tell($, state, watching.sessionId, { op: 'answer', id: watched.held.id, value })
      },
      stop: async () => {
        const watching = state.hands.watching
        if (watching) await tell($, state, watching.sessionId, { op: 'abort' })
      },
      bare: (kind: 'escape' | 'interrupt' | 'line') => bareKey($, state, kind === 'line' ? { kind: 'keys', keys: live.line } : { kind }),
      message: (text: string) => sendMessage($, state, text),
      brief: async (text: string) => {
        const subject = (text.trim().split('\n')[0] ?? '').slice(0, 80)
        const said = await sendBrief($, state, chosen?.key ?? '', subject, text, true)
        $.ui.toast(said)
        if (said.startsWith('Sent')) await apply($, state, { ...state.nav, briefing: false })
      },
      copy: async (text: string) => {
        const copied = await $.ui.copy({ text, surface: e.surface }).then(
          () => true,
          (error: unknown) => boardFailed($, state, 'ui.copy', error).then(() => false),
        )
        $.ui.toast(copied ? 'Copied.' : 'Could not copy. Select the command and copy it yourself.')
      },
      scroll: (where: 'list' | 'detail', by: number) => {
        const page = pageOf(state)
        const known = boardKnown(state)
        if (!known || !page) return Promise.resolve()
        return apply($, state, wheel(state.nav, known, by, where === 'detail', page))
      },
      problems: async (what: 'open' | 'close' | 'clear') => {
        if (what === 'clear') {
          state.errors = []
          await update($, problemsAtom, count => count + 1)
          if (state.nav.problems) await apply($, state, { ...state.nav, problems: false })
          return
        }
        // The list stands where a session's tabs are: the person's keys leave the session for it.
        await apply($, state, { ...state.nav, problems: what === 'open', ...(state.nav.scroll ? { scroll: 0 } : {}) }, what === 'open' ? { kind: 'compose' } : undefined)
      },
      // spawn part
      startIn: (scopeId: string, role: 'session' | 'coordinator') => openStart($, state, scopeId, role),
      start: async (brief: string) => {
        const starting = state.nav.starting
        if (!starting) return
        if (await confirmStart($, state, starting, brief, await read($, snapshotAtom))) await apply($, state, withoutStart(state.nav))
      },
      startCancel: () => apply($, state, withoutStart(state.nav)),
    }
    // One renderer per bound surface: the contract in lib/features.ts requires both.
    return target === 'terminal'
      ? FEATURES.board.render.terminal($.ui.resolve({ ...e, surface: 'terminal' }), model, handlers)
      : FEATURES.board.render.desktop($.ui.resolve({ ...e, surface: 'desktop' }), model, handlers)
  })

  // The wheel over the board, and the scroll keys the engine would use. The board is drawn to fit
  // the pane, so the engine has nothing to scroll: the board moves its own list or the shown tab's
  // text. Decided at once, and done detached, as a key is.
  on('ui.scroll', { component: 'Pane', requestId: PANE }, ($, e, next) => {
    // The list of keys, or anything else taller than the pane: the engine scrolls it.
    if (state.nav.help || e.contentRows > e.bodyRows) return next(e)
    const view = boardKnown(state)
    const page = pageOf(state)
    if (!view || !page || e.by === 0) return {}
    const top = page.detailTop
    const isOverDetail = e.pointer ? top !== undefined && e.pointer.row >= top : anchorOf(state.nav) !== undefined
    // A tick of the wheel moves three rows; a scroll key moves what the engine asked, a page at most.
    const by = e.pointer ? Math.sign(e.by) * 3 : Math.sign(e.by) * Math.max(1, Math.min(Math.abs(e.by), (isOverDetail ? page.detail : page.list) - 1))
    const nav = isOverDetail ? scrollBy(state.nav, -by, page) : wheel(state.nav, view, by, false, page)
    if (nav !== state.nav) void apply($, state, nav).catch((error: unknown) => boardFailed($, state, 'board.scroll', error))
    return {}
  })

  // The header on a surface where it is a pane of its own.
  on('ui.render', { component: 'Pane', requestId: HEADER_PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const drawn = await header($, state)
    if (!drawn) return <ui.Text dimColor>No other agent sessions.</ui.Text>
    return FEATURES.header.render[targetOf(e.surface)](ui as never, drawn.model, drawn.handlers)
  })

  // ---- board part (wave 4): the count beside the prompt ----
  // "N need you" beside the prompt, hidden at zero. The site takes no Button: the mark is a Client
  // that posts a press, taken by the `ui.message` hook below, which opens the board on the first
  // session that needs the person. Both hooks are added after the header's, before the mirror's.
  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    // Read from the snapshot, so that a new one draws the mark again.
    const view = await boardNow($, state)
    const count = view?.queue.length ?? 0
    const target = targetOf(e.surface)
    if (count === 0 || e.props.maxColumns < needText(count).length) return next(e)
    return FEATURES.need.render[target]($.ui.resolve(e) as never, { count }, { open: () => openNeeding($, state) })
  })

  on('ui.message', { component: 'BesidePrompt' }, async ($, e, next) => {
    const data = e.data as { open?: unknown } | null
    if (data?.open !== 'need') return next(e)
    await openNeeding($, state)
    return {}
  })
  // ---- end of the board part's block ----
}

/** Open the board on the first session that needs the person: what the mark beside the prompt does. */
async function openNeeding($: EngineInterface, state: State) {
  const view = await boardNow($, state)
  await openBoard($, state, view?.queue[0])
}

/** The band above the prompt: a held request, else the offer, else the header. One hook, in that order. */
export function registerBand(on: On, state: State) {
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const target = targetOf(e.surface)
    // A request this session holds comes first: the person here can answer it too.
    const asked = await read($, askedAtom)
    if (asked) {
      return FEATURES.ask.render[target]($.ui.resolve(e) as never, asked, {
        reply: async (value: string) => {
          state.hands.reply = value
        },
      })
    }
    // hands part: a board watches this session and nothing is held. The person here sees it, and can end it.
    const watchedBy = await read($, watchedByAtom)
    if (watchedBy) {
      return FEATURES.watched.render[target]($.ui.resolve(e) as never, { by: watchedBy.name ?? `session ${watchedBy.sessionId.slice(0, 8)}` }, { stop: () => declineWatching($, state) })
    }
    const offer = await read($, offerAtom)
    if (offer) {
      return FEATURES.offer.render[target]($.ui.resolve(e) as never, offer.scopeName, {
        take: () => takeOffer($, state),
        decline: () => declineOffer($, state),
      })
    }
    // The header is this band on the terminal; elsewhere it has a pane of its own.
    if (FEATURES.header.site[target].component !== 'AbovePrompt' || !state.settings.board.header) return next(e)
    const drawn = await header($, state)
    if (!drawn) return next(e)
    return FEATURES.header.render[target]($.ui.resolve(e) as never, drawn.model, drawn.handlers)
  })
}
