---
type: Reference
title: "Answering an event: next, own answers and gates"
description: "How any hook answers its event: pass on with next, rewrite, answer alone or refuse, and what happens when a hook fails at a gating site."
tags: [mods, events, hooks, next, catch]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.290", "2.1.292", "2.1.301", "2.1.339"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Answering an event: next, own answers and gates

Every hook is `($, e, next)`. `e` is the event's input, a plain frozen value. `next(e)` runs the hooks beneath, then the engine's own behaviour, and resolves to the event's result[^cc-2-1-337-skill]. A hook has four moves:

- **Pass on**: `return next(e)`.
- **Rewrite**: `return next({ ...e, field })`. Fields the types mark *pinned* refuse a rewrite.
- **Answer alone**: return a result without calling `next`. Nothing beneath runs, not even the engine.
- **React**: `const r = await next(e)`, act on `r`, return it or a changed copy.

## Matchers

`on(event, matcher, hook)` narrows by fields of `e`. A scalar matches with `===`, a RegExp tests the value as a string, an array matches if any element does, and an object is a partial match[^cc-2-1-337-types].

## Each event refuses in its own words

| Event | Refusal |
| --- | --- |
| `tool.call`, `tool.run`, `prompt.mention`, `config.set` | `{ deny: reason }` |
| calls on `$` (`state.set`, `fs.read` ...) | `{ deny }`, or `{ value }` to answer |
| `prompt.submit` | `{ drop: reason }` |
| `plugin.register` | `{ refuse: reason }` |
| `session.load` | `{ skip: reason }` |
| `command.run` | answer `{ text }` without `next` |
| `tool.check` | `{ decision: 'deny', reason }` |

Refuse *before* calling `next` where you can. At `tool.call` a deny after `next` resolved undoes nothing and only withholds the result. At `prompt.submit`, `config.set`, `state.set`, `env.set` and `agent.spawn`, a refusal after `next` counts as a failed hook, reported by name[^claude-code-changelog][^cc-2-1-337-types].

## A failing hook is skipped

A hook that throws, answers a shape the event refuses, or outruns its budget is skipped: the hooks beneath and the engine run in its place, or its last `next` result stands[^cc-2-1-337-types]. The budget is 10 seconds per dispatch, or 40 in a build with no JIT; time waiting on `next` or `$` does not count[^cc-2-1-337-types].

So a guard *fails open* unless its registration has a `.catch`. The handler gets `next.error` and `next.called`, and a fresh one-second grace[^cc-2-1-337-types]:

```ts
on('tool.call', { tool: 'Write' }, ($, e, next) =>
  e.file_path.startsWith('/etc/') ? { deny: 'not under /etc' } : next(e),
).catch(($, e, next) => (next.called ? next(e) : { deny: 'guard failed' }))
```

Where `next.called` is true, `next(e)` replays what that call settled to; nothing runs twice[^cc-2-1-337-reference].

`claude plugin validate` lists each hook at a gating site (`tool.call`, `tool.check`, `tool.run`, `prompt.submit`, `prompt.mention`, `config.set`, `plugin.register`, `command.run`, calls on `$`) as `gating hook with .catch:` or `without .catch:`. It is a fact, not a warning[^cc-2-1-337-reference].

`next.signal` aborts when the dispatch is abandoned; stop timers and requests on it[^cc-2-1-337-types].

`next.to`, which continues at another tier, is excluded from this bundle.

## Pitfalls

- Since 2.1.301 a `.catch` runs only when the hook itself throws or times out[^claude-code-changelog].
- `engine.create` is the exception: a failure there unloads the plugin. See [engine.create](/events/engine-create.md).
- Since 2.1.339 mod code runs without a JIT, so heavy work in a hook costs more of its budget[^claude-code-changelog].

Related: [Every event](/events/overview.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
