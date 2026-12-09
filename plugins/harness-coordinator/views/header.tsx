import type { ElementTable } from 'claude-code'

import type { QueueRow, Tally } from '../lib/views'
import { AMBER, BLUE, BROWN, RED } from './look'
import { drawProvider } from './provider' // provider part

export type HeaderModel = {
  tally: Tally
  /** The first sessions that need the person, the longest wait first. */
  queue: QueueRow[]
  /** How many need the person in all. */
  needing: number
  /** The scope this session coordinates, when it is a coordinator. */
  coordinates?: string
}

export type HeaderHandlers = {
  board: () => Promise<unknown>
  /** Open the board on the next session that needs the person. */
  next: () => Promise<unknown>
  goTo: (row: QueueRow) => Promise<unknown>
}

/**
 * The header: the fleet at a glance, who needs the person, and the two ways
 * into the board. One drawing for every surface; only where it sits differs.
 */
export function drawHeader(ui: ElementTable, model: HeaderModel, on: HeaderHandlers) {
  const { Box, Button, Text } = ui
  const { tally } = model

  return (
    <Box flexWrap="wrap">
      {model.coordinates && (
        <Text color={BROWN} bold>
          ◉ Coordinator of {model.coordinates} │{' '}
        </Text>
      )}
      <Text bold>Agents</Text>
      {tally.waiting > 0 && <Text color={AMBER}> ◆{tally.waiting}</Text>}
      {tally.stalled > 0 && <Text color={RED}> ▲{tally.stalled}</Text>}
      {tally.working > 0 && <Text color={BLUE}> ●{tally.working}</Text>}
      <Text dimColor> ○{tally.idle + tally.unknown} │ </Text>
      {model.queue.map(row => (
        <Box key={`header:row:${row.key}`}>
          <Button key={`header:queue:${row.key}`} plain onPress={() => on.goTo(row)}>
            <Text color={row.reason === 'stalled' ? RED : AMBER}>{row.reason === 'stalled' ? '▲' : '◆'} </Text>
            {drawProvider(ui, row.provider, `header:${row.key}`) /* provider part */}
            <Text>{row.name.length > 28 ? `${row.name.slice(0, 27)}…` : row.name}</Text>
            <Text dimColor> {row.age}</Text>
          </Button>
          <Text dimColor> · </Text>
        </Box>
      ))}
      {model.needing > model.queue.length && <Text dimColor>and {model.needing - model.queue.length} more │ </Text>}
      {model.needing === 0 && <Text dimColor>nothing needs you │ </Text>}
      <Button key="header:board" label="board" onPress={() => on.board()} />
      <Text> </Text>
      <Button key="header:next" label="next" onPress={() => on.next()} />
    </Box>
  )
}

// ---- board part (wave 4): the count beside the prompt ----

/** The "N need you" mark beside the prompt. Drawn only when at least one session needs the person. */
export type NeedModel = { count: number }

export type NeedHandlers = {
  /** Open the board on the first session that needs the person. A press on the mark posts it. */
  open: () => Promise<unknown>
}

/** What the mark says: a mark and words, so it reads without colour. */
export function needText(count: number): string {
  return `◆ ${count} need${count === 1 ? 's' : ''} you`
}

/**
 * The mark itself. The site beside the prompt holds only Box, Text and a Client, so the mark is a
 * Client whose surface module posts a press; the handler runs from the plugin's `ui.message` hook.
 */
export function drawNeed(ui: ElementTable<'terminal'> | ElementTable<'desktop'>, model: NeedModel, _on: NeedHandlers) {
  const text = needText(model.count)
  return <ui.Client key="need:open" module="./need-client.tsx" props={{ text, color: AMBER }} width={text.length} height={1} />
}
// ---- end of the board part's block ----
