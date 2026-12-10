---
type: Reference
title: "register and on"
description: "The hooks module exports register(on, options); on(pattern, matcher?, hook) adds a hook, and only during register or the mod's own session.start."
tags: [mods, anatomy, register, on]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.335"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# register and on

`register` is the one export the engine calls in a hooks module. It receives `on`, which adds hooks, and `options`, the mod's [userConfig values](/anatomy/user-config.md). Type it as `Register` from `claude-code`.[^cc-2-1-337-types]

```ts
import type { Register } from 'claude-code'

export const register: Register = (on, options) => {
  on('prompt.submit', ($, e, next) => next({ ...e, text: e.text.trim() }))
}
```

## What register may do

- Its return value is dropped. A returned promise is awaited, so an async `register` is fine.[^cc-2-1-337-types]
- `options` is fixed for one activation. When the person changes an option, the engine reloads the mod and runs `register` again with the new object.[^cc-2-1-337-types]

## When on may be called

`on` works in two places:[^cc-2-1-337-types]

1. Inside `register`.
2. Inside one of the mod's own `session.start` hooks, while that hook runs. Use this when the hooks you add depend on what `$` answers at start, such as a fetch or an MCP call. This arrived in 2.1.335.[^claude-code-changelog]

Any later call to `on` throws. A hook that must hear everything from the very start belongs in `register`, because one added at `session.start` misses what came before.[^cc-2-1-337-reference]

## The pattern argument

The first argument picks events:[^cc-2-1-337-types]

- one event by name: `'tool.call'`
- every event under a namespace: `'classic.*'`
- every event: `'*'`
- all but some: `'!tool.*'`

One hook can stand on several events; `next.event` says which one fired. No glob or negation hears `tool.run`, and in a person's plugin no glob or negation hears `ui.key`: name those events exactly. See [Matchers](/anatomy/matchers.md) for the optional second argument.

## Order and repeats

A plugin's own registrations nest in the order you make them: the first is outermost. Registering the same thing twice throws.[^cc-2-1-337-types] `on` returns a registration whose `.catch` sets a fallback; see [Hook failure, budgets and .catch](/anatomy/hook-failure-and-catch.md).

## Pitfalls

- An event name this build does not know, or a glob that selects nothing, refuses the whole module. To support several Claude Code versions, state an `engines["claude-code"]` range in `plugin.json`, or hook a glob and test `next.event`.[^cc-2-1-337-types]
- Inside a `session.start` hook, a pattern that selects `engine.create`, `plugin.register` or `session.start` throws.[^cc-2-1-337-types]
- `claude plugin validate` does not check the logic of `register`. A loop that calls the same `on` twice passes validate and is then refused at load.[^cc-2-1-337-reference]

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `Register` and `On`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md.
[^claude-code-changelog]: Claude Code changelog, 2.1.335.
