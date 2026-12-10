---
type: Reference
title: "Tiers and hook order"
description: "Hooks on one event nest in five tiers, prepend, user, append, builtin, core, outermost first; a mod's tier comes from how it loads, and the debug log names hooks a plugin above passed by."
tags: [mods, anatomy, tiers, order, debug]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
---

# Tiers and hook order

When several plugins hook the same event, their hooks nest in a fixed order of five tiers. Earlier tiers sit outside later ones and have more authority. Hooks nest in this order and no other way.[^cc-2-1-337-types]

| Tier | Who is in it |
| --- | --- |
| `prepend` | Plugins an administrator manages, placed first |
| `user` | Every other plugin a person installs, and the mods they write |
| `append` | Plugins an administrator manages, placed after `user` |
| `builtin` | Plugins bundled in the Claude Code binary |
| `core` | The engine's own innermost behaviour |

[^cc-2-1-337-types]

So a mod you write normally sits in `user`. Your hook's `next(e)` runs the rest of `user`, then `append`, `builtin` and finally `core`. A hook in `prepend` runs before yours and decides whether yours runs at all.

## A tier comes from loading, not source

A mod's tier is set by how it is loaded, not by anything in its code. A mod written in the session's dev-mods folder is in `user`, and so are most plugins a person installs.[^cc-2-1-337-types] The rules for how an organization seats plugins are in the `Tier` doc in the types; this bundle does not cover arranging tiers.

## Within one plugin

A plugin's own registrations nest in the order `on` is called: the first is outermost.[^cc-2-1-337-types]

## Seeing that a hook was passed by

`claude plugin validate` knows the mod, not the session. Whether a hook ran is a question for the session.[^cc-2-1-337-reference] Run `claude --debug`. When a plugin above yours continues past your hook, the debug log has a line of this form:[^cc-2-1-337-reference]

```text
<plugin>: <event> bypassed by <plugin> (tier <tier>); beneath runs
```

Repeats in the next ten seconds collapse into one line ending `<count> more times in the last 10s`.[^cc-2-1-337-reference]

## What tier changes for a mod

- Withholding a `$` noun in [engine.create](/anatomy/engine-create-nouns.md) is refused in the `user` and `builtin` tiers, and the module unloads.[^cc-2-1-337-reference]
- In `prepend` or `append`, a withheld noun is left on `$` only as a stub. If another mod calls it, the call fails with `removed by plugin`.[^cc-2-1-337-reference]
- An organization's mods do not have their `$` calls heard by a person's hooks.[^cc-2-1-337-types]

## Pitfalls

- If your hook seems never to run, check the debug log for a `bypassed by` line before debugging your own code.[^cc-2-1-337-reference]
- `claude plugin test` loads the plugin in `user` unless the test file calls `tier()`. See [What a plugin test holds](/testing/plugin-test.md).[^cc-2-1-337-types]

## Related

- [The hook shape and next](/anatomy/hook-shape-and-next.md)
- [Failure lines and the debug log](/testing/failure-lines-and-debug.md)

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `Tier`, `TIERS`, `On`, `tier`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "The types are the reference".
