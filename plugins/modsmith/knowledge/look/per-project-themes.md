---
type: Pattern
title: "Pattern: per-project themes (theme-examples)"
description: "How Anthropic's theme-examples plugin keeps one theme choice per project or per session in $.store, reapplies it at session.start and each prompt, and lets a /custom-theme command set or clear it."
tags: [mods, look, theme, store, pattern, t3]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T3
stability: undocumented
verified_on: "2.1.337"
sources:
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
---

# Pattern: per-project themes (theme-examples)

A theme is display only and is gone after `--resume`, so a mod that wants a look to stick must store the choice and set it again each session.[^cc-2-1-337-types] Anthropic's theme-examples plugin stores one choice per project, with a per-session override. Copy its shape when your look should follow a repository.[^official-theme-examples-0-6-0]

## Where the choice lives

- **Project choice**: in `$.store` (shared across sessions) under a key made from the project's root, with a `project:` prefix.
- **Session choice**: in `$.store` under a `session:` key, so it survives a reload and a new process. Old session keys are trimmed so they do not pile up.
- **What this session shows now**: in `$.state`, through an atom, so render hooks redraw when it changes.

`$.state` lasts for the session and `$.store` across sessions; both outlive a hot reload, while module variables do not ([state](/state/index.md)).[^cc-2-1-337-skill]

## A key that survives worktrees

The project key is not just the working folder. A small helper resolves the repository root, follows links to a real path, and maps a linked git worktree to its main tree, so every worktree of one project shares one choice. Each step that fails falls back to a simpler key, so the theme never fails for lack of a perfect key.

## When it applies

1. `session.start` registers the command, drops any half-finished preview left by an earlier load, then follows the stored choice and sets the theme.
2. `prompt.submit` follows the choice again, so a change made in another session of the same project arrives at this session's next turn. It always passes the prompt on: a fault here must never cost the person their prompt.

Both steps run inside a helper that catches and logs errors, so a bad store never blocks the window.

## The command

`/custom-theme <name>` applies a theme to the project. A trailing `session` applies it to this session only. `off` clears, `list` names every theme, and no argument places a picker card in the transcript (or the band, where placed rows do not draw). An unknown name gets the nearest match. Each reply says whether the theme is for light or dark windows. See [Setting a theme](/look/theme-set.md).

Clearing calls `$.theme.clear()` only because the person asked.

## Pitfalls

- Writes are ordered so a failure leaves a consistent state: the session key first, then the project key, restoring the old value if a write fails.
- Read the project key fresh each turn; the worktree layout can change.
- A store key is shared by every session, so pick a prefix no other mod will use.

[^official-theme-examples-0-6-0]: theme-examples 0.6.0, `hooks/register.tsx` and `hooks/project-key.ts`, read 2026-12-08.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `theme.set`, `theme.clear`.
[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "What happens when the turn ends".
