---
type: Reference
title: "config.set and /config rows"
description: "The config.set event: a /config row about to change, from the menu or a plugin, and how a hook clamps or refuses the change; plus config.describe for a row's label."
tags: [mods, events, config, gating]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.292"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# config.set and /config rows

`config.set` fires just before a `/config` row changes, whether through the menu or a plugin's `$.config.set`[^cc-2-1-337-types]. Use it to hold a setting at a value, clamp it into a range, or react to a change. Its partner `config.describe` changes how a row is listed.

The rows include the panel's own (`theme`, `verbose`, `autoCompact`) and each non-secret `userConfig` field a plugin declares, keyed `<plugin>.<field>`. A change to a plugin's own row reloads its module with the new `options`[^cc-2-1-337-reference].

## Input

| Field | Meaning |
| --- | --- |
| `key` | The row: a built-in id, or `<plugin>.<field>`; the matcher key; pinned |
| `value` | What the row is being set to: a boolean, string, number or string list |
| `previous` | What the row holds now; pinned |
| `provider` | Who owns the row: `{ plugin: 'engine', tier: 'core' }`, or the plugin and its tier; pinned |
| `origin` | The person in the menu (`composer`) or a plugin's call; pinned |

## Result

`next(e)` resolves to `{ value }` once the row is written. A hook may instead answer `{ deny: reason }`: the row stays as it is and the menu says why[^cc-2-1-337-types].

## The moves

- **Refuse**: `{ deny }` without `next`.
- **Clamp**: `next({ ...e, value: fixed })`. The value must fit the row's kind; a toggle takes a boolean, and a wrong kind is refused[^cc-2-1-337-types].
- **React**: `await next(e)`, then act on the written value.

```ts
on('config.set', { key: 'verbose' }, ($, e, next) =>
  e.value === false ? { deny: 'verbose output stays on for this team' } : next(e),
).catch(($, e, next) => (next.called ? next(e) : { deny: 'config guard failed' }))
```

## Gating

`config.set` is a gating site. If a guard fails, the engine skips it and writes the row anyway. Give it a `.catch` that answers `{ deny }` when `next.called` is false[^cc-2-1-337-types]. A row a trusted source owns is core's to refuse, whatever a hook answers[^cc-2-1-337-types].

## config.describe

Fires once per row when the menu lists it, and for `$.config.list`. `next(e)` resolves to `{ label, description, isHidden }`. To change the label or description, or to hide the row, pass new values, for example `next({ ...e, isHidden: true })`. Answers are cached until `$.ui.invalidate('config.describe')` or until the set of loaded plugins changes. If a hook fails, the row goes through unchanged[^cc-2-1-337-types].

## Pitfalls

- Since 2.1.292 a deny returned *after* calling `next(e)` is reported as a failed hook, not a refusal. Decide before you call `next`[^claude-code-changelog].
- Before 2.1.292, `/theme` and the first-run theme step saved a theme before a `config.set` hook was asked[^claude-code-changelog].
- A string field that lists `options` is a picker over exactly those values; a stored value outside them counts as unset[^cc-2-1-337-reference].

Related: [Answering an event](/events/answering.md), [Every event](/events/overview.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
