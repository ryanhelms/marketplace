---
type: Pattern
title: "Pattern: quieting or restyling transcript rows"
description: "Render hooks on ToolUse, ToolResult and ToolGroup that draw a row as nothing or as a custom header, and pass every other row on with next(e), as fm and multi-core do."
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
  - id: community-multi-core
    resource: https://github.com/greenpolo/cc-multi-cli-plugin
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: quieting or restyling transcript rows

A render hook on a transcript row decides how that row looks. It does not change the transcript file or what the model reads. Two community mods use this to calm the transcript or brand their own rows.

## Hide rows while a mode is on: fm

fm has a Calm mode. While it is on:[^community-fm]

1. Its hooks on `ToolUse`, `ToolResult` and `ToolGroup` return a zero-height Box, so tool rows vanish.
2. Its `UserMessage` and `AssistantMessage` hooks hide only rows it recognises as working notes.
3. Its `Spinner` hook draws an animated boat instead (see [the blit loop](/community/views/blitted-animation-loop.md)).
4. Turning Calm on or off calls `$.ui.invalidate("ui.render")`, so rows already on screen redraw.

When Calm is off, every hook returns `next(e)` and the engine draws as usual.

## Draw your own rows your way: multi-core

multi-core shows the work of outside coding agents as tool rows with a shared name prefix. Its `ToolUse` hook checks `e.props.tool` for that prefix. For its own rows it draws a short header with a coloured dot; for every other tool it returns `next(e)`. Its `ToolResult` hook does the same, and falls back to the engine's own output view by passing a rewritten `props.output` to `next`.[^community-multi-core]

`ToolResult` carries no input, so multi-core keeps each row's input in a module map that every `ToolUse` draw refills.

## Limits

- Filter early. A row hook runs for every row; return `next(e)` for any row that is not yours.
- Hiding tool rows hides what Claude did. Make it a clear opt-in mode, as fm does, never the default.
- The mobile apps draw tool rows as lines or cards. Check `e.surface` before you shape the tree.

## Builds on

- [ToolUse: drawing on a tool call's row](/ui/tool-use.md)
- [Render components](/ui/render-components.md)
- [Message style](/look/theme-style.md)

[^community-fm]: firstmate at c573a705, `.claude/mods/firstmate-calm/hooks/register.ts`, read 2026-12-09.
[^community-multi-core]: cc-multi-cli-plugin at c5e8304e, `plugins/multi-core/hooks/rows.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: render components `ToolUse`, `ToolResult`, `ToolGroup`, `Spinner`.
