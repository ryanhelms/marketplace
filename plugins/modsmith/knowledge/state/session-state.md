---
type: Reference
title: "$.state in a session"
description: "What $.state is: named, versioned values the host holds for the session, how get and set work, who may write, how another plugin changes a value, and the engine's read-only values."
tags: [mods, state, session]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.292", "2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# `$.state` in a session

`$.state` holds named values for the session, each with a version. The host keeps them, not the module, so they survive a hot reload of the mod's code[^cc-2-1-337-types]. They end with the session unless kept with the transcript or copied to `$.store`. Most mods use it through atoms; see [Atoms and redraws](/state/atoms.md).

## get

Atoms go to `read` and `update`; plain references, as below, go to `$.state.get` and `$.state.set`.


`$.state.get(ref)` resolves to `{ value, version }`. A value never written is `undefined` at version 0[^cc-2-1-337-types].

- `ref` is `{ plugin, key }`, plus `id` for a `StateFamily` member. `plugin` and `key` must be literals in source, so `claude plugin validate` can list what a module reads and writes[^cc-2-1-337-types].
- Every `get` within one dispatch reads one moment, whatever is written meanwhile.
- A `get` made while a `ui.render` hook draws subscribes that drawing.
- Any plugin may read any plugin's value.

## set

`$.state.set(ref, value, options?)` writes and resolves to `{ isSet, version }`[^cc-2-1-337-types].

- `ifVersion`: write only while the value stands at that version. `isSet` is false when another write beat you; nothing changed.
- `lasts: 'transcript'`: keep the value with the conversation. See [Values kept with the transcript](/state/kept-with-transcript.md).
- The value is JSON data, as `$.store` takes, and never `undefined`.
- The version goes up by one on each write that lands.

```ts
const count = { plugin: 'clicker', key: 'count' } as const
const held = await $.state.get(count)
const { isSet } = await $.state.set(count, (held.value ?? 0) + 1, { ifVersion: held.version })
```

## Who may write

Only the owner writes its value. A `set` on another plugin's value is refused, and so is any `set` while a render hook draws[^cc-2-1-337-types].

Another plugin changes a value by hooking `state.set` with a matcher on `plugin` and `key`, and passing `next` a different `value`[^cc-2-1-337-reference]:

```ts
on('state.set', { plugin: 'clicker', key: 'count' }, ($, e, next) =>
  next({ ...e, value: Math.min(Number(e.value), 99) }),
)
```

`plugin`, `key` and `id` are pinned on that event; `e.previous` holds what stood before[^cc-2-1-337-types].

## The engine's values

The engine publishes read-only values under `{ plugin: 'engine', key }`: `mode` (the permission mode), `rules`, `servers` (MCP connections), `focus` (terminal focus) and `plugins` (what the session loaded)[^cc-2-1-337-reference][^cc-2-1-337-types]. Read one while drawing to redraw when it changes, or hook `state.set` naming `plugin: 'engine'` and the key by literals to hear the change after it lands. No hook can change them. Where the host serves none, each reads `undefined`. They arrived in 2.1.333[^claude-code-changelog].

## Pitfalls

- A `state.set` hook that denies after calling `next(e)` is reported as failed since 2.1.292[^claude-code-changelog].
- Since 2.1.292 a module that reads `$.state` through a top-level `var` that is declared again or reassigned is refused[^claude-code-changelog].
- Under `claude plugin test`, the kit itself stands beneath `$.state`[^cc-2-1-337-reference]. The bundled pane test seeds a value an earlier version stored by hooking `state.get`[^cc-2-1-337-examples].

Related: [`$.store` across sessions](/state/store.md), [The state type contract](/state/type-contract.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
