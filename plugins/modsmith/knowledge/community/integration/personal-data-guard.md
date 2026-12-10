---
type: Pattern
title: "Pattern: a tool.call guard that keeps personal data in"
description: "A tool.call hook that refuses calls touching private files or tools, hands the model placeholders instead of personal data, and puts the real values back before a write runs, as pii-guard and nateherkai's recording-mode do."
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
  - id: community-pii-guard
    resource: https://github.com/danyuchn/pii-guard
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a tool.call guard that keeps personal data in

A `tool.call` hook sits in front of every tool. Two community mods use that spot to stop personal data from reaching the model or leaving the machine. They refuse some calls outright. pii-guard also runs a round trip: the model only ever sees placeholders, and the real values go back in just before a tool writes.

## How it works

1. Hook `tool.call` for every tool, or match the tools you care about with a `{ tool }` matcher.
2. Decide from the tool name and its input fields (`e.file_path`, `e.command`, a URL) whether the call is closed. If it is, return `{ deny: reason }` and do not call `next`. The model reads the reason as the tool's error.[^cc-2-1-337-types]
3. On the way up, await `next(e)` and look at `result`. Return `{ result: masked, context }` so the model reads placeholders, not the real names or numbers. `context` lines reach the model only, not the person.[^cc-2-1-337-types]
4. On the way down, a write or command the model composes carries those placeholders. Rewrite the input before it runs, `next({ ...e, field: restored })`, so the file gets the real values. Leave `tool`, `tool_use_id` and `agentId` alone; the engine refuses a rewrite of those.[^cc-2-1-337-types]
5. Add `.catch(...)` that answers `{ deny }` when the guard itself failed before `next` ran. Without it a failed hook is skipped and the call runs unguarded.[^cc-2-1-337-types]

A small sketch built only from the types:

```ts
on('tool.call', { tool: 'Read' }, async ($, e, next) => {
  if (/\/finance\//i.test(e.file_path)) return { deny: 'Private folder: ask the person first.' }
  return next(e)
}).catch(($, e, next) => (next.called ? next(e) : { deny: 'guard failed' }))
```

## How the mods differ

- **pii-guard** keeps no rules in the mod. Each check goes to a resident service on the same machine, which keeps the map between placeholders and real values. Results of file reads, shell commands, grep and MCP tools are de-identified before the model sees them. Inputs to file writes, edits and shell commands get their real values back before they run. Inputs to web, agent and MCP calls are checked on their way out and may be refused. It also checks prompts at `prompt.submit` and the transcript at `session.compact`. When the service is down, every guarded call is refused and results are withheld, so the mod fails closed.[^community-pii-guard] The service link is its own technique: see [a local companion service](/community/integration/local-companion-service.md).
- **recording-mode** is a switch the person turns on with `/rec` before a screen recording. While it is on, the guard refuses finance tools and any path that matches the person's private list, and the mod masks names, keys and figures where the transcript draws them. Everything runs inside the mod, with no service.[^community-claude-code-mods-nateherkai]

## Limits

- A guard sees calls on this session's loops. A program that the Bash tool starts can still read a file the guard never saw named.
- Matching paths by spelling is best effort. Resolve a path with `$.fs.stat(path, { resolve: true })` and compare `realPath` against an allow-list when it matters ([files](/api/fs.md)).
- `$.session.redact(text)` masks credentials (keys, tokens, passwords) by the engine's own rules. It does not find names, addresses or health data, so a personal-data guard still needs its own rules.[^cc-2-1-337-types]
- Masking only what the transcript draws does not keep the data from the model. Recording-mode is clear that it changes the screen and what Claude may open, not what Claude already read.[^community-claude-code-mods-nateherkai]
- A guard adds a check. It must never be used to wave a call past the person's own approval; that is outside this bundle ([excluded techniques](/community/integration/excluded-techniques.md)).

## Builds on

- [tool.call](/events/tool-call.md)
- [Answering an event](/events/answering.md)
- [prompt.submit](/events/prompt-submit.md)
- [$.session](/api/session.md)

[^community-pii-guard]: pii-guard at 6f10a064, `examples/claude-code-mod/hooks/register.ts`, read 2026-12-09.
[^community-claude-code-mods-nateherkai]: nateherkai/claude-code-mods at 33a936f2, `recording-mode/hooks/register.mjs` and `recording-mode/hooks/privacy.mjs`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `tool.call`, `ToolCallResult`, `session.redact`.
