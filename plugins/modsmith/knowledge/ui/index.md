# Drawing

How a mod draws: the `ui.render` hook, its components, the elements each surface offers, input, status lines and toasts.

## The render hook

- [The ui.render hook](/ui/render-hook.md) - what a render hook reads, the three ways it answers, and what happens when a tree is refused.
- [Render components: every site a mod can draw](/ui/render-components.md) - a catalog of every component `ui.render` raises and where.
- [Elements by surface](/ui/elements-by-surface.md) - which elements each surface hands out and how the same tree draws on each.

## Components a mod owns

- [Pane: a region beside the chat](/ui/pane.md) - `$.ui.open`, `isPlaced`, `placement` and closing.
- [Pane layout and scrolling](/ui/pane-layout.md) - sizing to the body, `overflowY="scroll"` and dialog panes.
- [AbovePrompt and AbovePromptList: the band above the prompt](/ui/above-prompt.md) - one row per plugin, and hiding or ordering rows.
- [ToolUse: drawing on a tool call's row](/ui/tool-use.md) - keeping the row with `next`, and mobile cards.
- [ContextMenu: rows in the desktop right-click menu](/ui/context-menu.md) - Button and Link rows for what was clicked.

## Elements

- [Box and Text: layout and words](/ui/box-and-text.md) - flex layout, spacing, borders, color and text fitting.
- [Button and Link: things to press](/ui/buttons-and-links.md) - keys, hotkeys, variants, actions and children.
- [Picture cards: a Button holding Box and Image](/ui/picture-cards.md) - one pressable card with a picture.
- [Input, Select and lists](/ui/fields-and-lists.md) - text fields, pickers and lists of Buttons.
- [Image, Raster, Svg, Progress, Markdown and Code](/ui/media-elements.md) - pictures, cell grids, vectors, progress and formatted text.

## Input and messages

- [Input events: presses, typed text, picks and focus](/ui/input-events.md) - `ui.press`, `ui.input`, `ui.select` and `ui.focus`.
- [Key chords with ui.key](/ui/ui-key.md) - taking, passing or remapping keys in the terminal.
- [Status line and toasts](/ui/status-and-toast.md) - `$.ui.status`, `$.ui.toast` and the `StatusLine` site.

## Patterns from Anthropic's plugins

- [Pattern: a pane, a band fallback and a sign-off dialog (code-modernization)](/ui/pattern-multi-view-pane.md) - opening only as a sidebar, a band to bring the pane back, and a dialog pane.
- [Pattern: a live view of long work (claude-security)](/ui/pattern-live-view.md) - a blitted Raster, an Svg elsewhere, and a band when the pane closes.
