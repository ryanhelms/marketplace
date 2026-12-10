---
type: Reference
title: "session.end, session.load and session state"
description: "The events around a session's end and its swaps: session.end and its reasons including unload, session.load which a mod can veto, and the session.state and session.stop observers."
tags: [mods, events, session, lifecycle]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.333", "2.1.335"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# session.end, session.load and session state

Four session events tell a mod what the conversation is doing. Only `session.load` can stop anything; the other three are for observing.

## session.end

Fires once when the session ends, after its SessionEnd settings hooks[^cc-2-1-337-types]. Use it to save work.

- `e.reason`: the classic SessionEnd reason, or `unload`. `prompt_input_exit` is /exit, Ctrl+C or Ctrl+D; `clear` is a /clear; `resume` is another session taking its place; `logout`; `other` is a finished `-p` run, a signal, or Claude Code restarting itself (as on /tui)[^cc-2-1-337-types].
- `unload` reaches only the plugin being turned off or uninstalled. Its other hooks, tools and panes are already gone, and its `$` answers until the hook returns[^cc-2-1-337-types].
- `e.sessionId` and `e.resume` (what `claude --resume` takes).
- `next(e)` resolves to `{ sessionId }`. A different return changes nothing.

The whole chain shares one short wall-clock bound so exits stay fast. `next.budget` reads it[^cc-2-1-337-types]. A reload or an update of a plugin that stays on raises nothing[^cc-2-1-337-reference].

```ts
on('session.end', async ($, e, next) => {
  if (e.reason !== 'clear') await $.store.set('lastEnded', e.sessionId)
  return next(e)
})
```

## session.load

Fires when the conversation is about to be swapped: `/resume`, `/clear`, `/branch`, `/btw`, `/rewind`, a plan, or a plugin's `$.session.load`[^cc-2-1-337-types]. Added in 2.1.333[^claude-code-changelog].

- `e.id`: the session to bind; absent for a new one. `e.messages`: what a rewind keeps. All pinned.
- `next(e)` resolves to `{ id }` once the new session is bound.
- Return `{ skip: reason }` before `next` to leave the conversation as it is.

It is a gating site. A guard that fails is skipped and the swap runs, so give it a `.catch` that answers `{ skip }` when `next.called` is false[^cc-2-1-337-types].

## session.state

Fires when the session turns `busy`, `waiting` (with `e.waitingFor`) or `idle`[^cc-2-1-337-types]. Only on a change, and a burst folds to the latest. A plugin load starts idle without raising it. `next(e)` echoes `{ status }`; nothing waits on it. `$.session.info()` reads the same state at any time[^cc-2-1-337-reference]. Added in 2.1.333; `*` and `session.*` hooks hear it too[^claude-code-changelog].

## session.stop

Fires when the person presses Stop: Esc or Ctrl+C on a turn, or a client's Stop[^cc-2-1-337-types]. `e.isTurnRunning`, and since 2.1.335 `e.source` (`user`, `session`, `system`) and `e.via` (`terminal`, `client`)[^claude-code-changelog]. The Stop goes on whatever a hook does. Note the Stop before your first `await`, since `next.signal` may abort first.

## Pitfalls

- `/clear` ends the session (`reason: 'clear'`) and no `session.start` follows it.
- A `session.end` hook after SIGTERM cannot raise a notification: nothing is drawing[^cc-2-1-337-reference].
- `session.state` may repeat the state you heard last.

Related: [session.start](/events/session-start.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
