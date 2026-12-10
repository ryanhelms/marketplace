---
type: Technique
title: "Hook failure, budgets and .catch"
description: "A hook that throws, returns a wrong shape or overruns its time budget is skipped; a .catch on its registration answers in its place, which a hook that guards should always have."
tags: [mods, anatomy, catch, budget, errors]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.339"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Hook failure, budgets and .catch

A hook fails when it throws, returns a value the event refuses, or runs past its time budget. A failed hook is skipped, and the chain carries on as if it were absent, unless its registration has a `.catch` handler that answers instead.[^cc-2-1-337-reference]

## The budget

Each hook has a budget per dispatch, counted on its own time only. The clock stops while the hook waits on `next(e)` or on a `$` call, so a slow model call costs it nothing.[^cc-2-1-337-types]

| Budget | Value in 2.1.337 types |
| --- | --- |
| A hook's own time | 10 s; 40 s in a build with no JIT |
| A `.catch` handler's grace | 1 s, fresh from when it is called |
| Running on after an abort | 5 s, then reported as lingering |

[^cc-2-1-337-types]

`next.budget` reads the live values. `engine.create` has no budget.[^cc-2-1-337-types] Since 2.1.339 a mod's code runs without a JIT; see [The no-JIT change in 2.1.339](/anatomy/no-jit-2-1-339.md).[^claude-code-changelog]

## Guards need a .catch

A guard is a hook whose answer can refuse something: a tool call, a prompt, a command, a setting. Without a `.catch`, a guard that crashes lets through what it was meant to judge.[^cc-2-1-337-reference]

`.catch` takes a handler with the same `($, e, next)` shape. `next.called` says whether the failed hook had already called `next`:[^cc-2-1-337-reference]

```ts
on('tool.call', { tool: 'Write' }, ($, e, next) =>
  isInsideVendor(e.file_path) ? { deny: 'vendor/ is read-only here' } : next(e),
).catch(($, e, next) => {
  if (next.called) return next(e) // replays the settled result; nothing runs twice
  return { deny: 'the vendor guard failed, so the write is refused' }
})
```

Where `next` was already called, `next(e)` in the handler replays what that call settled to. So judge before you call `next`.[^cc-2-1-337-reference] `next.error` tells the handler why the hook failed: `throw` or `timeout`, with a message.[^cc-2-1-337-types]

## Pitfalls

- A handler that itself throws, or runs past its grace, leaves the hook skipped as if it had no handler.[^cc-2-1-337-reference]
- `claude plugin validate` lists every hook at a gating site as `with .catch` or `without .catch`. That is a fact, not a warning: decide which each guard should be. See [Validate a mod](/testing/validate.md).[^cc-2-1-337-reference]
- A skipped hook shows as a dim transcript line while hot reloading, else only in the debug log. See [Failure lines and the debug log](/testing/failure-lines-and-debug.md).[^cc-2-1-337-reference]

## Related

- [The hook shape and next](/anatomy/hook-shape-and-next.md)
- [register and on](/anatomy/register-and-on.md)

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Developing one".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `HookBudget`, `HookFailure`, `Registration`.
[^claude-code-changelog]: Claude Code changelog, 2.1.339.
