---
type: Reference
title: "Pane: a region beside the chat"
description: "How to open a pane with $.ui.open, draw it with a ui.render hook on Pane, read isPlaced and placement, and close or wait on it."
tags: [mods, ui, pane, ui.open]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.299", "2.1.305", "2.1.323", "2.1.333", "2.1.334", "2.1.335"]
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Pane: a region beside the chat

A pane is a framed region that the surface places and your mod draws. Build one whenever a person asks for a panel, sidebar or live view, even if its content is fixed.[^cc-2-1-337-skill] It takes two parts: a call to open it, and a `ui.render` hook to draw it.

```tsx
on('session.start', async ($, e, next) => {
  void $.ui.open({ id: 'stats', title: 'Stats' })
  return next(e)
})

on('ui.render', { component: 'Pane', requestId: 'stats' }, ($, e) => {
  const { Box, Text } = $.ui.resolve(e)
  return <Box flexDirection="column"><Text>Ready</Text></Box>
})
```

The bundled `pane.tsx` example adds a slash command that reopens the pane and an atom the tool-call hook writes.[^cc-2-1-337-examples]

## Opening: `$.ui.open`

`$.ui.open({ id, title })` takes an `id` of 1 to 64 letters, digits, `_` or `-`. Opening an id that is already open only retitles it. Other options:[^cc-2-1-337-types]

- `focus`, `closeOnEscape`, `holdToasts`: together they make a dialog. See [Pane layout and scrolling](/ui/pane-layout.md).
- `rows`, `columns`: the size wanted. `backgroundColor`: what is painted under the body.
- `placement`: `"widget"` asks for the desktop's small form; `"full"` asks for the whole window.
- `wait: true`: resolve only when the pane closes, with the `value` passed to `$.ui.close`.

## isPlaced

The call resolves `{ isPlaced: true }` once a surface draws the pane, or `{ isPlaced: false, reason }`. A pane the person asked for is placed at any width. One opened unasked waits undrawn until the terminal is 144 columns wide (110 once asked before).[^cc-2-1-337-types] Check the result and say why when it fails:

```ts
const { isPlaced, reason } = await $.ui.open({ id: 'stats', title: 'Stats' })
if (!isPlaced) $.ui.toast(`Stats pane not shown: ${reason}`)
```

`$.ui.panes()` lists your open panes, even after a hot reload.

## placement

The hook reads where it sits from `e.props.placement`:[^cc-2-1-337-types]

| Value | Where |
| --- | --- |
| `dock` | beside the transcript, in the terminal's fullscreen layout from 110 columns |
| `inline` | above the prompt |
| `widget` | the desktop app's minimized form; clicks may not reach it |
| `full` | the whole window, after `placement: "full"` |

Treat any other value as `dock`. Draw a glance for `widget` and the full view otherwise, from the same state.

## Closing

The person closes a pane with its close mark, ctrl+x x, or Esc when it has `closeOnEscape`. Your code calls `$.ui.close({ id, value? })`. Every close raises `ui.close` with `e.origin.kind` of `plugin`, `person` or `unload`.[^cc-2-1-337-reference]

## Pitfalls

- Before 2.1.299, `$.ui.open` could report a pane as placed where no surface drew it, such as VS Code or `claude -p`.[^claude-code-changelog]
- A pane another plugin holds is refused: the open rejects and names it.
- Open a pane unasked only where it would be a sidebar: check `e.viewport.isFullscreen` or `command.run`'s `presentation`.[^cc-2-1-337-reference]
- A docked pane stays within 45% of the terminal's width since 2.1.305. `placement: "full"` arrived in 2.1.334 and `wait` in 2.1.333.[^claude-code-changelog]
- A `placement: "full"` pane could dock after a long wait until 2.1.335.[^claude-code-changelog]
- `e.props.isPromptCovered` (since 2.1.323) is true while a dialog or a field takes keys the prompt would get.

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "From the ask to the shape".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.open`, `ui.panes` and `RenderPropsOf['Pane']`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-examples]: Claude Code 2.1.337, examples/pane.tsx.
[^claude-code-changelog]: Claude Code changelog, 2.1.299, 2.1.305, 2.1.323, 2.1.333, 2.1.334 and 2.1.335.
