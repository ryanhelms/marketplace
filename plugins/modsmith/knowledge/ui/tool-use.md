---
type: Technique
title: "ToolUse: drawing on a tool call's row"
description: "How to add something on or under a tool call's row while keeping the engine's row with await next(e), and how mobile apps draw it as a line or a card."
tags: [mods, ui, ToolUse, tool-row, mobile]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
---

# ToolUse: drawing on a tool call's row

Hook `{ component: 'ToolUse' }` to add a note, badge or detail to a tool call's row. Put `await next(e)` inside your tree so the engine's own row still draws. Leaving it out replaces the row entirely.[^cc-2-1-337-skill]

```tsx
on('ui.render', { component: 'ToolUse', props: { tool: 'Bash' } }, async ($, e, next) => {
  const row = await next(e)
  if (e.props.isRunning) return row
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box flexDirection="column">
      {row}
      <Text dimColor>{e.props.isErrored ? 'failed' : 'ok'}</Text>
    </Box>
  )
})
```

The matcher can narrow on `props: { tool }`. `e.requestId` is the call's `tool_use_id`, the same id `tool.call` saw, so you can look up what your `tool.call` hook stored for it.[^cc-2-1-337-types]

## Props to read

| Prop | Meaning |
| --- | --- |
| `tool` | Which tool the row draws: `Bash`, `Read`, a plugin's tool. |
| `input` | The call's input, as the model sent it. |
| `isRunning` | True while the call runs. |
| `isErrored` | True when it ended in an error, a refusal included. |
| `isInterrupted` | True when Esc or `$.turn.abort` cut it. |
| `isExpanded` | True in the full view (ctrl+o, `--verbose`, an unfolded group). |
| `output` | The stored result once resolved; `undefined` while running. |
| `onScreen` | Which of its rows the viewport shows, or `null` off screen. |

These are read-only facts of the call. A rewrite through `next({ ...e, props })` must keep `onScreen` as received.[^cc-2-1-337-types]

## Compact rows and ctrl+o

A hook that draws a compact row of its own should return `next(e)` while `e.props.isExpanded` is true, so the full view still shows everything.[^cc-2-1-337-types]

## Mobile: a quiet line or a card

On mobile, a tree that keeps the row shows as one quiet line under that row, and the rest opens on a tap. Plain `Text` therefore suits a small status. To ask for a card under the row, put `borderStyle` or `backgroundColor` on the `Box` that holds both the row and your content.[^cc-2-1-337-types]

```tsx
<Box borderStyle="round" flexDirection="column">{row}<Text>3 files changed</Text></Box>
```

## Pitfalls

- A run of reads and searches folds into one `ToolGroup` line. Its calls become `ToolUse` rows only when the group is unfolded, or in the fullscreen ctrl+o view.[^cc-2-1-337-types]
- Rewriting `input` with a field left `undefined` can make the row throw while drawn. The engine then draws its own row there and logs it.[^cc-2-1-337-reference]
- The result block under a standalone row is a separate site, `ToolResult`. See [Render components](/ui/render-components.md).

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "From the ask to the shape".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `RenderPropsOf['ToolUse']`, `['ToolGroup']` and `Elements['mobile']`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
