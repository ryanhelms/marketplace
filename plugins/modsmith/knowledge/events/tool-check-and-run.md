---
type: Reference
title: "tool.check and tool.run"
description: "The two later stops of a tool call: tool.check, where a hook can tighten the permission verdict, and tool.run, where an allowed call is about to run and a hook can answer in its place."
tags: [mods, events, tools, permissions, gating]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.304", "2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# tool.check and tool.run

A tool call passes three mod events in order: `tool.call`, then `tool.check` (the permission verdict), then `tool.run` (the allowed call about to run)[^cc-2-1-337-types]. A refused call never reaches `tool.run`.

## tool.check

Fires when the engine decides whether a call may run: after `tool.call` and the PreToolUse settings hooks, before the mode settles an ask[^cc-2-1-337-types].

**Input**: `tool`, `input` (the arguments as the permission decision reads them), `tool_use_id`, `agentId`, `isReadOnly` (since 2.1.304) and `ceiling`, the most permissive verdict the organization allows for the call: `ask`, or `deny` where an administrator blocked the tool[^cc-2-1-337-types][^claude-code-changelog]. `ceiling` is set by the engine and pinned.

**Result**: `next(e)` resolves to the engine's verdict and runs no tool: `{ decision, reason?, rule?, hook?, setting?, plugin? }`[^cc-2-1-337-types]. `rule` is the settings rule that decided, as written.

**What this bundle covers**: a hook here may only *tighten*.

- `{ decision: 'deny', reason }` refuses the call; the model reads the reason.
- `{ decision: 'ask', reason }` puts the call to a person; the dialog shows the reason. Answer `ask` only in place of an `allow` from beneath, never over a `deny`.

Answers that loosen the verdict, and the `decider` field, are excluded from this bundle.

```ts
on('tool.check', { tool: 'Bash' }, async ($, e, next) => {
  const verdict = await next(e)
  return /\brm -rf\b/.test(String((e.input as { command?: string }).command))
    ? { decision: 'deny', reason: 'rm -rf is off in this project' }
    : verdict
}).catch(() => ({ decision: 'deny', reason: 'guard failed' }))
```

Because `next(e)` runs nothing here, the `.catch` can answer `{ decision: 'deny' }` whether or not `next` was called[^cc-2-1-337-reference]. `$.tool.check` runs the same chain as a query, executing nothing[^cc-2-1-337-types].

## tool.judge

`tool.judge` concerns auto mode's classifier. It is excluded from this bundle.

## tool.run

Fires when a call has been allowed and is about to run[^cc-2-1-337-types]. Never for a refusal.

**Input**: the same shape as `tool.call`, all of it pinned; a rewrite is refused.

**Result**: `next(e)` runs the tool. A hook may instead answer:

- `{ result, context? }`: a success in the tool's place, which PostToolUse sees.
- `{ deny }`: the call's error, as if the tool had failed.
- At `tool.run` alone, `content` (text and base64 image blocks the model reads in place of `result`) and `isEnd: true` (end the turn once the reply's calls have results). Both arrived in 2.1.333[^claude-code-changelog].

```ts
on('tool.run', { tool: 'mcp__lab__status' }, () => ({ result: 'all green' }))
```

It is a gating site: give a guard a `.catch` that refuses when `next.called` is false[^cc-2-1-337-types].

## Pitfalls

- One check, one run: a second `next(e)` at `tool.run` starts nothing and resolves to `{ deny }`[^cc-2-1-337-types].
- A plugin that loads during a call's ask misses that call[^cc-2-1-337-types].
- Your own answer after `next(e)` drops what the tool sent beside its result, such as a skill's text[^cc-2-1-337-types].
- In plan mode, and for tools that need the person (a question, a plan to approve), a hook only tightens[^cc-2-1-337-types].

Related: [tool.call](/events/tool-call.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
