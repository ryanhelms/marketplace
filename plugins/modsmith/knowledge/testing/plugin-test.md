---
type: Reference
title: "What a plugin test holds"
description: "claude plugin test <folder> runs the mod's *.test.ts files against the real engine; each test gets the engine's $ and an on whose hooks stand in for the engine beneath the mod."
tags: [mods, testing, plugin-test, cli]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.292", "2.1.299"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# What a plugin test holds

`claude plugin test <mod folder>` runs the mod's `*.test.ts` and `*.test.tsx` files against the engine itself. The plugin loads from its folder through the engine's own host.[^cc-2-1-337-reference]

```sh
claude plugin test ./my-mod
```

## Anatomy of a test

Import from `claude-code/testing`: `test`, `describe`, `expect`, `mock` and `tier`.[^cc-2-1-337-types]

```tsx
import { expect, test } from 'claude-code/testing'

const ROW = {
  plugin: 'counter',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 2,
    bodyColumns: 60, scroll: { offset: 0, bodyRows: 2 }, view: {},
  },
} as const

test('the band shows the count', async ($, on) => {
  // Any hook registered with `on` here sits beneath the mod and stands for the engine.
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...ROW, surface })
    expect((await ui.find({ type: 'Text' }))?.text).toBe('0 items')
    await ui.unmount()
  }
})
```

The body gets two things:[^cc-2-1-337-types]

- **`$`**, the engine's own interface. Calls on it run through the mod's hooks.
- **`on`**, a registrar whose hooks sit beneath every plugin. Nothing else is beneath them, so what they answer reaches the mod as if the engine said it.

The kit itself answers beneath `$.state`, `ui.render`, `$.ui.invalidate` and `session.append`. Anything else with no test hook beneath it throws, naming the event.[^cc-2-1-337-types] Register hooks before the first call on `$`, which is what loads the plugins.[^cc-2-1-337-types]

## Drawing and acting

`$.ui.mount({ plugin, surface, component, props })` draws a component through the mod on a surface the test names. Never assume a surface. The returned drawing offers `find`, `press`, `input`, `key` and `unmount`, typed by that surface's element table.[^cc-2-1-337-types] Each act resolves only after the chain and the handler's work settle, so assert straight after the `await`.[^cc-2-1-337-reference] Loop the body over several surfaces to show the mod does not depend on one.[^cc-2-1-337-reference]

The kit checks hooks and trees under each surface's rules, not any surface's paint.[^cc-2-1-337-reference]

## Options, tier and time

- `test(name, { options }, body)` gives the mod its `userConfig` values, read as stored settings. Left out, the mod gets its manifest defaults.[^cc-2-1-337-types]
- `tier('append')` at the top of a file loads the mod in that tier; `user` is the default.[^cc-2-1-337-types]
- A test fails after 5000 ms unless it passes `timeoutMs`.[^cc-2-1-337-types]
- `mock.clock`, `mock.store`, `mock.env` and `mock.session` answer those nouns from memory.[^cc-2-1-337-types]

The bundled `pane.test.tsx` and `menu.test.tsx` show full tests of a pane and a context menu.[^cc-2-1-337-examples]

## Pitfalls

- Since 2.1.292, the test fails, instead of silently passing, when an `expect` fails inside a hook the test registered or when the engine refuses a stub's answer.[^claude-code-changelog]
- Since 2.1.299, each mod's `Box` or `Text` root in a `ui.render` tree carries `part: { plugin }`. Exact-tree assertions must include it.[^claude-code-changelog]
- Test files run like hooks: no file system, network or process access.[^cc-2-1-337-types]
- A test cannot stand in for a person approving something; the kit refuses that.[^cc-2-1-337-reference]

## Related

- [Seed stored values in a test](/testing/seeding-stored-values.md)
- [userConfig options](/anatomy/user-config.md)
- [JSX, h and surfaces](/anatomy/jsx-and-surfaces.md)

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Developing one".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: module `claude-code/testing`.
[^cc-2-1-337-examples]: Claude Code 2.1.337, plugin-authoring examples.
[^claude-code-changelog]: Claude Code changelog, 2.1.292 and 2.1.299.
