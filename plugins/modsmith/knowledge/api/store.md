---
type: Reference
title: "$.store: values kept across sessions"
description: "The four $.store methods, get, set, delete and keys, what they return, their 4 MiB limit, and compare-and-set with ifVersion."
tags: [mods, api, store, persistence]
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
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
---

# $.store: values kept across sessions

`$.store` is the mod's own key-value store. It keeps JSON values between sessions and across hot reloads, in a file of the plugin's own under the user's Claude Code configuration folder. Use it for preferences and anything that must outlast the session; use [$.state](/api/state.md) for values a drawing reads. The [State](/state/index.md) folder covers both.[^cc-2-1-337-types][^cc-2-1-337-skill]

## Methods

| Call | Returns |
| --- | --- |
| `get(key)` | the value, or `undefined` when unset |
| `get(key, { isVersioned: true })` | `{ value, version }`; version 0 when unset |
| `set(key, value, { ifVersion? })` | nothing, or `{ isSet, version }` with `ifVersion` |
| `delete(key, { ifVersion? })` | nothing, or `{ isDeleted, version }` with `ifVersion` |
| `keys()` | every key set, in insertion order |

[^cc-2-1-337-types]

```ts
const seen = await $.store.get("tipsSeen", { isVersioned: true })
const count = Number(seen.value ?? 0) + 1
const saved = await $.store.set("tipsSeen", count, { ifVersion: seen.version })
if (!saved.isSet) $.ui.log("tipsSeen changed elsewhere; skipped", { to: "debug" })
```

`ifVersion: 0` writes only while the key is unset, so exactly one session claims it. Compare-and-set arrived in 2.1.333.[^cc-2-1-337-types][^claude-code-changelog] Anthropic's theme-examples mod keeps per-project choices here and prunes old keys with `keys` and `delete`.[^official-theme-examples-0-6-0]

## Limits

- Values are JSON. `get` reads back what `JSON.parse(JSON.stringify(value))` gives: a Date turns into its ISO string, `undefined` fields disappear, and a Map or Set turns into `{}`.[^cc-2-1-337-types]
- `set` rejects a function or a cycle. It also rejects when the whole store would exceed 4 MiB as JSON text.[^cc-2-1-337-types]
- A write holds the store's lock and rejects, writing nothing, when it cannot get the lock in time.[^cc-2-1-337-types]

## Pitfalls

- Sessions share the file, so two sessions can race. Use `ifVersion` where that matters.[^cc-2-1-337-types]
- A versioned `get` may write to give the key a version, so it can reject as a write does.[^cc-2-1-337-types]
- New code meets values an older version stored. Check their shape when you read them.[^cc-2-1-337-skill]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-skill]: Claude Code 2.1.337 `SKILL.md`.
[^claude-code-changelog]: Claude Code changelog.
[^official-theme-examples-0-6-0]: theme-examples 0.6.0, `hooks/register.tsx`.
