---
type: Technique
title: "Where dev mods live and when they load"
description: "A mod written in a session goes in ~/.claude/dev-mods/<session-id>/<mod-name>/; once the person turns mods on, it loads when the turn ends and reloads after each turn that edits it."
tags: [mods, anatomy, dev-mods, hot-reload]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.299", "2.1.304", "2.1.328"]
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Where dev mods live and when they load

A mod built inside a Claude Code session goes in its own child folder of the session's mods folder:[^cc-2-1-337-skill]

```text
~/.claude/dev-mods/<session-id>/<mod-name>/
  .claude-plugin/plugin.json
  hooks/hooks.json
  hooks/register.tsx
```

## Turning mods on

Loading the plugin-authoring skill starts a watch on the folder that holds the mod folders. The first file written there may ask the person, once, whether to turn on the mods written in this session. No rule or hook answers that question for them.[^cc-2-1-337-skill] How the question behaves under particular permission modes is excluded from this bundle.

The answer arrives as a notice at the next turn. It says one of four things:[^cc-2-1-337-skill]

- **Enabled**, with what the load came to.
- **Declined**: the mods stay written and load the next time this session starts.
- **Still open**: the question was dismissed and is asked again.
- **Off**, with a reason, such as nobody being there to ask or an organization's policy.

An organization can require the question before any mod in the mods folder loads. A mod the person refuses, or that nobody could be asked about, does not load at all.[^cc-2-1-337-reference]

## When the mod loads and reloads

- Once mods are on, the folder joins the session's plugin folders. The mod loads, whole, when the turn ends.[^cc-2-1-337-skill]
- Each later edit reloads the mod when the turn that made the edit ends.[^cc-2-1-337-skill] A tool or command the mod registered that is about to run triggers the reload sooner, so the turn can try what it wrote.[^cc-2-1-337-reference]
- Saving a file with the text it already had reloads nothing.[^cc-2-1-337-reference]
- A reload runs `register` and `session.start` again.[^cc-2-1-337-skill] See [What survives a reload](/anatomy/reload-and-shape.md).

## Where hot reloading is off

If hot reloading is off because nobody could be asked, start a session with `--plugin-dir <mod folder>`, or name the folder in `CLAUDE_CODE_PLUGIN_DIRS`.[^cc-2-1-337-skill] See [Load a mod from disk](/anatomy/plugin-dir.md).

## Pitfalls

- Your edit first runs after your answer, when the turn ends. A hook that fails then comes back as a notice at the next turn.[^cc-2-1-337-reference]
- Before 2.1.328, a mod saved just after a turn began could reload mid-turn instead of at its end.[^claude-code-changelog]
- A reload that fails leaves the previous version loaded.[^cc-2-1-337-reference]

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md: "WHERE TO WRITE IT" and "WHAT HAPPENS WHEN THE TURN ENDS".
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md.
[^claude-code-changelog]: Claude Code changelog, 2.1.328.
