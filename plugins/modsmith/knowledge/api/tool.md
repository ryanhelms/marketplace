---
type: Reference
title: "$.tool: register a tool the model calls"
description: "How a mod declares a tool with $.tool.register, serves it from a tool.run hook, and lists, calls or checks tools."
tags: [mods, api, tool, mcp-tools]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.293", "2.1.321", "2.1.326", "2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.tool: register a tool the model calls

Use `$.tool` to give the model a tool of your own, or to read and run the session's tools. You declare the tool with `$.tool.register` and answer its calls from a `tool.run` hook.[^cc-2-1-337-reference]

## Methods

| Call | Returns |
| --- | --- |
| `register(spec: ToolSpec)` | `{ tool, dispose }`: the full name the tool got, and a function that removes it |
| `list()` | `ToolInfo[]`: the tools the model can call now, built-in and MCP, in the order the model sees them |
| `call({ tool, ...input })` | the tool's result, or `{ deny }`; raised as `tool.call` |
| `check({ tool, input })` | the permission verdict `{ decision, reason?, ... }`; nothing runs |

[^cc-2-1-337-types]

## Registering and serving

`ToolSpec` takes `name` (letters, digits, `_`, `-`, up to 64), `description`, `inputSchema` (default `{ type: "object" }`) and `isDeferred`. It may add traits: `isReadOnly`, `isConcurrencySafe`, `isDestructive`, `runsCode`, `searchHint`, `whenToUse` and `title`. The model sees the tool as `mcp__<plugin>__<name>`.[^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  await $.tool.register({
    name: "dice",
    description: "Rolls one six-sided die.",
    isDeferred: false,
  })
  return next(e)
})
// this plugin's plugin.json names it "dicebox"
on("tool.run", { tool: "mcp__dicebox__dice" }, () => ({
  result: 1 + Math.floor(Math.random() * 6),
}))
```

A `tool.run` answer may also carry `content` (text and base64 image blocks the model reads instead of `result`) and `isEnd: true`, which ends the turn once the reply's calls have results.[^cc-2-1-337-reference]

## Limits

- `register` rejects until the session binds, so call it in `session.start`. Awaited there, the tool is listed by the first turn.[^cc-2-1-337-reference]
- The model reads the first 4096 UTF-16 units of a description, or 16384 once it loads the tool through ToolSearch.[^cc-2-1-337-types]
- By default the tool waits behind ToolSearch. `isDeferred: false` puts its schema in the prompt from the start (2.1.293).[^claude-code-changelog]
- Registering the same name again replaces the tool. `dispose()` (2.1.333) lets a running call finish, and does nothing after a reload.[^cc-2-1-337-types]

## Pitfalls

- A call that no hook answers fails, saying so.[^cc-2-1-337-reference]
- `tool.run` is heard only by its exact name. A hook on `tool.*` or `*` does not hear it.[^cc-2-1-337-reference]
- `$.tool.list()` skips your own `tool.list` hooks, so a tool you add there is not in what you read back.[^cc-2-1-337-types]
- A trait is the mod's own claim and skips no check. A malformed trait is dropped with a debug-log line.[^cc-2-1-337-reference]
- How `$.tool.call`, and serving a tool from a `tool.call` hook, relate to permission prompts is excluded from this bundle. Serve your tool at `tool.run`.[^claude-code-changelog]
- 2.1.326 fixed `$.tool.call` and `$.tool.check` failing for Bash and Read in Code Mode.[^claude-code-changelog]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
