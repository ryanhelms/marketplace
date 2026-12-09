// A surface module: the "N need you" mark beside the prompt. The site beside the
// prompt takes no Button, only Box, Text and a Client, so this module draws the
// mark and posts a press to the plugin, which opens the board on the first
// session that needs the person. It holds no state: the count arrives as props.

import type { ClientModule } from 'claude-code'

type Props = { text: string; color: string }

const Need: ClientModule<Props> = (props, surface) => {
  const { Text } = surface.elements
  // One listener each; setting one again replaces it.
  surface.onPointer(event => {
    if (event.type === 'down' && (event.button ?? 'left') === 'left') surface.post({ open: 'need' })
  })
  surface.onKey(event => {
    if (event.key === 'return' || event.key === 'space') surface.post({ open: 'need' })
  })
  return (
    <Text color={props.color} bold wrap="clip">
      {props.text}
    </Text>
  )
}

export default Need
