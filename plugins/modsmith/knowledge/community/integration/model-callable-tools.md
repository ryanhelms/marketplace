---
type: Pattern
title: "Pattern: give the model tools of the mod's own"
description: "Registering tools with $.tool.register at session.start, only when the session can use them, so the model can open a pane, show media or manage its context, as terminal-browser, turbo, claude-council, claude-kit and show-your-work do."
tags: [mods, community, integration, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-turbo
    resource: https://github.com/tobihagemann/turbo
  - id: community-claude-council
    resource: https://github.com/hex/claude-council
  - id: community-claude-kit
    resource: https://github.com/JohnnyVizz/claude-kit
  - id: community-show-your-work
    resource: https://github.com/iamumeransari/claude-show-your-work
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: give the model tools of the mod's own

A mod can hand the model new tools. The model then decides when to open the mod's pane, show a picture, or report progress. Community mods register these tools only when the session can use them.

## How it works

1. In `session.start`, await `next(e)` first, then decide whether this session should get the tool. Check `$.session.surfaces()`, a plugin option, or a setting.
2. Call `$.tool.register({ name, description, inputSchema })`. The model sees it as `mcp__<plugin>__<name>`.[^cc-2-1-337-types]
3. Catch a failed registration and log it with `$.ui.log(..., { to: 'debug' })`, so one missing tool never stops the session's start.
4. Answer the tool's calls in a hook matched to its full name. The bundle's T1 pages serve it from `tool.run`; see [$.tool](/api/tool.md).
5. Keep the description short and say when to use the tool. The model reads only the first part of a long description.[^cc-2-1-337-types]

## How the mods differ

- **terminal-browser** adds `open` and `close` tools for its browser pane, only in a terminal session and only when the person turned on a plugin option for it.[^community-terminal-browser]
- **turbo** gives the model tools to read its own context level, queue a compaction, start a fresh session with a handoff, and list open items. Each tool lives in its own small file.[^community-turbo]
- **claude-council** registers its `ask` tool only when a setting offers it. It matches calls with a pattern, because the generated types list only tools that existed when they were written.[^community-claude-council]
- **claude-kit** (savvy-progress) adds a plan tool and a step tool, so the model reports progress that a band draws.[^community-claude-kit]
- **show-your-work** adds tools to show an image, video, page, sound or document in a pane, and one more only when a browser is available.[^community-show-your-work]

All five answer their tools from a `tool.call` hook with a `{ tool }` matcher. How serving at `tool.call` relates to permission prompts is outside this bundle. Serve new tools at `tool.run`, as the T1 page shows.

## Limits

- `register` rejects until the session binds, so call it in `session.start`.[^cc-2-1-337-types]
- A tool waits behind ToolSearch unless you pass `isDeferred: false`. Put a tool in the prompt from the start only when the model needs it often.[^cc-2-1-337-types]
- Traits such as `isReadOnly` are your own claim. They skip no check.[^cc-2-1-337-types]
- Every registered tool costs prompt space. Register only what this session can use.

## Builds on

- [$.tool](/api/tool.md)
- [tool.check and tool.run](/events/tool-check-and-run.md)
- [session.start](/events/session-start.md)

[^community-terminal-browser]: terminal-browser at 866db6bf, `claude-code-plugin/hooks/register.tsx`, read 2026-12-09.
[^community-turbo]: turbo at 5129df98, `claude/hooks/register.ts`, `context-tool.ts`, `compact-tool.ts`, `clear-tool.ts`, `open-items.tsx`, read 2026-12-09.
[^community-claude-council]: claude-council at b074a914, `mods/council-pane/hooks/pane.tsx`, read 2026-12-09.
[^community-claude-kit]: claude-kit at c871c153, `plugins/savvy-progress/hooks/register.tsx`, read 2026-12-09.
[^community-show-your-work]: show-your-work at a4e2f55c, `hooks/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `tool.register`, `ToolSpec`.
