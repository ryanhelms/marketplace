// The parity contract. Every feature a person can see or use is declared here
// once: where it is drawn on each bound surface, the controls a person must be
// able to reach there, and one renderer per surface.
//
// Two checks hold the plugin to it:
//   - Types. `render` and `site` are maps over `Target`, so a feature with no
//     renderer for a surface does not compile, and a renderer for one surface
//     cannot name an element only another surface has.
//     `claude plugin validate --strict` fails on either.
//   - Behaviour. tests/parity.test.tsx mounts every feature on every surface,
//     in each state named under `capabilities`, and fails when a capability is
//     not drawn. `claude plugin test` runs it, in CI too.
//
// To add a feature: write its view model (plain data), its renderers in
// views/, add it to FEATURES, and add its states to the parity test's driver.

import type { ElementTable, RenderElement } from 'claude-code'

import type { Held } from './hands'

import { drawAsk, drawWatched, type AskHandlers, type WatchedHandlers, type WatchedModel } from '../views/ask'
import { drawBoardDesktop, drawBoardTerminal, type BoardHandlers, type BoardModel } from '../views/board'
import { drawHeader, drawNeed, type HeaderHandlers, type HeaderModel, type NeedHandlers, type NeedModel } from '../views/header'
// mirror part: the full-window live view.
import { drawLiveDesktop, drawLiveTerminal, type LiveHandlers, type LiveModel } from '../views/mirror-full'
import { drawOffer, type OfferHandlers } from '../views/offer'

/** The surfaces the contract binds. Any other surface is drawn as the last of these. */
export const TARGETS = ['terminal', 'desktop'] as const
export type Target = (typeof TARGETS)[number]

export type Site = { component: 'Pane' | 'AbovePrompt'; requestId?: string }

export type Feature<Model, Handlers, State extends string> = {
  /** Where the feature is drawn on each surface. */
  site: { [P in Target]: Site }
  /**
   * The controls a person must be able to reach, as element keys, for each
   * state the feature can be in. Every surface must draw every one.
   */
  capabilities: Record<State, readonly string[]>
  render: { [P in Target]: (ui: ElementTable<P>, model: Model, on: Handlers) => RenderElement }
}

export const BOARD_PANE = 'agent-board'
export const HEADER_PANE = 'agent-header'

const board: Feature<
  BoardModel,
  BoardHandlers,
  // board part: `scrolled`, `scrolledText`, `problems` and `problemsList` added.
  'list' | 'open' | 'typing' | 'line' | 'remote' | 'held' | 'composing' | 'outside' | 'coordinating' | 'briefing' | 'scrolled' | 'scrolledText' | 'problems' | 'problemsList'
  // board part (tree): `shown` added.
  | 'shown'
  // board part (background): `background` added.
  | 'background'
  // spawn part: `startable`, `startableCoordinator` and `starting` added.
  | 'startable' | 'startableCoordinator' | 'starting'
> = {
  site: {
    terminal: { component: 'Pane', requestId: BOARD_PANE },
    desktop: { component: 'Pane', requestId: BOARD_PANE },
  },
  capabilities: {
    // The list alone: back, the queue, the filter, the scope switch, help.
    // Rows and breadcrumb levels are pressed directly; their keys depend on the sessions shown.
    list: ['key:h', 'key:n', 'key:p', 'key:/', 'key:a', 'key:?', 'key:r', 'key:x'],
    // A session in tmux is shown: its tabs, its live view, and what acts on it.
    // mirror part: `mirror:full` added, the way into the full-window live view from the read-only view.
    open: ['tab-press:live', 'tab-press:transcript', 'tab-press:details', 'tab-press:history', 'mirror', 'key:t', 'key:o', 'key:z', 'key:m', 'mirror:full'],
    // The message box is open.
    composing: ['message'],
    // This session coordinates the shown session's scope, and both are on the bus.
    coordinating: ['coordinator', 'tab-press:messages', 'key:b'],
    // The brief box is open.
    briefing: ['brief'],
    // A line is being written for a session in a Terminal.app tab.
    // mirror part: `mirror:full` added.
    line: ['mirror', 'bare:line', 'bare:escape', 'bare:interrupt', 'stop-typing', 'mirror:full'],
    // A session driven from inside it: a prompt is being written for it.
    remote: ['stop-typing', 'hands:interrupt'],
    // That session holds a permission request.
    held: ['hands:allow', 'hands:deny'],
    // A Claude session outside tmux, on its Details tab: the way to move it into tmux.
    outside: ['tab-press:transcript', 'key:o', 'key:m', 'copy-tmux'],
    // The person's keys go to the session: the live view, and the two ways out.
    // mirror part: `mirror:full` added, the way into the full-window live view.
    typing: ['mirror', 'interrupt', 'stop-typing', 'mirror:full'],
    // ---- board part: added in one block ----
    // A list longer than its rows: a mark above and below that brings a page of the rest into view.
    scrolled: ['list:up', 'list:down'],
    // A tab's text longer than its rows (a log starts at its end): the mark that brings the earlier part into view.
    scrolledText: ['detail:up'],
    // Something went wrong lately: the "problems" line, the way to the list, and the way to forget them.
    problems: ['problems:open', 'problems:clear'],
    // The list of problems is shown: the way back, and the way to forget them.
    problemsList: ['problems:close', 'problems:clear'],
    // ---- end of the board part's block ----
    // board part (tree): the breadcrumb is gone; a scope row opens or folds when pressed.
    // A session is shown: the button beside its tabs that stops showing it (Esc does the same).
    shown: ['hide'],
    // board part (background): a session in the background, on its Details tab: its two commands to copy.
    background: ['copy-bg-logs', 'copy-bg-attach'],
    // spawn part: `coordination.spawn` is `ask` or `auto`, and the cursor is in a scope with a folder.
    // The button on that scope's row that opens the box to start a session.
    startable: ['start:session'],
    // The same scope has no coordinator: the button that starts one.
    startableCoordinator: ['start:coordinator'],
    // The box is open: the brief to write, and the way out. Its name and folder are shown, not edited.
    starting: ['start:brief', 'start:cancel'],
  },
  render: { terminal: drawBoardTerminal, desktop: drawBoardDesktop },
}

