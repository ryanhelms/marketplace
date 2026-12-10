---
type: Technique
title: "Failure lines and the debug log"
description: "While a session hot-reloads a mod, a hook that fails or a module that does not load shows as one dim transcript line; claude --debug logs every occurrence and every refused result."
tags: [mods, testing, debug, errors]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.304"]
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Failure lines and the debug log

A mod that seems to do nothing has usually been told why. Look in two places: the dim lines in the transcript, and the debug log.[^cc-2-1-337-reference]

## Dim lines in the transcript

While the session hot-reloads a plugin folder, a failure shows as one dim line in the transcript. It names the plugin, the event and the reason.[^cc-2-1-337-skill] Folders that count are the dev-mods folder once mods are on, and a `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` folder an interactive session watches.[^cc-2-1-337-reference]

Lines appear for:

- a hook that failed and was skipped (said once)
- a hooks module that did not load
- a `ui.render` tree a surface refuses, for example:

```text
<plugin>: ui.render hook skipped: returned the wrong shape (a tree <Component> refuses: <reason>)
```

A skipped render hook costs only itself; the rest of the drawing goes on.[^cc-2-1-337-skill] If the final tree fails, the engine draws its own and the line ends `the engine drew its own`.[^cc-2-1-337-reference]

In any other session, these lines go only to the debug log, as `<plugin>: <line>`.[^cc-2-1-337-skill] A `claude -p` run that prints text reports a `--plugin-dir` module that failed to load once on stderr.[^cc-2-1-337-reference]

## The debug log

Start the session with `--debug`:

```sh
claude --debug --plugin-dir ./my-mod
```

The debug log has a line for every occurrence of a failure and every result the engine refused.[^cc-2-1-337-skill] A skipped hook's log line gives the error's name and message length; the first error's text, cut short, is on the transcript line.[^cc-2-1-337-reference]

The log also records hooks another plugin passed by, as `bypassed by <plugin> (tier <tier>)` lines. See [Tiers and hook order](/anatomy/tiers-and-order.md).[^cc-2-1-337-reference]

## Notices after your turn

When Claude writes the mod, its edit first runs when the turn ends. A hook that then fails comes back as a notice at the next turn.[^cc-2-1-337-reference]

## Pitfalls

- A guard without `.catch` that fails is skipped, and the dim line may be the only sign that what it guards went through. See [Hook failure, budgets and .catch](/anatomy/hook-failure-and-catch.md).[^cc-2-1-337-reference]
- The lines shown when a session-written mod loads, reloads or fails were reworked in 2.1.304. Older builds word them differently.[^claude-code-changelog]
- A failed reload keeps the previous version loaded, so the mod may still behave as before your edit.[^cc-2-1-337-reference]

## Related

- [Validate a mod](/testing/validate.md)
- [What a plugin test holds](/testing/plugin-test.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md: "Checking it and reading what the engine refused".
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md.
[^claude-code-changelog]: Claude Code changelog, 2.1.304.
