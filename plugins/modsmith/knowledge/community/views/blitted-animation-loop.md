---
type: Pattern
title: "Pattern: animating a Raster with $.ui.blit"
description: "Draw a Raster once in a render hook, remember its site, then repaint its cells with $.ui.blit on a timer and forget the site on the first deny, as fm and lot-map do."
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
  - id: community-fm
    resource: https://github.com/kunchenguid/firstmate
  - id: community-lot-map
    resource: https://github.com/alexeyw/lot-map
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: animating a Raster with $.ui.blit

A redraw runs the whole render hook again. For animation that is too slow. `$.ui.blit` repaints the cells of a mounted `Raster` your own hook drew, with no redraw. It works on the terminal only.[^cc-2-1-337-types]

## How it works

1. In the render hook, draw a `Raster` with a fixed `key`, `columns` and `rows`.
2. Remember the site: the hook's `e.requestId` and the size it drew. Keep it in a module map.
3. On each frame, call `$.ui.blit({ requestId, key, cells, columns, rows })` with the same size.
4. If the answer has `deny`, the Raster is gone (closed, resized or replaced). Forget the site and stop until the next render puts it back.

## How the mods differ

- **fm** replaces the working `Spinner` row with a small boat on the terminal. A single `$.clock.every` timer advances the sprite and blits every remembered site. A site leaves the map when a blit is denied, or when a non-terminal surface renders that row.[^community-fm]
- **lot-map** draws a braille map in its pane. It does not tick at a fixed rate. After each frame it works out when the scene will next look different and schedules one `$.clock.after` for then, less the time the frame took. When nothing moves, no timer runs.[^community-lot-map]

## Limits

- Blits fold to the next frame: up to 120 a second taken, about sixty shown.[^cc-2-1-337-types]
- The size must match the mounted Raster. A size change needs a redraw.
- On other surfaces, draw a still picture or text instead. See [per-surface fallbacks](/community/views/per-surface-fallbacks.md).
- lot-map also reads the wording of a deny to tell when a terminal shows no pictures. That wording is not promised by the types; treat that check as fragile.

## Builds on

- [Image, Raster, Svg and friends](/ui/media-elements.md)
- [Pattern: a live view of long work](/ui/pattern-live-view.md)
- [Clock](/api/clock.md)

[^community-fm]: firstmate at c573a705, `.claude/mods/firstmate-calm/hooks/register.ts`, read 2026-12-09.
[^community-lot-map]: lot-map at 55768fe6, `hooks/terminal.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.blit`, `UiBlitArgs`, `Raster`.
