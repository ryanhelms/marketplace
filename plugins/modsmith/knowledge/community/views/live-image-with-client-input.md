---
type: Pattern
title: "Pattern: a live picture with a Client layer for input"
description: "A terminal pane that shows frames from an outside program as an Image swapped with $.ui.blit, with a Client module laid over it to catch keys, pointer and size, as terminal-browser does; lot-map swaps a keyed Image the same way."
tags: [mods, community, views, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-lot-map
    resource: https://github.com/alexeyw/lot-map
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a live picture with a Client layer for input

terminal-browser puts a real web browser in a terminal pane. A helper process renders pages into shared memory. The mod shows each frame as an `Image` and lays a `Client` over it, so the person can click and type into the page.[^community-terminal-browser]

## How it works

1. **The pane.** The `Pane` hook draws a Box of the pane's size. Inside it: an `Image` with a fixed key and an `shm` source, and on top, in an absolute Box, a `Client` whose `module` is a small surface file.[^cc-2-1-337-types]
2. **New frames.** A loop asks the helper for its state. When a frame has a new generation and fits the mounted size, it calls `$.ui.blit` with `key` and the new `source`. No redraw happens.
3. **Size changes.** If the frame no longer fits, the loop invalidates instead, so the hook lays out a new Image.
4. **Input.** The surface module listens with `onKey` and `onPointer`, batches events on its own `every` timer, and sends them with `post`. The hooks module hears them as `ui.message` and forwards them to the helper. The module also posts its cell size when it changes.
5. **Wheel.** A `ui.scroll` hook on the pane turns wheel ticks into scroll events for the page.
6. **Close.** A `ui.close` hook tells the helper to close the page.

## The same swap, simpler

lot-map draws its map as a keyed `Image` in terminals that show pictures, then swaps the source with `$.ui.blit` for each new frame.[^community-lot-map]

## Limits

- `$.ui.blit` and this pane are terminal only. terminal-browser registers its command only when `$.session.surfaces()` includes `terminal`, and draws an empty Box elsewhere.
- Count denies. terminal-browser logs once after several denies in a row and redraws at most once per interval, so a broken terminal does not flood the transcript.
- terminal-browser also adds its own `browser` noun with an `engine.create` hook and serves `browser.open` and `browser.close` itself. Those names are not in the documented API; the view technique does not need them.

## Builds on

- [Image, Raster, Svg and friends](/ui/media-elements.md)
- [Input events](/ui/input-events.md)
- [Pane layout and scrolling](/ui/pane-layout.md)

[^community-terminal-browser]: terminal-browser at 866db6bf, `claude-code-plugin/hooks/register.tsx` and `claude-code-plugin/hooks/surface.tsx`, read 2026-12-09.
[^community-lot-map]: lot-map at 55768fe6, `hooks/terminal.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.blit`, `Image` `shm` source, `ClientProps`, `ClientSurface`, `ui.message`, `ui.scroll`.
