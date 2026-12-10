---
type: Reference
title: "AbovePrompt and AbovePromptList: the band above the prompt"
description: "How a mod draws its own row in the band above the prompt, yields to surveys, and how AbovePromptList hides, orders or wraps the rows."
tags: [mods, ui, band, AbovePrompt, AbovePromptList]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.289", "2.1.330"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# AbovePrompt and AbovePromptList: the band above the prompt

The band is the strip directly above the prompt input. Each plugin gets one row of it. Hook `AbovePrompt` to draw your row, and return `next(e)` to draw none. Hook `AbovePromptList` only to hide, reorder or wrap the rows.[^cc-2-1-337-reference]

## Drawing your row

The engine asks `AbovePrompt` once for each plugin that hooks it, and `e.plugin` names that plugin. Another mod's answer, or its broken tree, never blanks your row.[^cc-2-1-337-types]

```tsx
on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
  const count = await read($, failures)
  if (e.props.hasSurvey || count === 0) return next(e)
  const { Box, Text, Button } = $.ui.resolve(e)
  return (
    <Box>
      <Text color="red">{count} checks failed </Text>
      <Button key="clear" label="Clear" onPress={() => update($, failures, () => 0)} />
    </Box>
  )
})
```

The bundled `band.tsx` example shows the last turn's time and tool count with a Hide button, and toasts when a turn passes two minutes.[^cc-2-1-337-examples]

## Props to read

| Prop | Meaning |
| --- | --- |
| `hasSurvey` | A survey holds the band. Yield to it with `next(e)`. |
| `isCollapsed` | The person folded the band. Your tree still returns, but nothing shows. |
| `isWorking` | A model turn is running. |
| `maxRows` | Rows the band may take. A taller tree scrolls in a window of `scroll.bodyRows`. |
| `bodyColumns` | Cells for your tree, less the five the engine keeps for its `[-]`. Size to this. |
| `view` | Which transcript is on screen: the main one or an agent's. |

In fullscreen the band's slot is capped at half the terminal's rows, prompt included.[^cc-2-1-337-types]

## AbovePromptList

`AbovePromptList` fires once the rows have settled. `e.props.rows` holds one row per plugin that drew one. A hook can:[^cc-2-1-337-types]

- pass `next({ ...e, props: { ...e.props, rows: kept } })` with some rows left out or reordered;
- wrap the band by answering a tree around `await next(e)`.

It may only use rows it was handed, each no more than once and unchanged. A changed or repeated row fails the hook. To fail closed, answer no rows in the hook's `.catch`.

## Pitfalls

- Hotkeys in the band work only for Buttons wholly inside the visible window, never one scrolled out of view.[^cc-2-1-337-types]
- Rows past the band's limits draw nothing. The limits count across all rows, kept from the top.
- `claude plugin validate` wrongly warned that band hooks never run in VS Code until 2.1.330.[^claude-code-changelog]
- Since 2.1.289, a failed band names the mod and says nothing was drawn.[^claude-code-changelog]

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `RenderPropsOf['AbovePrompt']` and `['AbovePromptList']`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-examples]: Claude Code 2.1.337, examples/band.tsx.
[^claude-code-changelog]: Claude Code changelog, 2.1.289 and 2.1.330.
