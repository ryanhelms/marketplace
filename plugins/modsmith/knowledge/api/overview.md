---
type: Reference
title: "The shape of $"
description: "What the engine interface $ is, how its calls are spelled, which calls work in which events, and what a hook may not do."
tags: [mods, api, engine-interface, hooks]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
since: "2.1.287"
changed_in: ["2.1.323", "2.1.335", "2.1.339"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# The shape of $

`$` is the first argument of every hook, `($, e, next)`. It is the mod's only way out of its sandbox: the hooks module has no DOM and no Node, so files, processes, the network, the model and the screen are all reached through `$`.[^cc-2-1-337-skill] The type is `EngineInterface`, which extends `CoreEngineInterface`; a plugin can add its own noun by declaration merging.[^cc-2-1-337-types]

## Noun, then method

Every call is spelled `$.<noun>.<method>(...)`, for example `$.fs.read("a.md")` or `$.ui.toast("done")`. `$` is frozen and flat. Most methods return a promise; a few display calls (`$.ui.status`, `$.ui.toast`, `$.ui.log`) return nothing. `$.plugin` is plain data, not a call: `$.plugin.name` and `$.plugin.root`.[^cc-2-1-337-types]

The core nouns at 2.1.337: `ui`, `theme`, `model`, `audio`, `mcp`, `session`, `turn`, `prompt`, `tool`, `command`, `config`, `telemetry`, `agent`, `fs`, `store`, `state`, `clock`, `http`, `process`, `settings`, `env`, `vcs` and `wasm`. The [index](/api/index.md) links one concept per noun.

Many calls are dispatched as the event of the same name. `$.tool.call` raises `tool.call`, so other plugins' hooks can rewrite or refuse it. The calling plugin's own hooks are skipped on its own call.[^cc-2-1-337-types]

## Which calls work where

| Where | What holds |
| --- | --- |
| `register(on, options)` | No `$` yet. Add hooks with `on`. |
| `engine.create` hook | `$` is empty; every property is typed `never`. Read the built interface from `await next(e)`. |
| `session.start` hook | The place to call `$.tool.register`, `$.agent.register` and `$.command.register`; the first two reject before the session binds. You may also call `on()` here (2.1.335). |
| `ui.render` hook | `$.state.set` is refused while drawing. Write from `onPress` or another event. |
| `prompt.submit` hook | The only place `$.prompt.media` answers. |
| A hook the turn or session start waits on | `$.command.run` rejects. |
| While a turn runs | `$.session.compact` rejects. |
| The person's own input (a press, a typed command) | Needed by `$.ui.view` and by `$.ui.scroll` to a transcript row. |

Until its folder is trusted, a background session rejects any call that would start a program, run a tool, a command or an agent, move or delete a file, or change a variable or a setting.[^cc-2-1-337-types]

## What a hook may not do

- **Run long.** A hook has a budget per dispatch: 10 seconds, or 40 seconds in a build with no JIT. A `.catch` handler gets 1 second more. Time spent waiting on `next` or a `$` call does not count, but `$.clock.sleep` does.[^cc-2-1-337-types]
- **Expect to block by failing.** A hook that throws, overruns or answers the wrong shape is skipped, and the rest of the chain runs. A guard needs a `.catch` that refuses in its place.[^cc-2-1-337-reference]
- **Change `$` outside `engine.create`.** Adding or withholding a noun is done only by a hook on `engine.create` by name; a glob there only observes (2.1.323).[^cc-2-1-337-reference]
- **Write another plugin's state.** A plugin writes only its own `$.state` values.[^cc-2-1-337-types]
- **Outlive its dispatch.** Work that must keep going starts in `session.start` and runs on `$.clock` timers.[^cc-2-1-337-reference]

## Pitfalls

- 2.1.339 runs a mod's own code without a JIT, so heavy work is slower.[^claude-code-changelog] By the 2.1.337 types' rule, a build with no JIT gives hooks the 40-second budget; check `HookBudget` in your build's types.[^cc-2-1-337-types]
- Shapes on `$` are the engine's own, not the Messages API's. Grep the types for the exact name before you call it.[^cc-2-1-337-reference]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^cc-2-1-337-skill]: Claude Code 2.1.337 `SKILL.md`.
[^claude-code-changelog]: Claude Code changelog.
