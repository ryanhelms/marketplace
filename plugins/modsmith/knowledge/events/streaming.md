---
type: Reference
title: "Streaming events: turn.step and process.spawn"
description: "How the two streaming events work: a hook is an async generator, next(e) is the stream beneath, and the hook forwards, rewrites or replaces the chunks."
tags: [mods, events, streaming, turn, process]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.309", "2.1.318", "2.1.339"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Streaming events: turn.step and process.spawn

Two events stream: `turn.step`, one model request whose response arrives in pieces, and `process.spawn`, a child process whose output arrives in pieces[^cc-2-1-337-types]. A method of an added noun written `async *name(e, { signal })` streams the same way[^cc-2-1-337-reference].

## The shape of a streaming hook

A hook on a streaming event must be an async generator; it is the one form that loads there[^cc-2-1-337-reference].

- `next(e)` is the stream beneath, not a promise. Each call opens a fresh stream: a new model request, or a new child[^cc-2-1-337-types].
- `yield* next(e)` forwards every chunk and evaluates to the result.
- `for await (const chunk of stream)` lets the hook rewrite chunks one at a time.
- Yielding without calling `next` answers alone; nothing beneath runs.

```ts
on('turn.step', async function* ($, e, next) {
  const stream = next(e)
  let step = await stream.next()
  while (!step.done) {
    const c = step.value
    yield c.kind === 'text' ? { ...c, text: c.text.replaceAll('TODO', 'to do') } : c
    step = await stream.next()
  }
  return step.value
})
```

The budget counts only the hook's own code, never a wait at a `yield` or on the stream beneath[^cc-2-1-337-types]. A hook that fails mid-stream is left where it stood[^cc-2-1-337-reference].

## turn.step

Fires just before the engine sends a model request for a turn, whether the main thread's or a subagent's[^cc-2-1-337-types].

**Input**: `turnId`, `index` (from 0), `model`, `effort`, `messageCount` and `agentId`. Only `model` and `effort` may be rewritten: `next({ ...e, model: 'haiku' })` sends the request to another model, for one step. The rest is pinned. The messages are not on `e`; read them with `$.session.messages()`[^cc-2-1-337-types].

**Chunks**: `text`, `thinking`, `tool` (a call's start), `input` (its arguments as partial JSON), `stop`, and `engine` items to pass on unread. What leaves the outermost hook is what the person sees and the transcript records[^cc-2-1-337-types].

**Result**: `{ turnId, index, answer, toolUses, serverToolUses?, stopReason, usage }`. A hook's own value changes what hooks above read, never what the engine streamed[^cc-2-1-337-types].

An answer without `next` sends no request at all.

## process.spawn

For the caller, `$.process.spawn({ argv })` is itself the stream; the loop ends when the child does[^cc-2-1-337-reference]. A hook on the event sees `{ argv, cwd?, env?, input?, sandbox? }`, chunks of `{ stream: 'stdout' | 'stderr', text }`, and the result `{ code, signal }`[^cc-2-1-337-types]. The budget counts per piece, anew at each pull.

## Pitfalls

- Calling `next(e)` twice makes two model requests or two children[^cc-2-1-337-types].
- A plain (non-generator) hook on a streaming noun method sees the call and its result but not the chunks. A generator hook on a method that answers only once is skipped[^cc-2-1-337-reference].
- `$.clock.sleep` inside a `turn.step` generator is paid from its one budget[^cc-2-1-337-types].
- 2.1.309 fixed model aliases in a `turn.step` rewrite; 2.1.318 fixed headless runs reporting success after a cut-off reply[^claude-code-changelog].
- Since 2.1.339 mod code runs without a JIT: heavy per-chunk work costs more[^claude-code-changelog].

Related: [Turn events](/events/turn-lifecycle.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
