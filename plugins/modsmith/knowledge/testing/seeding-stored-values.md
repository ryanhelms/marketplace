---
type: Technique
title: "Seed stored values in a test"
description: "To prove new code copes with what an earlier version stored, answer state.get from a test hook, or start mock.store with entries, before mounting the mod."
tags: [mods, testing, state, store, shape]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# Seed stored values in a test

`$.state` and `$.store` outlive a reload, so a new version of a mod meets values the old version wrote. The skill asks for tests that seed what an earlier version stored.[^cc-2-1-337-skill] There are two ways to seed.

## Seed $.state by answering state.get

The test's `on` registers hooks beneath the mod. A `state.get` hook there answers the mod's read with whatever an older version might have left. The bundled pane test does this to check that a value in an old shape is declined.[^cc-2-1-337-examples]

```tsx
import { expect, test } from 'claude-code/testing'

// The todo mod's pane, as the engine would ask for it.
const TODO_PANE = {
  plugin: 'todo',
  component: 'Pane',
  requestId: 'todo',
  props: {
    title: 'Todo', isFocused: true, bodyColumns: 72, placement: 'inline',
    scroll: { offset: 0, bodyRows: 6 }, view: {},
  },
} as const

test('a list stored before the shape change reads as empty', async ($, on) => {
  // An older version kept bare strings, with no shape tag.
  on('state.get', () => ({ value: { value: ['buy milk'], version: 3 } }))

  const ui = await $.ui.mount({ ...TODO_PANE, surface: 'terminal' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('Nothing to do.')
  await ui.unmount()
})
```

The answer has the event's result shape: `{ value: { value, version } }`. Because the stored value carries no shape tag, an atom with `shape` reads it as its initial. See [What survives a reload, and shape](/anatomy/reload-and-shape.md).

## Seed $.store with mock.store

For values kept across sessions, `mock.store(on, entries)` answers `$.store` from memory. It handles `get`, `set`, `delete` and `keys`, and starts with the entries you pass.[^cc-2-1-337-types]

```ts
import { mock, test } from 'claude-code/testing'

test('reads last week’s settings', async ($, on) => {
  mock.store(on, { 'todo.sort': 'oldest-first' })
  // ...start the session, mount, assert
})
```

## What to check

- The mod draws something sensible, not a crash, for each old shape you have shipped.
- The mod writes the new shape after the first change, so the old value is not read again.

## Pitfalls

- Register seed hooks before the test's first call on `$`. That first call loads the plugins.[^cc-2-1-337-types]
- Without a seed, the kit's own `$.state` starts empty, which only tests a fresh install.[^cc-2-1-337-types]

## Related

- [What a plugin test holds](/testing/plugin-test.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md: "Checking it".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `Mock`, `TestBody`.
[^cc-2-1-337-examples]: Claude Code 2.1.337, plugin-authoring examples: pane.test.tsx.
