---
type: Reference
title: "Values kept with the transcript"
description: "How lasts: 'transcript' keeps a $.state value with the conversation, so a resume, fork, rewind or compaction brings it back, its limits, and why it must hold no secret."
tags: [mods, state, transcript, resume]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
since: "2.1.333"
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Values kept with the transcript

Write a `$.state` value with `lasts: 'transcript'` to keep it with the conversation rather than the process. Resuming or forking restores it. Rewinding restores the value it had at that point. It survives a compaction, and `/clear` begins without it[^cc-2-1-337-types]. Added in 2.1.333[^claude-code-changelog].

Use it for state that belongs to *this conversation*: a to-do list the mod draws, a mode the person picked for this thread. Use `$.store` for state that belongs to the person across all conversations; see [`$.store` across sessions](/state/store.md).

## Writing

`lasts` must be the literal `'transcript'` at the call. It works on `$.state.set` and as `update`'s fourth argument[^cc-2-1-337-reference]:

```ts
const todos = atom({ plugin: 'todo-pane', key: 'items' } as const, [] as string[])
await update($, todos, list => [...list, 'write tests'], { lasts: 'transcript' })
```

The last write decides: a later write *without* `lasts` stops the value coming back[^cc-2-1-337-types].

The value joins the conversation once per turn, as a notice with no text. `session.append` hears it, named `state:kept`[^cc-2-1-337-types].

## Limits

- 100,000 characters per value.
- 256 values and 400,000 characters per plugin[^cc-2-1-337-types].

## Coming back

The value comes back through a `state.set` that the engine raises, with a new version; old versions are not kept[^cc-2-1-337-types]. `next.origin` on that event names the engine, so the owner's own `state.set` hook can check it, rewrite it or deny it. Denied, it reads `undefined`[^cc-2-1-337-reference][^cc-2-1-337-types].

- When a process starts with a resumed conversation, it arrives ahead of `session.start`.
- On a resume inside a running process, it arrives after `session.end`.
- A hook that runs longer than two seconds holds neither, and any write you make in that time wins[^cc-2-1-337-types].

## Check what comes back

The model can use its own tools to read the transcript file, including this value. Anyone who can edit the file can change it[^cc-2-1-337-reference]. So:

- put no secret and no grant of access in a kept value;
- validate the value in your `state.set` hook when the engine raises it.

```ts
on('state.set', { plugin: 'todo-pane', key: 'items' }, ($, e, next) =>
  Array.isArray(e.value) && e.value.every(x => typeof x === 'string') ? next(e) : { deny: 'bad kept value' },
)
```

## Pitfalls

- A plugin turned off (`session.end` with `reason: 'unload'`) can still write a kept value in that hook, but it is stored only once the plugin is back in this session[^cc-2-1-337-types].
- `/clear` drops kept values; only `$.store` outlives it.

Related: [`$.state` in a session](/state/session-state.md), [Reloads and shape](/state/reloads-and-shape.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
