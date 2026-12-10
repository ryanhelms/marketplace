---
type: Reference
title: "ContextMenu: rows in the desktop right-click menu"
description: "How a mod adds rows to the desktop app's right-click menu with Button and Link, reading what the pointer was on from e.props."
tags: [mods, ui, ContextMenu, desktop]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# ContextMenu: rows in the desktop right-click menu

When the person right-clicks in the desktop app's transcript, the app asks each plugin's `ContextMenu` hook for rows to add. Answer a `Button` per row, or a `Link` to an `https:` address. Answer `next(e)` to add none. Only the desktop surface raises it.[^cc-2-1-337-types]

## What the pointer was on

`e.props` has a field for each thing under the pointer, and each is absent when it was on none:[^cc-2-1-337-types]

| Prop | Holds |
| --- | --- |
| `row` | The transcript row: its `component` and `requestId`. |
| `link` | `href`, and the visible `text` when the surface sends it. |
| `selection` | The selected text. Absent in a cloud session. |
| `code` | `text` and `isBlock`: a whole fenced block, or code inside a line. |

A matcher that names one runs only when it is present, so `{ component: 'ContextMenu', props: { link: { href: /^https:\/\/example\.com\// } } }` runs only on matching links. `e.requestId` names the menu, not the row: read `e.props.row` for that.

## How rows are made

- Each `Button` becomes a row. Its `label` or text is the row's label, and a dim `Text` inside it is a second line under the label. `onPress` runs when the person picks it.
- Each `Link` to an `https:` address becomes a one-line row that opens on the person's computer.
- The rest of the tree is ignored. The app keeps its own rows and chooses where yours go and how many show.[^cc-2-1-337-types]

```tsx
on('ui.render', { component: 'ContextMenu' }, ($, e, next) => {
  const text = e.props.selection?.text
  if (text === undefined) return next(e)
  const { Button, Text } = $.ui.resolve(e)
  return (
    <Button key="ask" onPress={() => $.prompt.fill({ text: `Explain: ${text}`, mode: 'insert' })}>
      Ask about this <Text dimColor>Puts the selection in your message</Text>
    </Button>
  )
})
```

The bundled `menu.tsx` example offers "Start a fix" and a comment link on GitHub issue links, and a quote action on selected text. `menu.test.tsx` shows how to test it.[^cc-2-1-337-examples]

## Pitfalls

- Decide fast. A surface may show the menu before a slow answer comes back, and then that menu lacks those rows.[^cc-2-1-337-reference]
- All hooks from one plugin run in a single chain. Build every row that plugin adds in one hook, or wrap them around `await next(e)`.
- The last answer for the same props is kept until a `$.state` value it read changes or `$.ui.invalidate()` runs.
- A part too large is dropped: text past 64 KB, or an address too long for a `Link`.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `RenderPropsOf['ContextMenu']`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-examples]: Claude Code 2.1.337, examples/menu.tsx and menu.test.tsx.
