// A surface module: the live mirror for a surface that has no cell grid, and
// the key catcher of the full-window view. It draws rows of coloured text, and
// posts each key pressed on it to the plugin, which forwards the key to the
// mirrored session. It holds no screen of its own: every frame arrives as new
// props.
//
// A post reaches the plugin at most once a frame, and a later post replaces
// one not yet delivered. So the keys are numbered, and every post carries all
// the keys the plugin has not yet acknowledged (`ack` in the props): a burst
// of keys in one frame is delivered whole by the last post, and the plugin
// skips any key it took before by its number. A key is held about a second
// at most: posts go out every frame, so by then one carrying it has arrived.
//
// Ctrl+] is posted like any other key: the plugin takes it as "stop typing"
// and sends nothing to the session. Escape never arrives here (it returns the
// focus), so Ctrl+] is the one key that leaves typing on this surface.

import type { ClientModule, ClientSurface } from 'claude-code'

type Span = { t: string; f?: string; b?: string; w?: true; i?: true; u?: true }
type Props = { rows: Span[][]; ack?: { id: string; n: number } }
type Queued = { n: number; key: string; ctrl?: true; shift?: true; meta?: true }

/** The most keys held for a post. Past it the oldest go: they were posted many frames ago. */
const HELD = 2000

/** How often held keys are aged, and after how many ticks one is dropped. */
const TICK_MS = 250
const KEEP_TICKS = 4

type Keys = { id: string; next: number; queue: (Queued & { t: number })[]; tick: number }

// One count per instance, kept by its surface object, which stays the same for the instance's life.
const counts = new WeakMap<object, Keys>()
let instances = 0

function keysOf(surface: ClientSurface): Keys {
  let keys = counts.get(surface)
  if (!keys) {
    instances += 1
    const made: Keys = { id: `k${instances}-${Math.floor(Math.random() * 1e9).toString(36)}`, next: 1, queue: [], tick: 0 }
    counts.set(surface, made)
    surface.every(TICK_MS, () => {
      made.tick += 1
      if (made.queue.length > 0) made.queue = made.queue.filter(item => made.tick - item.t < KEEP_TICKS)
    })
    keys = made
  }
  return keys
}

const Mirror: ClientModule<Props> = (props, surface) => {
  const { Box, Text } = surface.elements
  const keys = keysOf(surface)
  // What the plugin has taken is not posted again.
  const ack = props.ack
  if (ack && ack.id === keys.id) keys.queue = keys.queue.filter(item => item.n > ack.n)
  // One listener; setting it again replaces it.
  surface.onKey(event => {
    keys.queue.push({ n: keys.next++, t: keys.tick, key: event.key, ...(event.ctrl ? { ctrl: true } : {}), ...(event.shift ? { shift: true } : {}), ...(event.meta ? { meta: true } : {}) })
    if (keys.queue.length > HELD) keys.queue = keys.queue.slice(-HELD)
    surface.post({ id: keys.id, keys: keys.queue.map(({ t: _t, ...item }) => item) })
  })

  return (
    <Box flexDirection="column">
      {props.rows.map(row => (
        <Text mono wrap="clip">
          {row.length === 0 ? ' ' : null}
          {row.map(span => (
            <Text color={span.f} backgroundColor={span.b} bold={span.w} italic={span.i} underline={span.u}>
              {span.t}
            </Text>
          ))}
        </Text>
      ))}
    </Box>
  )
}

export default Mirror
