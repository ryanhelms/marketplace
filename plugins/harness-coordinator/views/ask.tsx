import type { ElementTable } from 'claude-code'

import { BAND_MAX, type Held } from '../lib/hands'
import { AMBER } from './look'

export type AskHandlers = { reply: (value: string) => Promise<unknown> }

/**
 * A request a watched session holds, in the band above its prompt: the person
 * there can answer it, or hand it to the engine's usual dialog. The same on
 * every surface.
 */
export function drawAsk(ui: ElementTable, asked: Held, on: AskHandlers) {
  const { Box, Button, Text } = ui
  const isCut = asked.detail.length > BAND_MAX
  const detail = isCut ? `${asked.detail.slice(0, BAND_MAX - 1)}…` : asked.detail
  // What is cut here cannot be allowed here, and a question cut here cannot be answered here:
  // the usual dialog shows all of it, and so does the board.
  const options = !isCut ? asked.options : asked.kind === 'permission' ? asked.options.filter(option => option !== 'allow') : []

  return (
    <Box flexDirection="column">
      <Text>
        <Text color={AMBER} bold>
          ◆ {asked.kind === 'permission' ? `Allow ${asked.title}?` : asked.title}
        </Text>
        {detail ? ` ${detail}` : ''}
      </Text>
      <Box flexWrap="wrap">
        {options.map((option, index) => (
          <Box key={`ask-box:${index}`}>
            <Button
              key={asked.kind === 'permission' ? `ask:${option}` : `ask:option:${index}`}
              label={asked.kind === 'permission' ? (option === 'allow' ? 'Allow once' : 'Deny') : option}
              onPress={() => on.reply(option)}
            />
            <Text> </Text>
          </Box>
        ))}
        <Button key="ask:fallback" label="Use the usual dialog" onPress={() => on.reply('fallback')} />
        <Text dimColor> · an agent board is watching this session and can answer this too</Text>
      </Box>
    </Box>
  )
}

export type WatchedModel = {
  /** The watching board's session: its name when the scan knows it, else the start of its id. */
  by: string
}
export type WatchedHandlers = { stop: () => Promise<unknown> }

/**
 * The line a watched session shows while a board watches it and nothing is
 * held: the person sitting there sees that prompts and answers can come from
 * elsewhere, and can end it. The same on every surface.
 */
export function drawWatched(ui: ElementTable, model: WatchedModel, on: WatchedHandlers) {
  const { Box, Button, Text } = ui

  return (
    <Box flexWrap="wrap">
      <Text dimColor>An agent board in {model.by} is watching this session: it can send prompts here and answer its requests. </Text>
      <Button key="watched:stop" label="Stop being watched" onPress={() => on.stop()} />
    </Box>
  )
}
