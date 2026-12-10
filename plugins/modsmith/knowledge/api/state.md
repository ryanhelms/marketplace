---
type: Reference
title: "$.state: session values with versions"
description: "The two $.state methods, get and set, what they return, and the rules on who writes and when; contracts and atoms are covered in the State folder."
tags: [mods, api, state]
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
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.state: session values with versions

`$.state` holds named values for the session on the host, each with a version. Values survive a hot reload of the mod's code, and a drawing that reads one redraws when it changes. Contracts, atoms and the `read` and `update` helpers are covered in the [State](/state/index.md) folder.[^cc-2-1-337-types]

## Methods

| Call | Returns |
| --- | --- |
| `get(ref)` | `{ value, version }`; a value never written is `undefined` at version 0 |
| `set(ref, value, { ifVersion?, lasts? })` | `{ isSet, version }`; `isSet` is false when `ifVersion` missed |

`ref` is `{ plugin, key }` as the owner's contract declares it in `PluginState`, with `id` for a family key. `value` is JSON data, never `undefined`.[^cc-2-1-337-types]

```ts
const visits = { plugin: "counter", key: "visits" } as const
const held = await $.state.get(visits)
await $.state.set(visits, (held.value ?? 0) + 1, { ifVersion: held.version })
```

## Rules

- Any plugin reads any value; only its owner writes it.[^cc-2-1-337-types]
- `set` is refused while a `ui.render` hook draws. Write from `onPress` or another event.[^cc-2-1-337-types]
- `plugin` and `key` must be literals in source; only a family member's `id` may be computed.[^cc-2-1-337-types]
- Every `get` within one dispatch reads the same moment.[^cc-2-1-337-types]
- `lasts: "transcript"` (2.1.333) keeps the value with the conversation: a resume or fork brings it back, and `/clear` drops it.[^claude-code-changelog]
- The engine publishes read-only values under `plugin: "engine"`: `mode`, `rules`, `servers`, `focus` and `plugins`.[^cc-2-1-337-reference]

## Pitfalls

- A value kept with `lasts` is in the transcript file, which the model can read and anyone with the file can edit. Check it when it comes back, and put no secret in it.[^cc-2-1-337-reference]
- For values across sessions, use [$.store](/api/store.md).

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
