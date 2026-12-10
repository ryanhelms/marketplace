---
type: Reference
title: "The hook shape and next"
description: "Every hook is ($, e, next); calling next continues to the plugins beneath and the engine, skipping it answers for yourself, and next({ ...e }) rewrites the input."
tags: [mods, anatomy, hook, next]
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
---

# The hook shape and next

Every hook has the same three parameters: `($, e, next)`. Hooks form a chain. Each hook decides whether the rest of the chain runs, and with what input.[^cc-2-1-337-skill]

| Parameter | What it is |
| --- | --- |
| `$` | The engine interface. See [The $ interface](/anatomy/dollar-interface.md). |
| `e` | The event's input: a plain, frozen value. |
| `next` | A function that runs the plugins beneath this one, then the engine's own behaviour, and resolves to the event's result. |

## Three things a hook can do

```ts
// 1. Pass through, and act on the result.
on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
  const result = await next(e)
  $.ui.status(result.isError ? 'last command failed' : undefined)
  return result
})

// 2. Rewrite what the rest of the chain sees.
on('prompt.submit', ($, e, next) => next({ ...e, text: e.text.trim() }))

// 3. Answer without next: nothing beneath runs.
on('tool.call', { tool: 'Edit' }, ($, e, next) =>
  e.file_path.endsWith('.lock') ? { deny: 'lock files are generated' } : next(e))
```

- **Call `next(e)`** to let everything beneath run unchanged. Await it if you need the result.
- **Call `next({ ...e, field })`** to change the input. Each event limits what may change.[^cc-2-1-337-reference]
- **Return without calling `next`** to answer for yourself. The plugins beneath and the engine's default do not run for that event.[^cc-2-1-337-skill]

## e is frozen

Never write to `e`. Spread it into a new object and pass that to `next`.[^cc-2-1-337-skill]

## Streaming events

Two events stream: `turn.step` and `process.spawn`. A hook on either must be an async generator, `async function* ($, e, next) {}`. There, `next(e)` is the stream beneath. `yield* next(e)` forwards it. A `for await` loop over it lets you rewrite chunks one at a time. Yielding without `next` answers alone.[^cc-2-1-337-reference]

## Pitfalls

- A hook that returns a value the event refuses is a failed hook. It is skipped and the chain goes on without it. See [Hook failure, budgets and .catch](/anatomy/hook-failure-and-catch.md).[^cc-2-1-337-reference]
- A streaming hook that fails partway is left where it stood; the stream does not restart.[^cc-2-1-337-reference]
- Skipping `next` on an event other plugins rely on hides it from them. Answer alone only when that is the point.

## Related

- [Matchers](/anatomy/matchers.md)
- [Tiers and hook order](/anatomy/tiers-and-order.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md: "A mod in one paragraph".
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md.
