---
type: Reference
title: "ui.render (event shape)"
description: "The input and result of the ui.render event in brief: which fields e carries, what next(e) resolves to, and when the event fires again."
tags: [mods, events, ui, render]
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
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
---

# ui.render (event shape)

`ui.render` fires when the engine is about to draw a component. One event covers every component that has a render site: panes, the band above the prompt, tool rows, messages, the spinner and more[^cc-2-1-337-types]. This page gives only the event's shape. How to build trees, the elements per surface and their limits belong to [Drawing](/ui/index.md).

## Input

`e` is a union keyed by `component` and `surface`[^cc-2-1-337-types][^cc-2-1-337-reference]:

| Field | Meaning |
| --- | --- |
| `component` | Which component: `Pane`, `AbovePrompt`, `ToolUse`, `ContextMenu`, `AssistantMessage`, `Spinner` and others; the usual matcher key |
| `surface` | `terminal`, `desktop`, `vscode` or `mobile`. A drawing fact, not a trust signal |
| `requestId` | Identifies the instance. A tool row or dialog uses its tool_use_id, a message its message id, a spinner its agent id, and a `Pane` the pane's id |
| `plugin` | Whose drawing it is, for a pane, a band row and similar; a default matcher key |
| `props` | The component's plain-data props |
| `viewport` | `columns` and `rows` in character cells, when the surface has measured |

A hook that leaves `plugin` out of its matcher hears only its own plugin's drawings at sites that carry one; `{ plugin: '*' }` hears all[^cc-2-1-337-types].

## Result

`next(e)` resolves to the drawing beneath: the engine's own node, or another plugin's tree. A hook may return it as is, wrap it, draw its own tree, or rewrite `props` on the way down[^cc-2-1-337-types]. Elements come from the surface's own table: `const { Box, Text } = $.ui.resolve(e)`[^cc-2-1-337-skill].

```ts
on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
  const { Box, Text } = $.ui.resolve(e)
  return <Box flexDirection="column">{await next(e)}<Text dimColor>checked</Text></Box>
})
```

## When it fires again

- Once per input value (props, viewport width), plugin load, or `$.ui.invalidate('ui.render')`. A repaint reuses the last answer[^cc-2-1-337-types].
- When a `$.state` value the hook read while drawing is written. No invalidate is needed. See [Atoms and redraws](/state/atoms.md).
- A change of width re-runs every hooked site; a change of height alone does not[^cc-2-1-337-reference].

## Failure

An invalid tree, or one that throws while drawn, is skipped alone; the engine draws its own and the session goes on[^cc-2-1-337-types]. A hook whose `$` calls hold it past 30 seconds in all is skipped[^cc-2-1-337-types].

## Pitfalls

- A render hook never writes: `$.state.set` while drawing is refused. Write from a handler or another event[^cc-2-1-337-reference].
- Key nothing on `surface` for policy; a remote client declares it[^cc-2-1-337-types].

Related: [Every event](/events/overview.md), [Drawing](/ui/index.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
