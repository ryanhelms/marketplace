---
type: Reference
title: "Turn events: turn.start and turn.complete"
description: "The events that bracket a model turn, main or subagent: what turn.start and turn.complete carry, how to tell loops apart by agentId, and what a returned text does."
tags: [mods, events, turn, agents]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.299"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: official-code-modernization-1-2-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-modernization
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Turn events: turn.start and turn.complete

A model turn is bracketed by `turn.start` and `turn.complete`; in between, each model request is a `turn.step` (see [Streaming events](/events/streaming.md)). All three share one `turnId`[^cc-2-1-337-types]. Use them to time turns, count work, or add a line under the answer.

## Main loop or subagent

Every hook hears every loop's turns: the main conversation's, and each subagent's and teammate's. `e.agentId` is absent on the main loop and set on the others[^cc-2-1-337-types]. Since 2.1.299 `turn.start` hears subagents too, so a hook meant for the main loop must check it[^claude-code-changelog].

```ts
on('turn.start', async ($, e, next) => {
  if (e.agentId !== undefined) return next(e)
  await $.ui.status('working')
  return next(e)
})
```

code-modernization keys a per-agent activity list on `agentId` at `turn.complete` and `tool.call`, and treats an absent id as the main turn ending[^official-code-modernization-1-2-0].

## turn.start

Fires when a turn begins, before its first model call[^cc-2-1-337-types].

- **Input**: `text` (the prompt the turn proceeds with; `""` for a continuation), `turnId` (minted here), `agentId`.
- **Result**: `next(e)` resolves to `{ turnId }`.
- **Without `next`**: nothing changes. The event is for observing, and a different return is ignored.

A subagent's first request waits for these hooks, three seconds at most[^cc-2-1-337-types].

## turn.complete

Fires when a turn has ended, at the point its duration is reported[^cc-2-1-337-types].

- **Input**: `answer`, `durationMs`, `isAborted`, `turnId`, `agentId`, `usage`, and `reason`: `answer`, `aborted`, `refusal` (with `refusal` details) or `error`.
- **Result**: `next(e)` resolves to `{ text, usage?, by? }`, `text` being the answer.
- **A different `text`**: shown beneath the answer, such as a one-line summary. The transcript's record is never rewritten[^cc-2-1-337-types].

The bundled band example stores the turn's seconds and tool count here, and raises a toast for a long turn[^cc-2-1-337-examples].

## Gating

Neither event refuses anything. A `turn.complete` hook that fails leaves the answer as it was[^cc-2-1-337-types]. To stop a turn, a mod calls `$.turn.abort`; the person's Stop raises `session.stop`.

## Pitfalls

- A hook that heard a turn's start hears its end after it, for subagents too[^cc-2-1-337-types].
- The spawner's hooks hear an agent's turns, except the hook whose `$` call ran a skill or command as a fork[^cc-2-1-337-types].
- Keep `turn.start` hooks quick: a subagent's first request waits on them.

Related: [prompt.submit](/events/prompt-submit.md), [session.end, session.load and session state](/events/session-end-and-load.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
[^official-code-modernization-1-2-0]: [code-modernization 1.2.0 (Anthropic)](/sources/official-code-modernization-1-2-0.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