const header: Feature<HeaderModel, HeaderHandlers, 'shown'> = {
  // A band above the prompt on the terminal; a small pane of its own on desktop.
  site: {
    terminal: { component: 'AbovePrompt' },
    desktop: { component: 'Pane', requestId: HEADER_PANE },
  },
  capabilities: { shown: ['header:board', 'header:next'] },
  render: { terminal: drawHeader, desktop: drawHeader },
}

const offer: Feature<string, OfferHandlers, 'shown'> = {
  site: {
    terminal: { component: 'AbovePrompt' },
    desktop: { component: 'AbovePrompt' },
  },
  capabilities: { shown: ['take', 'decline'] },
  render: { terminal: drawOffer, desktop: drawOffer },
}

/** A request a watched session holds, shown in that session for the person there. */
const ask: Feature<Held, AskHandlers, 'permission'> = {
  site: {
    terminal: { component: 'AbovePrompt' },
    desktop: { component: 'AbovePrompt' },
  },
  capabilities: { permission: ['ask:allow', 'ask:deny', 'ask:fallback'] },
  render: { terminal: drawAsk, desktop: drawAsk },
}

// ---- hands part: added in one block --------------------------------------------
/** The line a watched session shows while a board watches it and nothing is held. */
const watched: Feature<WatchedModel, WatchedHandlers, 'shown'> = {
  site: {
    terminal: { component: 'AbovePrompt' },
    desktop: { component: 'AbovePrompt' },
  },
  capabilities: { shown: ['watched:stop'] },
  render: { terminal: drawWatched, desktop: drawWatched },
}
// ---- end of the hands part's block ---------------------------------------------

// ---- mirror part: added in one block -------------------------------------------
/** The pane of the full-window live view. */
export const LIVE_PANE = 'agent-live'

/**
 * One session's live view across the whole window, with every key sent to it.
 * Its own pane, opened `placement: "full"` on both surfaces; the desktop app
 * seats that as the pane's expanded view where it supports it.
 */
const live: Feature<
  LiveModel,
  LiveHandlers,
  // `full`: the pane has the window. `back`: Esc, Ctrl+C or a dialog gave the window back.
  'full' | 'back'
> = {
  site: {
    terminal: { component: 'Pane', requestId: LIVE_PANE },
    desktop: { component: 'Pane', requestId: LIVE_PANE },
  },
  capabilities: {
    // The module that hears the keys, the keys the window keeps for itself, and the way back.
    full: ['live:keys', 'live:escape', 'live:interrupt', 'live:tab', 'live:backtab', 'live:leave'],
    // The same, and the way into the whole window again.
    back: ['live:keys', 'live:full', 'live:leave'],
  },
  render: { terminal: drawLiveTerminal, desktop: drawLiveDesktop },
}
// ---- end of the mirror part's block --------------------------------------------


// ---- board part (wave 4): added in one block ----------------------------------
/**
 * The count beside the prompt: "N need you", hidden at zero. Pressing it opens the board on the
 * first session that needs the person. The site takes only Box, Text and a Client, so the control
 * is a Client (`need:open`) that posts the press. The terminal raises the site in its fullscreen
 * layout only; elsewhere the header (`header:next`) does the same.
 */
// Its own site type: `Site` stays as it is, since tests build a mount from it.
const need: Omit<Feature<NeedModel, NeedHandlers, 'shown'>, 'site'> & { site: { [P in Target]: { component: 'BesidePrompt' } } } = {
  site: {
    terminal: { component: 'BesidePrompt' },
    desktop: { component: 'BesidePrompt' },
  },
  capabilities: { shown: ['need:open'] },
  render: { terminal: drawNeed, desktop: drawNeed },
}
// ---- end of the board part's block ---------------------------------------------


export const FEATURES = { board, header, offer, ask, watched, live, need }

/** The bound surface a drawing is made for. A surface the contract does not bind is drawn as desktop. */
export function targetOf(surface: string): Target {
  return surface === 'terminal' ? 'terminal' : 'desktop'
}
