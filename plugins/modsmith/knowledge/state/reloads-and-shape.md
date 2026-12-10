---
type: Technique
title: "Reloads and shape"
description: "What survives a hot reload of a mod and what starts over, and how the shape tag on an atom lets new code decline a value that old code stored."
tags: [mods, state, reload, migration]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.304"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Reloads and shape

A hot reload runs `register` and `session.start` again in a fresh environment. `$.state` and `$.store` stay; the module's own variables start over[^cc-2-1-337-skill]. So new code meets values old code wrote. When the meaning of a stored value changes, bump the atom's `shape` tag and the new code reads the old value as absent.

## What survives a reload

| Kept | Starts over |
| --- | --- |
| `$.state` values, at their versions | Module-level variables |
| `$.store` keys | `$.clock.every` timers (they stop) |
| Values kept with `lasts: 'transcript'` | `after` and `sleep` waits, once in-flight hooks settle |
| | Hooks: `register` adds them again |

Timers and waits are from the reference and the types[^cc-2-1-337-reference][^cc-2-1-337-types]. A reload raises no `session.end`[^cc-2-1-337-reference]. If the reload fails, the previous version stays loaded[^cc-2-1-337-reference]; since 2.1.304 its tools and commands stay too[^claude-code-changelog].

So: anything a drawing shows goes in `$.state`, never a module variable. A counter kept in a `let` is fine only when losing it at a reload is harmless.

## shape: declining old values

Give the atom a tag with `{ shape }`, and declare its key `Shaped<T>` in the contract[^cc-2-1-337-types]:

```ts
// before: items were strings
const items = atom({ plugin: 'todo-pane', key: 'items' } as const, [], { shape: 'items-1' })
```

```ts
// after: items are { text, done } objects, so the tag changes
const items = atom({ plugin: 'todo-pane', key: 'items' } as const, [], { shape: 'items-2' })
```

A value stored under any other tag, or none, reads as the atom's `initial`. Writes carry the new tag[^cc-2-1-337-reference]. The engine keeps whole what the old code wrote; the tag is only how the new code declines it[^cc-2-1-337-types].

Bump the tag whenever the code's idea of the value changes: a field added, renamed or retyped. The bundled pane example tags its list `calls-1` for that reason[^cc-2-1-337-examples], and theme-examples tags its theme choice the same way[^official-theme-examples-0-6-0].

`shape` declines; it does not convert. To carry old data forward, read the old key or tag yourself before writing the new one.

## Test the old value

A test can stand for what an earlier version stored. The bundled pane test hooks `state.get` to answer an old-shaped value, then checks that the pane shows its empty state[^cc-2-1-337-examples]. Run tests with `claude plugin test <mod folder>`[^cc-2-1-337-skill].

## Pitfalls

- Your edit first runs after your answer, when the turn ends. A hook of it that fails comes back as a notice at your next turn[^cc-2-1-337-reference].
- Only changed modules hear `session.start` after a reload, unless a module hooks `engine.create` or `plugin.register`[^cc-2-1-337-types].
- `$.store` has no shape tag. Version its keys yourself, such as `prefs-2`.

Related: [Atoms and redraws](/state/atoms.md), [The state type contract](/state/type-contract.md), [`$.store` across sessions](/state/store.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
[^official-theme-examples-0-6-0]: [theme-examples 0.6.0 (Anthropic, Apache-2.0)](/sources/official-theme-examples-0-6-0.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
