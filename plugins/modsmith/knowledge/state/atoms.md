---
type: Technique
title: "Atoms and redraws"
description: "How a mod keeps the values a drawing reads: atom, read and update from 'claude-code', how a write redraws exactly the readers, and derive and memberOf for computed and per-instance values."
tags: [mods, state, atoms, ui]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.337"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Atoms and redraws

Keep any value a drawing reads in an **atom**: `atom(ref, initial)` names it, `read($, atom)` reads it while drawing, and `update($, atom, fn)` changes it from a handler or another event. The write redraws every drawing that read it, and nothing else[^cc-2-1-337-skill]. Do not keep such values in module variables: a hot reload loses those[^cc-2-1-337-reference].

All five helpers come from one import: `import { atom, read, update, derive, memberOf } from 'claude-code'`[^cc-2-1-337-types].

## atom

`atom(ref, initial, options?)` builds a frozen description and calls nothing. `ref` is `{ plugin, key }` with both as literals. While nothing is written, a read answers `initial`, so it is never `undefined`[^cc-2-1-337-types]. The optional `{ shape }` tag is for migrating stored values; see [Reloads and shape](/state/reloads-and-shape.md).

```ts
const count = atom({ plugin: 'clicker', key: 'count' } as const, 0)
```

## read

`read($, source)` answers an atom's value (its initial while absent), a derived value, or the value under a plain reference. Made while a `ui.render` hook draws, it subscribes that drawing: a later write draws it again, with no `$.ui.invalidate`[^cc-2-1-337-types].

## update

`update($, atom, fn)` reads the value, runs `fn` inside the plugin's environment, writes the result with `ifVersion`, and retries if the version has moved on. It resolves to what it wrote[^cc-2-1-337-types]. Use it in every handler, never `$.state.set(ref, captured + 1)`: two presses before a redraw both land[^cc-2-1-337-reference].

```ts
on('ui.render', { component: 'Pane', requestId: 'clicker' }, async ($, e) => {
  const { Box, Text, Button } = $.ui.resolve(e)
  const n = await read($, count)
  return (
    <Box>
      <Text>Clicked {n} times </Text>
      <Button key="add" label="+1" onPress={() => update($, count, v => v + 1)} />
    </Box>
  )
})
```

The bundled pane example writes with `update` from `tool.call` and reads with `read` in its `Pane` hook[^cc-2-1-337-examples].

## derive and memberOf

- `derive(sources, fn)` describes a value computed from atoms and references. `read` runs `fn` again only when a source's version moved, and reading it while drawing subscribes to every source[^cc-2-1-337-types].
- `memberOf(family, e)` picks the member of a `StateFamily` for the instance being drawn, keyed by `e.requestId`, such as one open flag per row[^cc-2-1-337-types].

```ts
const open = await read($, memberOf(isOpen, e))
```

## Redraw rules

- A write redraws exactly the readers, at the redraw rate[^cc-2-1-337-types].
- A render hook never writes. `$.state.set` while drawing is refused; write from `onPress`, another handler, or another event[^cc-2-1-337-reference].
- Every value an atom names must be declared in the mod's contract. See [The state type contract](/state/type-contract.md).

## Pitfalls

- Never write from a value a closure captured at draw time; `update` re-reads for you[^cc-2-1-337-reference].
- `plugin` and `key` must be literals in source. Only a family member's `id` may be computed[^cc-2-1-337-types].
- 2.1.337 fixed a bug where a press or typed text was lost if the mod redrew while a hook was still running[^claude-code-changelog].

Related: [`$.state` in a session](/state/session-state.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
