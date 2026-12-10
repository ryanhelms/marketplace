---
type: Reference
title: "Validate a mod"
description: "claude plugin validate <folder> reads a mod's manifest and module source as the engine will, lists what it hooks and calls, and reports what the engine would refuse; --strict turns warnings into failures."
tags: [mods, testing, validate, cli]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.259", "2.1.290", "2.1.295", "2.1.323", "2.1.333", "2.1.336"]
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Validate a mod

Run `claude plugin validate` early and often. It reads the manifest and the hooks module's source the way the engine will, before any session loads the mod, and reports what it finds.[^cc-2-1-337-reference]

```sh
claude plugin validate ~/.claude/dev-mods/<session-id>/my-mod
claude plugin validate ./my-mod --json
claude plugin validate ./my-mod --strict
```

## What it reports

- **What the module hooks and calls**, and the `$` nouns an `engine.create` hook adds, withholds or replaces.[^cc-2-1-337-reference]
- **Everything the engine would refuse**, with the file, line and part where it can say.[^cc-2-1-337-skill]
- **`$.state` keys** checked against the mod's type contract.[^cc-2-1-337-skill]
- **Gating hooks** (below).[^cc-2-1-337-reference]
- **Names the module registers** at `$.command.register`, `$.tool.register` and `$.agent.register`, and a `Runs` list of commands and servers the plugin's files name. Both arrived in 2.1.333.[^claude-code-changelog]
- **The marketplace file**, when one sits beside the manifest; it reads all three in one run.[^cc-2-1-337-reference]

## Notes, warnings and failures

The lists of hooks, calls and nouns are **notes**. They appear under `notes` in the JSON report and fail nothing.[^cc-2-1-337-reference] Some findings are **warnings**: type-check findings since 2.1.323, and files in a `bin/` folder since 2.1.336. `--strict` fails on warnings.[^claude-code-changelog] A missing README install line only prints advice and never changes the exit code, even with `--strict`.[^claude-code-changelog]

## Gating hooks

Under what the module hooks, validate names each hook at a site whose answer can refuse what was asked: `tool.call`, `prompt.submit`, `command.run`, a call on `$` and others. Each line says `gating hook with .catch:` or `gating hook without .catch:`. The JSON report lists them as `gatingHooks`.[^cc-2-1-337-reference]

This is a fact, never a warning. A gating hook without `.catch` that fails is skipped, so what it judged goes on. Decide for each guard whether that is acceptable.[^cc-2-1-337-reference] See [Hook failure, budgets and .catch](/anatomy/hook-failure-and-catch.md).

A `command.run` hook that answers only its own literally named command reads `answers its own command:` instead, and is not a gate.[^cc-2-1-337-reference]

## Pitfalls

- Validate knows the mod, not a session. A plugin above can skip or change any of your hooks at run time. Check whether a hook ran in the session's debug log.[^cc-2-1-337-reference] See [Failure lines and the debug log](/testing/failure-lines-and-debug.md).
- Validate does not inspect the logic of `register`: guards, loops and helpers around `on` pass. A loop that registers the same hook twice passes here and fails at load.[^cc-2-1-337-reference]
- It is a check, not a security boundary.[^cc-2-1-337-reference]

## Related

- [Type-check a mod](/testing/type-checking.md)
- [The files of a mod](/anatomy/files-of-a-mod.md)
- [Add or withhold a $ noun with engine.create](/anatomy/engine-create-nouns.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md: "Checking it".
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md.
[^claude-code-changelog]: Claude Code changelog, 2.1.259 to 2.1.336.
