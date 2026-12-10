---
type: Reference
title: "$.store across sessions"
description: "What $.store is: a mod's own JSON key-value file shared by every session, its methods and limits, compare-and-set with ifVersion, and when to use it instead of $.state."
tags: [mods, state, store, persistence]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# `$.store` across sessions

`$.store` is the mod's own key-value store, kept between sessions and across hot reloads. It is a single JSON file that belongs to the plugin, kept in the user's Claude Code configuration directory and shared by every session[^cc-2-1-337-types]. Use it for what the person should find again next time: a chosen theme, a counter, a cache.

`$.state` is per session and redraws its readers. `$.store` lasts but redraws nothing. To keep a drawn value past the session, write it to both[^cc-2-1-337-reference].

## Methods

| Call | Answers |
| --- | --- |
| `get(key)` | the value, or `undefined` when unset |
| `get(key, { isVersioned: true })` | `{ value, version }`, version 0 when unset |
| `set(key, value)` | writes JSON data |
| `set(key, value, { ifVersion })` | `{ isSet, version }`: writes only while the key stands at that version |
| `delete(key)` / `delete(key, { ifVersion })` | removes; with `ifVersion`, `{ isDeleted, version }` |
| `keys()` | every key set, in insertion order |

All from the types[^cc-2-1-337-types].

## JSON in, JSON out

`get` reads back `JSON.parse(JSON.stringify(value))`: a Date turns into its ISO string, `undefined` fields disappear, and a Map or Set turns into `{}`. `set` rejects a function or a cycle. It also rejects when the whole store would exceed 4 MiB as JSON text[^cc-2-1-337-types].

## Compare-and-set between sessions

Several sessions may write the same key. Read with its version, then write only if nobody wrote in between. `ifVersion: 0` writes only while the key is unset, so one session can claim it[^cc-2-1-337-reference]. Compare-and-set arrived in 2.1.333[^claude-code-changelog].

```ts
const claim = await $.store.get('leader', { isVersioned: true })
if (claim.version === 0) {
  const { isSet } = await $.store.set('leader', await $.session.id(), { ifVersion: 0 })
  if (isSet) $.ui.toast('This session leads.')
}
```

## In a shipped mod

theme-examples keeps each session's own theme choice in `$.store` under a key built from the session id, caps how many it keeps by deleting the oldest keys from `keys()`, and puts back the old value when a second write fails[^official-theme-examples-0-6-0]. The live choice it draws from sits in an atom; the store is what a later session reads.

## Pitfalls

- Each write takes the store's lock. If it cannot get the lock in time, it rejects and writes nothing. Catch it[^cc-2-1-337-types].
- A versioned `get` can itself write, because it may need to give the key a version. So it can reject just like a write[^cc-2-1-337-types].
- Only a `$.state` read subscribes a drawing[^cc-2-1-337-types]. Copy what you draw from the store into `$.state`.
- A plugin above yours can hook your `store.get` and `store.set` calls as events, and rewrite or refuse them[^cc-2-1-337-types].

Related: [`$.state` in a session](/state/session-state.md), [Reloads and shape](/state/reloads-and-shape.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^official-theme-examples-0-6-0]: [theme-examples 0.6.0 (Anthropic, Apache-2.0)](/sources/official-theme-examples-0-6-0.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
