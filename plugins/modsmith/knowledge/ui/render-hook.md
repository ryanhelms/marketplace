---
type: Reference
title: "The ui.render hook"
description: "How a ui.render hook reads one component instance and answers with a tree of its own, a rewrite, or the engine's drawing, and what happens when its tree is refused."
tags: [mods, ui, ui.render, drawing]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.289", "2.1.299", "2.1.333"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# The ui.render hook

Every drawing a mod makes goes through one event, `ui.render`. The engine raises it once per component instance it is about to draw, and your hook answers what goes there. Use it for panes, the band above the prompt, tool rows, menus, backdrops and every other site in [Render components](/ui/render-components.md).[^cc-2-1-337-reference]

## What the hook reads

A hook is `($, e, next)`, like every other hook.[^cc-2-1-337-skill] On `ui.render`, `e` carries:

| Field | Meaning |
| --- | --- |
| `e.component` | Which site: `Pane`, `AbovePrompt`, `ToolUse`, `ContextMenu`, and so on. |
| `e.surface` | Where it is drawn: `terminal`, `desktop`, `vscode` or `mobile`. |
| `e.requestId` | Which instance: a pane's id, a tool call's `tool_use_id`, a message id. |
| `e.props` | The site's plain-data props, typed per component in `RenderPropsOf`. |
| `e.viewport` | When measured, the size in character cells (`columns`, `rows`) and `isFullscreen`. |

Name the site in the matcher so the hook runs only there: `on('ui.render', { component: 'Pane', requestId: 'stats' }, hook)`.[^cc-2-1-337-types]

## Three ways to answer

1. **Return a tree** built from `$.ui.resolve(e)`. It draws in place of the engine's own. See [Elements by surface](/ui/elements-by-surface.md).
2. **Return `next({ ...e, props })`** to change the props and let the engine (or the plugins beneath) draw.
3. **Return `next(e)`** to leave the site alone. A band or menu hook does this when it has nothing to add.

You can also place `await next(e)` inside your own tree to wrap the engine's drawing, as a [ToolUse](/ui/tool-use.md) hook does to keep the row.[^cc-2-1-337-reference]

```tsx
on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
  if (e.props.hasSurvey) return next(e)
  const { Box, Text } = $.ui.resolve(e)
  return <Box><Text dimColor>Build: green</Text></Box>
})
```

## When it redraws

- A change of width re-runs every hooked site once the resize settles. A change of height alone does not.
- A `$.state` value read while drawing subscribes the instance, so a later write redraws exactly those readers.
- `$.ui.invalidate('ui.render')` asks for a redraw when the hook draws from something else. It is capped at about ten a second.[^cc-2-1-337-types]

A render hook never writes state. Write from a press handler or another event.[^cc-2-1-337-reference]

## When a tree is refused

A tree that fails validation counts as a failed hook. Examples are an element that surface does not have, a prop the element does not accept, or a child where no child is allowed. The engine skips that hook alone, asks its `.catch`, and lets the next handler draw. Every other plugin's part still draws.[^cc-2-1-337-reference] While the folder hot-reloads, the transcript shows one dim line, beginning `ui.render hook skipped: returned the wrong shape`.[^cc-2-1-337-skill] Otherwise only `claude --debug` shows it.

## Pitfalls

- A tree that validates but throws while drawn now costs only that site: the engine draws its own there. Before 2.1.289 it could end the session.[^claude-code-changelog]
- Since 2.1.299, `claude plugin test` gives each root `Box` or `Text` a `part: { plugin }` field, so exact-tree assertions must include it.[^claude-code-changelog]
- Answer fast. Since 2.1.333 a hook that answers within about 100 ms draws with no blank rows or flashes.[^claude-code-changelog]
- Keep state in `$.state`, not module variables: a hot reload resets the module.
- Text past 100,000 characters in one tree is cut with a note saying how much was left out.[^cc-2-1-337-reference]

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "A mod in one paragraph" and "Checking it".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `RenderInput`, `RenderPropsOf`, `ui.invalidate`.
[^claude-code-changelog]: Claude Code changelog, entries 2.1.289, 2.1.299 and 2.1.333.
