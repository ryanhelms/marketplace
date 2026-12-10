import type { ElementTable } from 'claude-code'

export type OfferHandlers = { take: () => Promise<unknown>; decline: () => Promise<unknown> }

/** The row that offers this session the coordinator role of its scope. The same on every surface. */
export function drawOffer(ui: ElementTable, scopeName: string, on: OfferHandlers) {
  const { Box, Button, Text } = ui

  return (
    <Box>
      <Text>No session coordinates {scopeName}. Should this one? </Text>
      <Button key="take" label="Take the role" variant="primary" onPress={() => on.take()} />
      <Text> </Text>
      <Button key="decline" label="Not now" role="dismiss" onPress={() => on.decline()} />
    </Box>
  )
}
