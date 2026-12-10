---
type: Reference
title: "Render components: every site a mod can draw"
description: "A catalog of the components ui.render raises in build 2.1.337, what each one is, and which surfaces raise it."
tags: [mods, ui, ui.render, components]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Render components: every site a mod can draw

A render component is a named place where Claude Code asks `ui.render` what to draw. Pick the component first, then write a hook whose matcher names it. The props of each one are typed in `RenderPropsOf` in the types file, so grep it for the name (`Pane: {`).[^cc-2-1-337-types]

## Sites a mod usually owns

| Component | What it is | Raised on |
| --- | --- | --- |
| `Pane` | A framed region opened with `$.ui.open`. See [Pane](/ui/pane.md). | every surface |
| `AbovePrompt`, `AbovePromptList` | The band above the prompt, one row per plugin. See [AbovePrompt](/ui/above-prompt.md). | every surface |
| `ToolUse` | A tool call's row. See [ToolUse](/ui/tool-use.md). | every surface |
| `ContextMenu` | Rows in the desktop right-click menu. See [ContextMenu](/ui/context-menu.md). | desktop |
| `Placed` | A row the plugin put in the transcript with `$.ui.place({ id })`. | every surface |
| `Backdrop` | The scene behind the chat, set by a theme. See [Backdrops and scenes](/look/backdrops-and-scenes.md). | desktop, mobile |
| `BesidePrompt`, `BesidePromptList` | A small cell to the right of the prompt: `Box`, `Text` and `Client` only. | terminal, desktop |
| `Underlay`, `UnderlayList` | An ambient layer in blank cells of the fullscreen terminal. | terminal |

## Engine rows a mod can rewrite or wrap

- `UserMessage`, `AssistantMessage`: transcript rows. A rewrite changes the drawing, never what the model read.
- `ToolResult`, `ToolGroup`, `ToolProgress`: a tool's result block, a folded run of calls, the progress pill.
- `CommandOutput`: a slash command's output row. Match `props: { command: 'mine' }`.
- `CodeBlock`: a fenced block in a reply, terminal only.
- `Spinner`, `TurnDuration`: the working line and the line that closes a turn.
- `StatusLine`, `PromptHint`, `SessionMode`, `Placeholder`: the lines around the prompt. See [Status line and toasts](/ui/status-and-toast.md).
- `Welcome`, `InfoNotice`: the terminal's logo and the dim lines under it.
- `CommandRow`: a command's row in the slash menu.
- `AskUserQuestion`: a tree drawn above the question dialog, at most 12 rows on the terminal and 48 elsewhere.
- `Ask`: a tree that explains a tool's permission prompt, drawn above it. The prompt itself cannot be changed, and how it is answered is excluded from this bundle.[^cc-2-1-337-reference]

## Components of your own

A mod can declare a component in `interface PluginComponents`, answer it with a hook whose matcher names `plugin` and `component`, and draw it inside any render hook with `await $.ui.render({ plugin, component, props })`. Other mods can then wrap or replace it. This arrived in 2.1.333.[^claude-code-changelog] A hook never hears a raise made while it runs, so give each level of nesting its own hook.[^cc-2-1-337-reference]

## Pitfalls

- A list component (`AbovePromptList`, `BesidePromptList`, `UnderlayList`) only reorders or hides rows it was handed. Rows copied or changed by value fail the hook.[^cc-2-1-337-types]
- `Placeholder` takes only a rewrite of `text`. A tree of your own fails it.
- Name `component` in the matcher. A hook with no `component` does not hear `Placeholder` or `Ask`.

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `RenderPropsOf` and the doc comment on each member.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^claude-code-changelog]: Claude Code changelog, 2.1.333: `$.ui.render`, the `Ask` and `Placeholder` sites.
