---
type: Pattern
title: "What survives a reload, and shape"
description: "A reload keeps $.state and $.store but resets module variables and timers; give an atom a shape tag so new code reads an old, differently shaped value as its initial."
tags: [mods, anatomy, hot-reload, state, shape]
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
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# What survives a reload, and shape

Every reload runs `register` and `session.start` again in a fresh environment. Values the engine holds stay. Values the module held do not.[^cc-2-1-337-skill]

| Survives a reload | Starts over |
| --- | --- |
| `$.state`, the session's values | module-level variables |
| `$.store`, values kept across sessions | `$.clock.every` timers (they stop at the reload) |
| | hooks (re-registered by the new `register`) |

`$.clock.after` and `sleep` waits from the old environment end once its in-flight hooks settle.[^cc-2-1-337-reference]

So keep anything a drawing reads in `$.state`, not in a module variable.[^cc-2-1-337-reference]

## New code meets old values

Because state outlives the code, a new version can read a value the old version wrote in a different shape. A shape tag handles this. Declare the key as `Shaped<T>` in the contract, and give its atom a `shape`:[^cc-2-1-337-types]

```ts
// types/index.d.ts
export type Task = { id: string; title: string; done: boolean }
declare module 'claude-code' {
  interface PluginState { todo: { tasks: Shaped<Task[]> } }
}
```

```ts
// hooks/register.tsx
import { atom } from 'claude-code'
import type { Task } from '../types'

const tasks = atom({ plugin: 'todo', key: 'tasks' } as const, [] as Task[], {
  shape: 'tasks-2',
})
```

The atom reads a value stored under any other tag, or under none, as its initial value. Writes carry the new tag.[^cc-2-1-337-reference] When you change the stored shape, change the tag: `tasks-2` becomes `tasks-3`. The bundled pane example uses this pattern for its list of tool calls.[^cc-2-1-337-examples]

## Pitfalls

- An atom with a `shape` on a key not declared `Shaped<T>` does not compile.[^cc-2-1-337-types]
- Keeping state in a module variable looks fine until the first edit, when it silently resets.[^cc-2-1-337-reference]
- A test should seed what an earlier version stored and check the new code copes. See [Seed stored values in a test](/testing/seeding-stored-values.md).[^cc-2-1-337-skill]
- If a reload fails, the previous version stays loaded, with its old values intact.[^cc-2-1-337-reference]

## Related

- [Where dev mods live and when they load](/anatomy/dev-mods-and-hot-reload.md)
- [The files of a mod](/anatomy/files-of-a-mod.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Developing one" and "Drawing: ui.render".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `Atom`, `Shaped`.
[^cc-2-1-337-examples]: Claude Code 2.1.337, plugin-authoring examples: pane.tsx and pane-state.d.ts.
