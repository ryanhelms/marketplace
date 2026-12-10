---
type: Specification
title: "Add or withhold a $ noun with engine.create"
description: "A mod adds a noun to $, or withholds one, by hooking engine.create by name in the single form claude plugin validate accepts."
tags: [mods, anatomy, engine-create, nouns]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.323"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Add or withhold a $ noun with engine.create

`engine.create` is the event where `$` itself is built. A hook on it, named exactly, can add a new noun for other mods to call, or withhold nouns from the mods beneath it.[^cc-2-1-337-reference]

## The one accepted form

`claude plugin validate` reads this hook from its source text, so it accepts only one spelling:[^cc-2-1-337-reference]

```ts
on('engine.create', async ($, e, next) => {
  const { process, ...beneath } = await next(e)
  return { ...beneath, timer: makeTimer() }
})
```

Other statements may sit between those two lines, as long as none of them returns.

| Goal | Return or destructure | Validate's note |
| --- | --- | --- |
| New noun | spread `beneath` first, then the noun | `adds to $: timer` |
| New noun only if missing | the noun first, then spread `beneath` | `adds to $ unless it's there: timer` |
| Hide named nouns | name each one in the `const { ... }` pulled from `await next(e)`, keep a plain rest, never read them | `withholds from $: process` |
| Hide all of `$` | leave out the `next` parameter and return an object literal | `withholds from $: everything beneath it` |
| Leave `$` alone | return `next(e)` or its awaited value | `nothing` |

[^cc-2-1-337-reference]

Inside this hook `$` throws. Read what is beneath only through the one bound name, as `beneath.noun.method(...)`, or `beneath.plugin.root` and `beneath.plugin.name`.[^cc-2-1-337-reference]

## Rules

- Hook `engine.create` by name. Since 2.1.323, a glob such as `*` or `engine.*` only observes it: its answer changes nothing.[^claude-code-changelog]
- One `engine.create` hook per module.[^cc-2-1-337-reference]
- A noun's value must be a call or a name, not a literal, function or class written inline.[^cc-2-1-337-reference]
- Writing over an existing noun (`replaces on $:`) is refused, and the module unloads. Two plugins adding the same name are only caught in a session, where one of them unloads.[^cc-2-1-337-reference]
- A withhold is refused in the `user` and `builtin` tiers, which unloads the module.[^cc-2-1-337-reference] See [Tiers and hook order](/anatomy/tiers-and-order.md).

## Pitfalls

- Any other spelling fails validate with the file, line and part. Validate then prints no noun lines, and `claude plugin publish` and `claude plugin tag` refuse the plugin. An installed copy still loads.[^cc-2-1-337-reference]
- Validate is a check, not a security boundary: a module that never went through it can change `$` in any spelling.[^cc-2-1-337-reference]
- A hook that throws or returns nothing here unloads the mod. At a reload, the previous version stays loaded instead.[^cc-2-1-337-reference]

## Related

- [Plugin dependencies and noun contracts](/anatomy/dependencies-and-nouns.md)
- [Validate a mod](/testing/validate.md)

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "The types are the reference".
[^claude-code-changelog]: Claude Code changelog, 2.1.323.
