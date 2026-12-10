---
title: "Mods in 2.1.333: changed and fixed"
description: "What 2.1.333 changed, improved and fixed for mods, including the compaction door and new events reaching wildcard hooks."
type: Reference
tags: [mods, versions, changelog]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T2
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.333"]
sources:
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Mods in 2.1.333: changed and fixed

This concept covers the changes and fixes in 2.1.333. Several change what existing hooks receive, so read it before you upgrade a mod past 2.1.332. [2.1.333: added](/versions/2-1-333-added.md) lists the new API.[^claude-code-changelog]

## Changed

- What `/compact` prints now reaches `session.append` on door `compaction`. Mods that matched it on door `command` break.
- Existing `*` and `session.*` hooks now hear the new `session.load` and `session.state` events.
- `next.origin` on a mod's own `$` calls gains `pluginId` and, where it applies, `isOfficial`. Tests that compare the origin exactly need the new fields.
- On resume, a `prompt.attachment` hook's earlier rewrite or leave-out is reused without asking again, unless a new mod hooks it or the mod calls `$.ui.invalidate('prompt.attachment')`.
- The spinner and turn-end words are now a built-in mod you can turn off in `/plugin`. It also runs in `-p`, the SDK, Desktop and IDE extensions.[^claude-code-changelog]

## Improved

- Speed: a hook whose matcher does not match no longer slows the calls, rows, requests or keys it does not apply to. Mods load faster, and type-checking many `tool.call` matchers is faster.
- Memory use in sessions that load a mod.
- `claude plugin validate` lists the names spelled at register calls, and mods whose `ui.key` hook may take Enter.
- A handle from `$.session.authorize()` for a saved claude.ai sign-in keeps working after the sign-in refreshes.
- `ui.offer` can also decline the "issue closed" notice.[^claude-code-changelog]

## Fixed

- High CPU when a `--plugin-dir` mod folder held many build files that are not code or JSON.
- The spinner staying on "Running SessionStart hooks…" after a `session.compact` hook replaced an auto-compaction.
- A crash or freeze when a `Code` block sat beside long text or another `Code` block.
- Flashes when a mod draws and answers in time (100 ms, or 16 ms for prompt text): blank rows, a finished tool row shown as running, prompt text without colours.
- A `CodeBlock` drawing lost to scrollback when a reply had more blocks after the fence.
- `cwd` on `$.agent.spawn` being ignored. The subagent now runs there, or the spawn is refused with a reason.
- In VS Code, `/plugin` running the plugin-authoring skill instead of opening Manage plugins.[^claude-code-changelog]

## Pitfalls

- A wildcard hook that assumed it knew every event it would hear can now get `session.load` and `session.state`. Check `next.event` before acting.
- A mod that parsed `/compact` output needs to match the `compaction` door.

See [Breaking and behaviour changes](/versions/breaking-changes.md). Next: [2.1.334 to 2.1.340](/versions/2-1-334-to-2-1-340.md).

[^claude-code-changelog]: Claude Code changelog, entry 2.1.333.
