---
type: Technique
title: "Share a mod as a GitHub marketplace"
description: "Add .claude-plugin/marketplace.json to the mod's repository, and anyone who can read it installs the mod with /plugin install <mod> --marketplace <owner>/<repo>."
tags: [mods, sharing, marketplace, github, install]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.283", "2.1.295"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
---

# Share a mod as a GitHub marketplace

One file turns a GitHub repository into a marketplace. Another person then installs the mod with one line.[^cc-2-1-337-reference] Use this road for people outside your organization, or whenever a repository is wanted.[^cc-2-1-337-skill]

## The marketplace file

The shortest marketplace is the mod's own repository. Put `.claude-plugin/marketplace.json` beside `plugin.json`, with one entry whose `source` is the repository root:[^cc-2-1-337-reference]

```json
{
  "name": "jane-mods",
  "owner": { "name": "Jane Doe" },
  "plugins": [{ "name": "focus-band", "source": "./" }]
}
```

The entry's `name` must equal the `name` in `plugin.json`. A larger marketplace lists several plugins, each with a relative `source` such as `./plugins/<name>`; Anthropic's official marketplace lists theme-examples that way.[^official-theme-examples-0-6-0]

`claude plugin validate <mod folder>` reads the marketplace file, the manifest and the module in one run.[^cc-2-1-337-reference] Since 2.1.283 it fails a marketplace or plugin name Claude Code cannot install.[^claude-code-changelog]

## Install lines for the README

At the prompt of a terminal session:[^cc-2-1-337-reference]

```text
/plugin install focus-band --marketplace jane/focus-band
```

From a shell:

```sh
claude plugin install focus-band --marketplace jane/focus-band
```

In the desktop app, where `/plugin` does not run: click **+** beside the prompt box, then **Plugins**, **Add marketplace** with `<owner>/<repo>`, then **Add plugin**.[^cc-2-1-337-reference] Since 2.1.295, validate prints the line to paste when a README lacks one.[^claude-code-changelog]

## What the installer sees

1. `Add marketplace?`, naming `github:<owner>/<repo>`; they answer `y`. A marketplace already added skips this.
2. The plugin's details and a scope, user scope first.
3. For a mod with `userConfig`, a screen to set the options.
4. For a mod that is only a hooks module: `Installed <mod>. Plugin is now active.` Its hooks run in that session at once, with no reload.

[^cc-2-1-337-reference]

## Before you push

Copy a session-written mod out of the dev-mods folder into a folder you keep, and make that the repository. Leave `.claude-plugin/types/` out; the engine writes a `.gitignore` there. Scan for keys and tokens before the first commit.[^cc-2-1-337-reference]

## Pitfalls

- A private repository installs only for people who can read it and already have a git credential for github.com, such as an SSH key or `gh auth setup-git`. The install never prompts for one.[^cc-2-1-337-reference]
- No marketplace file: the question stays up with `Marketplace file not found at`. Wrong name: `Plugin "<mod>" not found in marketplace "<marketplace>"`.[^cc-2-1-337-reference]
- The local session the desktop app starts for its Code tab does not have `/plugin`. A mod installed at user scope from a terminal still loads there.[^cc-2-1-337-reference]

## Related

- [Version a shared mod](/sharing/versioning.md)
- [Share a mod through an organization's library](/sharing/organization-library.md)

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Sharing a mod".
[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md.
[^claude-code-changelog]: Claude Code changelog, 2.1.283 and 2.1.295.
