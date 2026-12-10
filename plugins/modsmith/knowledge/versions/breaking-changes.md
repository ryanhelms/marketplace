---
type: Reference
title: "Breaking and behaviour changes for mods"
description: "Every changelog change since mods launched that a mod author must react to, with the version and what to do."
tags: [mods, versions, breaking-changes, upgrade]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.289", "2.1.290", "2.1.292", "2.1.299", "2.1.301", "2.1.311", "2.1.318", "2.1.321", "2.1.323", "2.1.325", "2.1.327", "2.1.333", "2.1.334", "2.1.335", "2.1.336", "2.1.339"]
sources:
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Breaking and behaviour changes for mods

Use this table to move a mod to a newer build. Each row can make a mod fail, refuse to load, or act differently. Start at your old build. Permission and approval changes are excluded from this bundle.[^claude-code-changelog]

| Version | Change | What to do |
| --- | --- | --- |
| 2.1.290, 2.1.292 | A `prompt.submit`, `config.set`, `state.set`, `env.set` or `agent.spawn` hook that drops or denies after `next(e)` is reported as failed. | Decide before you call `next(e)`. |
| 2.1.292 | A failed `expect` inside a test's hook fails the test. | Fix tests that passed by accident. |
| 2.1.292 | A top-level `var` declared again or reassigned refuses the module. | Use `const` or `let`. |
| 2.1.299 | `bold` on `Text` is deprecated. | Use `weight`. |
| 2.1.299 | Test render roots carry `part: { plugin }`; a served `$` method has ten seconds. | Update exact-tree assertions. |
| 2.1.299 | `turn.start` also hears subagents and teammates. | Check `e.agentId`; it is absent on the main loop. |
| 2.1.289, 2.1.292, 2.1.299 | `agent.spawn` fires for teammates, workflow agents, and resumes (`resume` on the event). | Check which kind of spawn you got. |
| 2.1.301 | A `.catch` runs only when its hook throws or times out. | Don't rely on `.catch` for any other case. |
| 2.1.301 | `$.env.set` resolves with `{}` or `{ deny }`. | Check for `deny`. |
| 2.1.311 | `DISABLE_COMPACT` via `$.env.set` can only turn compaction off. | Don't rely on it to turn compaction on. |
| 2.1.318 | `prompt.submit` attachments stay in the user's turn. | Recheck prompts that expected a system message. |
| 2.1.321 | Headless sessions hot-reload mods in `.claude/skills`. | Set `CLAUDE_CODE_PLUGIN_DIR_WATCH=0` to turn it off. |
| 2.1.323 | Wildcard `engine.create` hooks only observe; validate fails other spellings. | Hook `engine.create` by name, in the accepted form. |
| 2.1.323 | A plugin's `agent` setting is deprecated. | Remove it. |
| 2.1.325 | Nested `.claude/skills` in a `--plugin-dir` plugin no longer load from a parent folder. | Start Claude Code in the plugin folder. |
| 2.1.327 | `$.model` calls fail at once at a usage limit. | Catch the error. |
| 2.1.333 | `/compact` output reaches `session.append` on door `compaction`. | Match `compaction`, not `command`. |
| 2.1.333 | `*` and `session.*` hooks hear `session.load` and `session.state`. | Check `next.event` before acting. |
| 2.1.333 | A resume reuses a `prompt.attachment` hook's earlier answer. | Call `$.ui.invalidate('prompt.attachment')` to be asked again. |
| 2.1.333 | `next.origin` gains `pluginId` and `isOfficial`. | Update exact origin comparisons in tests. |
| 2.1.334 | A SessionStart hook can be heard twice. | Make it idempotent. |
| 2.1.335 | In cloud sessions, `../` out of the plugin folder fails. | Keep files inside the plugin. |
| 2.1.336 | Files in `bin/` fail `validate --strict`. | Move them out. |
| 2.1.339 | Mod code runs without a JIT. | Keep hooks light; split heavy work. |

The 2.1.337 types already give a hook a 40-second budget in a build with no JIT, and 10 seconds otherwise. Past the budget the hook counts as absent.[^cc-2-1-337-types] The 40-second budget probably applies from 2.1.339, but this bundle cannot confirm it. Check `HookBudget` in your own build's types.

For rules that keep one mod working across several builds, see [Which build am I on](/versions/which-build.md#spanning-several-builds).

[^claude-code-changelog]: Claude Code changelog, entries 2.1.287 to 2.1.340.
[^cc-2-1-337-types]: Claude Code 2.1.337 types: `HookBudget`.
