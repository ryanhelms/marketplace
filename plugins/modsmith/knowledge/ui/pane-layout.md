---
type: Technique
title: "Pane layout and scrolling"
description: "How to size a pane's tree to its body, keep a header fixed with overflowY scroll, and open a pane that behaves as a dialog."
tags: [mods, ui, pane, layout, scroll, dialog]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.289", "2.1.290", "2.1.337"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Pane layout and scrolling

Size a pane's tree to `e.props.bodyColumns` and `e.props.scroll.bodyRows`, not to the viewport. Give one `Box` `overflowY="scroll"` to keep a header in place while the rest scrolls. This concept builds on [Pane](/ui/pane.md).

## The body's size

- `e.props.bodyColumns` is the cells across the body, inside the frame. No cell of it lies under the engine's close mark. It is narrower than the viewport while the pane is docked.[^cc-2-1-337-reference]
- `e.props.scroll.bodyRows` is the room's rows: the most the frame may take, less the engine's own rows. It is not the rows showing. Inline, the frame fits the tree.[^cc-2-1-337-types]
- A width change re-runs the hook once the resize settles, so a tree sized to `bodyColumns` stays right.

## A fixed header with a scrolling list

Give exactly one `Box` `overflowY="scroll"`. It fills whatever rows the rest of the tree does not use. The wheel, the scroll keys and `$.ui.scroll` scroll its contents.[^cc-2-1-337-reference]

```tsx
return (
  <Box flexDirection="column">
    <Text bold>Open issues: {issues.length}</Text>
    <Box overflowY="scroll" flexDirection="column">
      {issues.map(issue => <Text>{issue.title}</Text>)}
    </Box>
  </Box>
)
```

To keep a table's rows aligned, wrap one `Text` per row in a `Box` with `overflowX="scroll"`. See [Elements by surface](/ui/elements-by-surface.md) for how each surface treats it.

## A pane as a dialog

Open with `focus: true`, `closeOnEscape: true` and `holdToasts: true`. The pane then receives key presses. Tab and the arrow keys move between its buttons, Esc closes it, and toasts are held until it closes.[^cc-2-1-337-reference] Add `rows` to open it inline as tall as its content needs, so a short dialog shows whole.

```ts
await $.ui.open({ id: 'confirm', title: 'Confirm', focus: true, closeOnEscape: true, holdToasts: true, rows: 9 })
```

Combine it with `wait: true` to get the answer back: `$.ui.close({ id, value })` in a button's handler resolves the waiting call with that `value`.

## Pitfalls

- Leave `holdToasts` off a pane that stays open, or every plugin's toasts wait until it closes.
- A tree that changes height at every drawing used to redraw without end; 2.1.290 fixed that, but keep heights steady.[^claude-code-changelog]
- Right-aligned content drew under the close mark before 2.1.289. Size to `bodyColumns` anyway.[^claude-code-changelog]
- `overflowY="scroll"` on a pane arrived in 2.1.337, as did tabs that keep their scroll place and a `+5 more` count for tabs that don't fit.[^claude-code-changelog]
- A `Box` that scrolls may not sit inside a `Button`.[^cc-2-1-337-reference]

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `RenderPropsOf['Pane']`, `SiteScroll`.
[^claude-code-changelog]: Claude Code changelog, 2.1.289, 2.1.290 and 2.1.337.
