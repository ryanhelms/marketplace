# Views

How community mods draw: live dashboards, bands, panes, animated pictures, transcript rows and questions.

## Keeping a view live

- [Pattern: a dashboard refreshed on a timer](/community/views/timer-refreshed-dashboard.md) - one `$.clock.every`, and `$.ui.invalidate` only on change.
- [Pattern: animating a Raster with $.ui.blit](/community/views/blitted-animation-loop.md) - repaint cells with no redraw, and stop on the first deny.
- [Pattern: a live picture with a Client layer for input](/community/views/live-image-with-client-input.md) - swap an Image's source and catch keys and pointer over it.

## The band above the prompt

- [Pattern: a band row that shares the band](/community/views/band-row-that-shares.md) - yield to surveys, keep other rows, offer Hide.
- [Pattern: a band while the pane is parked](/community/views/parked-pane-band-fallback.md) - one band line until the person's next prompt places the pane.

## Panes

- [Pattern: one command that opens or closes a pane](/community/views/pane-toggle-command.md) - ask `$.ui.panes()`, then close or open.
- [Pattern: acting on a pane's close](/community/views/react-to-pane-close.md) - clean up, remember the person's close, or turn Escape into back.
- [Pattern: a small dialog pane](/community/views/dialog-pane.md) - `focus`, `closeOnEscape`, `holdToasts` and a fixed size.
- [Pattern: a file tree pane](/community/views/file-tree-pane.md) - lazy folders, key selection, `$.ui.scroll` and a debounced refresh.
- [Pattern: layout that follows width and placement](/community/views/layout-follows-placement.md) - wide, stacked or tight; sidebar or strip.

## Rows, surfaces and questions

- [Pattern: quieting or restyling transcript rows](/community/views/quiet-transcript-rows.md) - hide tool rows in a mode, or brand your own.
- [Pattern: a different drawing for each surface](/community/views/per-surface-fallbacks.md) - `e.surface`, `$.session.surfaces()` and `session.attach`.
- [Pattern: short $.ui.ask flows](/community/views/ask-flows.md) - fixed labels, safe default on dismiss.
