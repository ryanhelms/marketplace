import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { defaultSettings } from '../lib/discover'
import { HEADER_PANE } from '../lib/features'
import { startNav, withoutStart } from '../lib/nav'
import { emptyScanMemory } from '../lib/state'
import { controlState } from '../lib/tmuxctl'
import { openAfterUpdate, registerBand, registerBoard } from './board'
import { checkInbox, findBus, registerBus } from './bus'
import { loadSecret, registerHands, stopWatching } from './hands'
import { registerMirror, stopMirror } from './mirror'
import { loadSettings, presencePath, registerScan, release, startRounds } from './scan'
import { NAV_TAG, type Live, type State } from './state'

// harness-coordinator. It finds the agent sessions running on this machine,
// places each in a scope, works out which session coordinates each scope, and
// shows it all: a status line, notifications, a board in a pane.
//
// It acts on another session only when the person asks on the board: keys
// typed into a mirrored session (mirror.tsx), a prompt or an answer sent to a
// watched one (hands.tsx), a brief over agent-messaging@1 SPI (bus.tsx). It starts a new
// session after the person confirms it, or, under `coordination.spawn: auto`
// in the person's own config, a coordinator without asking (spawn.tsx). Its scan is
// read-only (`claude agents --json`, `tmux list-panes`, `ps`). It writes only
// its own state files (lib/state.ts): the snapshot one session writes for all,
// the scan lock, and each session's lease, presence and status files.
//
// This file is the entry. It builds the one state object of a `register` call,
// starts and ends the session, and has each part register its own hooks, in
// the order below. The parts are scan, bus, hands, mirror and board; spawn
// registers no hook, and the board and scan call it. What they share is in state.ts.
//
// Helpers are top-level functions that take `$`: `claude plugin validate`
// follows `$` only into functions declared at the top of a file.

// The atoms this file reads or writes. An atom is declared in each file that uses it: the engine
// lists a module's state from declarations it can read in the file itself, and refuses an atom
// imported from another file. state.ts lists them all, and holds the tags and the first values
// that are more than a literal, so the copies cannot differ in those.
const navAtom = atom({ plugin: 'harness-coordinator', key: 'nav' } as const, startNav(), NAV_TAG)
const handsAtom = atom({ plugin: 'harness-coordinator', key: 'hands' } as const, null)
const askedAtom = atom({ plugin: 'harness-coordinator', key: 'asked' } as const, null)
const mirrorAtom = atom({ plugin: 'harness-coordinator', key: 'mirror' } as const, null)

export const register: Register = (on, options) => {
  const live: Live = {
    control: controlState(),
    pending: [],
    isAsking: false,
    isDirty: false,
    columns: 0,
    rows: 0,
    isTyping: false,
    lastEscape: 0,
    line: [],
    remote: false,
    drawsText: false,
    lastTextFrame: 0,
    generation: 0,
  }
  const state: State = { settings: defaultSettings(), scanMemory: emptyScanMemory(), facts: new Map(), cwd: '', isBusy: false, live, nav: startNav(), transcript: { key: null, size: -1 }, bus: { presence: [], eventOffset: 0 }, hands: { watchers: new Map() }, options }

  on('session.start', async ($, e, next) => {
    state.cwd = e.cwd
    try {
      await $.command.register({
        name: 'agent-sessions',
        description: 'List the agent sessions running on this machine, or read one screen',
        argumentHint: '[read <name|%pane> [lines]]',
      })
      await $.command.register({
        name: 'agent-board',
        description: 'Open the board of agent sessions: who needs you, scopes and their coordinators',
        argumentHint: '[session name]',
      })
    } catch {
      // A name clash must not stop the monitor.
    }
    const started = await next(e)
    if (e.isInteractive) {
      // A reload starts the module over: the place on the board is read back,
      // and a mirror the old copy held is gone with its child.
      state.nav = { ...withoutStart(await read($, navAtom)), selected: null, zoom: false, isFiltering: false, composing: false }
      await update($, navAtom, () => state.nav)
      await update($, mirrorAtom, () => null)
      await openAfterUpdate($)
      // On desktop the header is a small pane of its own; on the terminal it is the band.
      if (e.surface !== 'terminal' && e.surface !== null) {
        void $.ui.open({ id: HEADER_PANE, title: 'Agents', placement: 'widget' }).catch(() => undefined)
      }
      await loadSettings($, state)
      state.selfKey = `claude:${await $.session.id()}`
      await loadSecret($, state).catch(() => undefined)
      await update($, askedAtom, () => null)
      await update($, handsAtom, () => null)
      await findBus($, state).catch(() => undefined)
      state.bus.timer?.cancel()
      if (state.bus.provider) {
        state.bus.timer = $.clock.every(state.settings.bus.pollSeconds * 1000, () => void checkInbox($, state))
        // The dispatch tool is offered by the bus part, to coordinators only.
      }
      // The rounds set their own timer, by the scan lock (scan.tsx).
      void startRounds($, state)
    }
    return started
  })

  registerBus(on, state)
  registerHands(on, state)
  registerScan(on, state)

  on('session.end', async ($, e, next) => {
    await stopWatching($, state).catch(() => undefined)
    state.bus.timer?.cancel()
    if (state.dir && state.selfKey) await $.fs.remove(presencePath(state.dir, state.selfKey)).catch(() => undefined)
    state.transcript.beat?.cancel()
    await stopMirror($, live).catch(() => undefined)
    await release($, state).catch(() => undefined)
    return next(e)
  })

  registerBoard(on, state)
  registerMirror(on, state)
  registerBand(on, state)
}
