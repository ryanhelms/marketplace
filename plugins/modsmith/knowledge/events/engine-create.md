---
type: Reference
title: "engine.create"
description: "The engine.create event: how a mod adds a noun to $ for other mods to call, the one spelling validate accepts, and why a failure here unloads the plugin."
tags: [mods, events, engine, nouns]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.292", "2.1.323"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# engine.create

`engine.create` runs during the build of `$`, once each time the plugin loads or reloads, ahead of all its other hooks. `next(e)` resolves to `$` as built so far[^cc-2-1-337-types]. Hook it to add a noun to `$`, such as `$.tally`, that other mods can call. It is unlike every other event, so read the pitfalls first.

## Input and result

`e.plugins` lists the modules this fold builds, outermost first[^cc-2-1-337-types]. The result is the new `$`: the nouns beneath, plus any you add.

## The one accepted spelling

`claude plugin validate` reads the hook's text and accepts one form[^cc-2-1-337-reference]:

```ts
on('engine.create', async ($, e, next) => {
  const beneath = await next(e)
  return { ...beneath, tally: makeTally() }
})
```

| To do this | Write | Validate says |
| --- | --- | --- |
| Add a noun | `{ ...beneath, tally }` | `adds to $: tally` |
| Add unless present | `{ tally, ...beneath }` | `adds to $ unless it's there: tally` |
| Withhold by name | destructure `await next(e)` with `const`, naming the noun as a plain key beside a rest element | `withholds from $: ...` |
| Withhold everything | a hook with no `next` returning an object literal | `withholds from $: everything beneath it` |
| Nothing | `return next(e)` | `nothing` |

Any other shape fails validate with the file and line: a second `next`, `next` in a branch, a computed key, a method, a literal as a noun's value, a matcher, a generator, a second `engine.create` hook[^cc-2-1-337-reference]. `claude plugin publish` and `claude plugin tag` refuse such a module.

## Who may withhold

Only a mod in the `prepend` or `append` tier may withhold a noun. In `user` or `builtin` the fold refuses a withhold and unloads the module[^cc-2-1-337-reference]. Replacing a noun another plugin added fails in any tier[^cc-2-1-337-types].

## A noun's contract and events

A plugin that adds a noun ships its types in one self-contained `.d.ts`, named by `types` in `plugin.json`. It declares the noun on the engine's interface: `declare module 'claude-code' { interface EngineInterface { tally: Tally } }`[^cc-2-1-337-reference]. A plugin that calls the noun lists the provider under `dependencies`, and the engine lays the provider's contract beside it.

Each method of an added noun becomes an event, answered `{ value }` or `{ deny }`. A hook on it reads the caller on `next.origin`[^cc-2-1-337-types][^cc-2-1-337-reference].

## Gating and failure

There is no budget here[^cc-2-1-337-types]. A hook that throws, answers a wrong shape or replaces a noun does not get skipped: its plugin *unloads*. At a reload, the previous version stays loaded instead[^cc-2-1-337-reference].

## Pitfalls

- `$` throws inside this hook. Read only `beneath.noun.method(...)`, `beneath.plugin.root` and `beneath.plugin.name`[^cc-2-1-337-reference].
- Since 2.1.323 a glob (`*`, `engine.*`) or negated hook only observes this event. Hook it by name to change `$`[^claude-code-changelog].
- A name two plugins both add belongs to the first adder, the innermost when they load together[^cc-2-1-337-types]. Validate cannot see such a clash; in a session the fold unloads one of the two[^cc-2-1-337-reference].
- Since 2.1.292, when a user-installed mod adds a name an organization's plugin also returns, the mod unloads, not the organization's plugin[^claude-code-changelog].
- A loop or helper that runs `on('engine.create', ...)` twice passes validate and is refused at load[^cc-2-1-337-reference].
- Validate's noun lines are a check for authors, not a security boundary[^cc-2-1-337-reference].

Related: [plugin.register](/events/plugin-register.md), [Calls on `$` and classic events](/events/calls-and-classic.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
