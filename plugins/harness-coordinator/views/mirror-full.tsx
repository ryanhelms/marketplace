// The full-window live view: one session's screen across the whole window,
// with every key the person presses sent to it. Drawn in a pane of its own
// (`LIVE_PANE`), opened `placement: "full"`, so the board stays where it was.
//
// The keys arrive through a surface module drawn `autoFocus` (`mirror-client`):
// a pane seated full raises no `ui.key`, and its focused module hears every
// key but Esc, Tab and Ctrl+C. Those three have buttons here.
//
// On the terminal the screen is a cell grid, repainted in place, and the
// module is the one-row caption above it. On the desktop the module draws the
// screen as coloured text and hears the keys itself.

import type { ElementTable, RenderElement } from 'claude-code'

import type { Span } from '../lib/ansi'
import { clipText } from '../lib/layout'
import { AMBER } from './look'

/** The key of the surface module that hears the keys; also what a button gives the focus back to. */
export const LIVE_KEYS = 'live:keys'
/** The key of the cell grid on the terminal: the frames are painted into it. */
export const LIVE_SCREEN = 'live:screen'
/** Rows above the screen: the caption, then the buttons. */
export const LIVE_HEAD_ROWS = 2

export type LiveModel = {
  /** The session's name. */
  name: string
  /** `tmux`: keys go one by one. `line`: a Terminal.app tab, a line at a time. */
  source: 'tmux' | 'line'
  /** The pane has the whole window. False after Esc, Ctrl+C or a dialog gave the window back. */
  isFull: boolean
  /** The line being written, for a Terminal.app tab. */
  line?: string
  columns: number
  rows: number
  /** The terminal's cells; empty elsewhere. */
  cells: string
  /** The screen as text, for a surface with no cell grid. */
  spans: Span[][]
  /** The last key the plugin took from the module, so the module posts it no more. */
  ack?: { id: string; n: number }
}

export type LiveHandlers = {
  /** Ctrl+] or the button: back to the board, which gets the keys. */
  leave: () => Promise<unknown>
  /** Take the whole window again, after Esc or a dialog gave it back. */
  full: () => Promise<unknown>
  /** A key the window does not hand to a plugin, sent from its button. */
  send: (key: 'escape' | 'interrupt' | 'tab' | 'backtab') => Promise<unknown>
}

/** The caption: where the keys go and the way back. */
export function captionOfLive(model: Pick<LiveModel, 'name' | 'source' | 'isFull' | 'line'>): string {
  const where = model.source === 'line' ? `WRITING A LINE for ${model.name} · Enter sends it` : `TYPING into ${model.name}`
  const line = model.source === 'line' ? ` › ${model.line ?? ''}▏` : ''
  if (!model.isFull) return `${where} · Full window takes the window again · Ctrl+] returns to the board${line}`
  return `${where} · every key goes to it · Ctrl+] returns to the board${line}`
}

/** `top`: the caption row. `screen`: the session's screen. One of them is the module that hears the keys. */
function drawLive(ui: ElementTable, model: LiveModel, on: LiveHandlers, top: RenderElement, screen: RenderElement | null | false) {
  const { Box, Button, Text } = ui
  const button = (key: string, label: string, press: () => Promise<unknown>) => (
    <Box key={`b:${key}`}>
      <Button key={key} label={label} onPress={() => press()} />
      <Text> </Text>
    </Box>
  )
  return (
    <Box flexDirection="column">
      {top}
      <Box>
        {!model.isFull && button('live:full', 'Full window', on.full)}
        {button('live:escape', 'Esc', () => on.send('escape'))}
        {button('live:interrupt', 'Ctrl+C', () => on.send('interrupt'))}
        {button('live:tab', 'Tab', () => on.send('tab'))}
        {button('live:backtab', 'Shift+Tab', () => on.send('backtab'))}
        {button('live:leave', 'Back to the board', on.leave)}
      </Box>
      {screen}
    </Box>
  )
}

/** The terminal: a one-row module for the keys, a cell grid for the screen. */
export function drawLiveTerminal(ui: ElementTable<'terminal'>, model: LiveModel, on: LiveHandlers) {
  const caption = clipText(captionOfLive(model), Math.max(1, model.columns))
  const keys = (
    <ui.Client
      key={LIVE_KEYS}
      module="./mirror-client.tsx"
      props={{ rows: [[{ t: caption, f: AMBER, w: true }]], ...(model.ack ? { ack: model.ack } : {}) }}
      height={1}
      autoFocus
    />
  )
  const screen = model.rows > 0 && <ui.Raster key={LIVE_SCREEN} columns={model.columns} rows={model.rows} cells={model.cells} />
  return drawLive(ui, model, on, keys, screen)
}

/** The desktop: the caption as text, and a module that draws the screen and hears the keys. */
export function drawLiveDesktop(ui: ElementTable<'desktop'>, model: LiveModel, on: LiveHandlers) {
  const { Text } = ui
  const caption = (
    <Text color={AMBER} bold wrap="truncate-end">
      {clipText(captionOfLive(model), Math.max(1, model.columns))}
    </Text>
  )
  const keys = <ui.Client key={LIVE_KEYS} module="./mirror-client.tsx" props={{ rows: model.spans, ...(model.ack ? { ack: model.ack } : {}) }} autoFocus />
  return drawLive(ui, model, on, caption, keys)
}
