---
type: Specification
title: "The state type contract"
description: "How a mod declares every $.state value it keeps: interface PluginState in types/index.d.ts, the types key in plugin.json, StateFamily and Shaped markers, and what claude plugin validate checks."
tags: [mods, state, types, validate]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.299", "2.1.323"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# The state type contract

A mod that keeps values in `$.state` ships a fourth file, `types/index.d.ts`: its type contract. It declares each value in `interface PluginState`, under the mod's name, and `plugin.json` names it as `"types": "./types/index.d.ts"`[^cc-2-1-337-skill]. The contract is the one place the value types are written: the hooks module imports them from `'../types'`.

## The file

```ts
// types/index.d.ts
export type Note = { id: string; text: string }

declare module 'claude-code' {
  interface PluginState {
    'note-pane': {
      notes: Shaped<Note[]>
      isOpen: StateFamily<boolean>
      filter: string | null
    }
  }
}
```

```json
{ "name": "note-pane", "version": "0.1.0", "description": "Notes beside the chat", "types": "./types/index.d.ts" }
```

`PluginState` is keyed by plugin name, then by key. A key's type is what `$.state.get` answers and `$.state.set` takes. The engine's own values stand under `engine`[^cc-2-1-337-types]. The bundled examples ship such a contract beside the pane and band modules[^cc-2-1-337-examples].

## Two markers

- `StateFamily<T>`: one value of type `T` per `id`, such as one flag per drawn row. A reference to it must carry `id: string`, and one without an `id` does not compile. No value has this shape; it only marks the key[^cc-2-1-337-types].
- `Shaped<T>`: the value is kept under a shape tag. Declare a key `Shaped<T>` when its atom names a `shape`; the atom then reads and takes plain `T`[^cc-2-1-337-types]. See [Reloads and shape](/state/reloads-and-shape.md).

## What validate checks

`claude plugin validate` holds every `$.state` key the module names to the contract[^cc-2-1-337-skill]. It can do so because references are literals: `plugin` and `key` written as string literals, used as `as const` constants for nothing but `$.state` calls, the state helpers and a spread that adds a family member's `id`[^cc-2-1-337-reference]. Since 2.1.323 validate also type-checks a TypeScript hooks module; each finding is a warning, and `--strict` fails on it[^claude-code-changelog].

Type-check locally with `tsc -p <mod folder>` once the engine has laid its types in `.claude-plugin/types/`[^cc-2-1-337-skill].

## Sharing a contract

The same file can declare nouns the mod adds to `$`. It must be self-contained, with no import or reference[^cc-2-1-337-reference]. A plugin that depends on yours lists it under `dependencies` in its own `plugin.json` and never copies the file: the engine lays your contract into its `.claude-plugin/types/<plugin>/index.d.ts`[^cc-2-1-337-reference].

## Pitfalls

- Name the contract with `types` in `plugin.json`. A 2.1.299 fix made validate accept a contract at `./types/index.d.ts` with no `types` key, but the skill's instructions still name the key[^claude-code-changelog][^cc-2-1-337-skill].
- A computed `plugin` or `key` cannot be checked. Only a family member's `id` may be computed[^cc-2-1-337-types].
- A key the module uses that the contract does not declare fails validate.

Related: [Atoms and redraws](/state/atoms.md), [`$.state` in a session](/state/session-state.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
