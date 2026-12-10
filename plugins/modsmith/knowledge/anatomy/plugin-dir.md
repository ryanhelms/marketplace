---
type: Technique
title: "Load a mod from disk: --plugin-dir and CLAUDE_CODE_PLUGIN_DIRS"
description: "claude --plugin-dir <folder> loads a plugin from disk for one session; CLAUDE_CODE_PLUGIN_DIRS does the same where no flag can be passed, and interactive sessions reload on save."
tags: [mods, anatomy, plugin-dir, hot-reload]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.74", "2.1.265", "2.1.299", "2.1.321"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Load a mod from disk: --plugin-dir and CLAUDE_CODE_PLUGIN_DIRS

Use these to run a mod you are developing outside the session's own mods folder. Both load the plugin straight from its folder, for that session only.[^cc-2-1-337-reference]

```sh
claude --plugin-dir ~/code/my-mod
claude --plugin-dir ~/code/my-mod --plugin-dir ~/code/other-mod
```

Repeat the flag for several folders.[^cc-2-1-337-reference] Since 2.1.265, a folder of plugins also works: each child folder with a manifest loads.[^claude-code-changelog]

## CLAUDE_CODE_PLUGIN_DIRS

Where you cannot pass a flag, such as a session the desktop app or an SDK host starts, set `CLAUDE_CODE_PLUGIN_DIRS`:[^cc-2-1-337-reference]

- one or more absolute paths; `~` is allowed
- separated by the platform's path-list separator (`:` on macOS and Linux)
- read from the process environment, or from the `env` block of `~/.claude/settings.json`
- never read from a project's settings

Each path loads exactly as a `--plugin-dir` would.

## When saves reload the mod

In an interactive session the folder is watched. Saving a file reloads the hooks module:[^cc-2-1-337-reference]

- Saves made during the session's own turn reload once, when the turn ends.
- Saves from elsewhere, such as your editor, reload once the folder has been quiet briefly.
- A save that leaves a file's text unchanged reloads nothing.

Headless sessions differ. A `--plugin-dir` folder in a one-shot `claude -p` run loads fresh each time. In a long-lived headless session (SDK, desktop) it is watched only when `CLAUDE_CODE_PLUGIN_DIR_WATCH=1` is set.[^cc-2-1-337-reference] Plugins in `.claude/skills` reload in headless sessions by default since 2.1.321; set the variable to `0` to stop that.[^claude-code-changelog]

## Installed from a folder marketplace

A plugin installed from a marketplace that is a local folder, with a relative `source`, is read from that folder, not from an installed copy. Edit the folder and run `/reload-plugins`. Every other installed plugin runs its installed copy, which changes only through `claude plugin update`.[^cc-2-1-337-reference] See [Version a shared mod](/sharing/versioning.md).

## Pitfalls

- A folder that is loaded but not hot-reloaded, such as a `--plugin-dir` under `claude -p`, never gets types laid in it. Type-check it with the header's `tsconfig.json`, kept outside the mod folder.[^cc-2-1-337-reference] See [Type-check a mod](/testing/type-checking.md).
- A `--plugin-dir` copy overrides an installed plugin of the same name, unless managed settings force the installed one on.[^claude-code-changelog]

## Related

- [Where dev mods live and when they load](/anatomy/dev-mods-and-hot-reload.md)
- [userConfig options](/anatomy/user-config.md)

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Developing one".
[^claude-code-changelog]: Claude Code changelog, 2.1.74, 2.1.265 and 2.1.321.
