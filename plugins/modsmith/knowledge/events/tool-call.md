---
type: Reference
title: "tool.call"
description: "The tool.call event: its input, its result, and how a hook blocks, rewrites, answers or watches a tool call before and after it runs."
tags: [mods, events, tools, gating]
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
  - id: official-code-modernization-1-2-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-modernization
---

# tool.call

`tool.call` fires when the engine is about to run a tool. It is the event for blocking, rewriting or reacting to a tool call. Each `next(e)` runs the hooks beneath, then the engine: the permission prompt and the tool itself[^cc-2-1-337-types].

## Input

`e` is a union keyed by `tool`. After `if (e.tool === 'Bash')`, `e.command` is a string and a rewrite is checked against Bash's schema[^cc-2-1-337-types].

| Field | Meaning |
| --- | --- |
| `tool` | The tool's name (`Bash`, `Edit`, `mcp__server__tool`); the usual matcher key |
| the tool's own arguments | Beside the envelope: `e.command`, `e.file_path` and so on |
| `tool_use_id` | The call's id |
| `agentId` | The subagent or teammate loop; absent on the main loop |
| `requestMeta` | `_meta` entries for an MCP request; only `anthropic/sources` may be set |

`tool`, `tool_use_id` and `agentId` are reserved: a rewrite of any is refused[^cc-2-1-337-types]. The `consent` reserved key is excluded from this bundle.

## Result

A hook returns, and `next(e)` resolves to, one of two shapes[^cc-2-1-337-types]:

- `{ deny: reason }`: the model gets the reason as an error result.
- `{ result, context? }`: the tool's output. From the engine it also carries `ref`, `text`, and `isError` when the tool failed, plus `isReadOnly` when it ran read-only. `context` is a list of strings the model reads after the result and the person never sees.

## The moves

- **Block**: return `{ deny }` without `next`.
- **Rewrite**: `next({ ...e, command: cleaned })`.
- **Answer alone**: return `{ result }` without `next`; the tool never runs, and the engine checks your answer against the tool's output schema.
- **React**: `const ran = await next(e)`, then read `ran.isError` or `ran.result`.

```ts
on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
  const ran = await next(e)
  if (ran.deny === undefined && ran.isError) $.ui.toast(`failed: ${e.command.slice(0, 30)}`)
  return ran
})
```

The bundled `tool-call.ts` shows a guard and a reacting hook side by side[^cc-2-1-337-examples]. code-modernization hooks `tool.call` without a matcher to keep a live list of running calls per agent for its pane[^official-code-modernization-1-2-0].

## Gating

`tool.call` is a gating site. A guard that fails is skipped and the tool runs, so give it a `.catch` that refuses when `next.called` is false. A hook that checks the *result* refuses in its `.catch` even where `next` was called[^cc-2-1-337-types]. Managed-settings hooks' deny comes first[^cc-2-1-337-types].

## Pitfalls

- A deny after `next(e)` resolved undoes nothing the tool did. It withholds the result, and the model reads that a plugin withheld it[^cc-2-1-337-types].
- Returning while `next` is still pending aborts what runs beneath[^cc-2-1-337-types].
- A hook whose matcher may match a tool, even one that only passes on, turns off a web fetch's or web search's move to the background for that tool[^cc-2-1-337-types]. Match narrowly.
- Glob and Grep are missing from some native builds; compare those names through `String(e.tool)`[^cc-2-1-337-reference].

Related: [tool.check and tool.run](/events/tool-check-and-run.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
[^official-code-modernization-1-2-0]: [code-modernization 1.2.0 (Anthropic)](/sources/official-code-modernization-1-2-0.md)
