---
type: Technique
title: "Share a mod through an organization's library"
description: "Where a session has the PublishPlugin tool, the usual way to share a mod is the person's organization library on claude.ai; in a chat, the mod is handed over as a .plugin file the person saves."
tags: [mods, sharing, publish, claude-ai]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: undocumented
verified_on: "2.1.337"
changed_in: ["2.1.336"]
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Share a mod through an organization's library

Use this road to share a mod with people in your own organization. Where the session has the `PublishPlugin` tool, the normal way to share is the organization's library on claude.ai, published with that tool. The tool shows the person every file and sends nothing until they say yes.[^cc-2-1-337-skill] For people outside the organization, or when someone asks for a repository, use [the GitHub marketplace](/sharing/github-marketplace.md).[^cc-2-1-337-skill]

The 2.1.337 material says no more about `PublishPlugin` than this. Its inputs and the library's review steps are not covered here.

## In a chat: a .plugin file

A mod built in a claude.ai chat or a cloud Cowork task lives in a container that ends with the session. It is kept by handing it over as a plugin file:[^cc-2-1-337-reference]

- `<mod>.plugin`: a zip of the mod's files with `.claude-plugin/` at its top.
- `<mod>` matches the folder name and the `name` in `plugin.json`.
- The chat shows it as a card. The person presses **Save plugin**, then **Continue**, to keep it with their account. Without Continue the mod is saved switched off.[^cc-2-1-337-reference]

Saving and sharing are the person's own clicks. Claude can neither make nor see them.[^cc-2-1-337-reference]

## What goes in the package

Leave out what the engine or tools generated:[^cc-2-1-337-reference]

- `.claude-plugin/types/` (laid types)
- every `.git` folder, `.DS_Store`, editor backups and `.log` files
- symbolic links, since a zip would follow one out of the mod

Keep the manifest, `hooks/`, `types/index.d.ts`, a top-level `tsconfig.json`, tests, and any files the mod plays or reads. Scan the copy for keys and tokens before packaging; the skill uses a dedicated secret-scan tool and stops if it cannot run.[^cc-2-1-337-reference]

## Rules a saved plugin must meet

- Its `name` is lowercase letters, digits and hyphens, 64 characters at most.[^cc-2-1-337-reference]
- A plugin with a `bin/` folder is refused. Since 2.1.336 `claude plugin validate` warns about one, and `--strict` fails.[^claude-code-changelog]

## A new version

Package again from the start after a change, keeping the same `name`. Saving the new file replaces the saved plugin of that name. In a browser, Save plugin then asks `Replace existing plugin?`; Replace finishes the save.[^cc-2-1-337-reference]

## Pitfalls

- Hand over a fresh copy each time, not the live mod folder, so the package holds exactly what was scanned.[^cc-2-1-337-reference]
- Hardcoded personal details, such as a name or time zone, travel with the mod. Consider making them `userConfig` options.

## Related

- [Version a shared mod](/sharing/versioning.md)
- [Validate a mod](/testing/validate.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md: "THIS SESSION".
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Packaging a mod in a chat".
[^claude-code-changelog]: Claude Code changelog, 2.1.336.
