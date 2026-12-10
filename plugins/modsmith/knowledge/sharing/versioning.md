---
type: Pattern
title: "Version a shared mod"
description: "Bump version in plugin.json for every release, since an update is offered only when it changes; state an engines range for the Claude Code builds the mod supports."
tags: [mods, sharing, versioning, update]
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
  - id: official-code-modernization-1-2-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-modernization
---

# Version a shared mod

A shared mod has two version questions: which release of the mod people run, and which Claude Code builds it runs on.

## The mod's own version

`version` in `plugin.json` names the release. Raise it for every release you want people to get. Anthropic's code-modernization changelog states that Claude Code offers an update only when that number changes.[^official-code-modernization-1-2-0] That plugin also keeps a `CHANGELOG.md` with one section per version, which is a good habit to copy.[^official-code-modernization-1-2-0]

How an installed copy moves:[^cc-2-1-337-reference]

- A plugin from a git, npm, archive or remote marketplace source runs the copy made at install. An edit reaches people only as a new version or commit, through `claude plugin update`, then `/reload-plugins`.
- A plugin from a local folder marketplace with a relative `source` is read from that folder. Edit it and run `/reload-plugins`; no new version is needed. `claude plugin list` shows the folder as `Read from:`.

## Which Claude Code builds it supports

A hooks module that names an event this build does not know is refused whole. To span builds, state an `engines["claude-code"]` range in `plugin.json`. Claude Code honours it from 2.1.323.[^cc-2-1-337-types]

```json
{
  "name": "focus-band",
  "version": "1.3.0",
  "engines": { "claude-code": ">=2.1.333" }
}
```

Install and update then pick the newest version of the mod whose range fits, looking up to five `<name>--v<version>` tags back.[^cc-2-1-337-types] So tag each release in that form if older builds should still find a compatible one. A copy outside its range is turned off whole.[^cc-2-1-337-types]

Inside one version, two other tools help:[^cc-2-1-337-types]

- Hook a glob such as `prompt.*` and test `next.event`, instead of naming an event older builds lack.
- Wrap a newer `$` call in `try`/`catch`. A missing call throws a `TypeError` where it is made; the module still loads.

## Stored values across versions

`$.state` and `$.store` outlive an update as they outlive a reload. Change an atom's `shape` tag whenever a stored value's shape changes. See [What survives a reload, and shape](/anatomy/reload-and-shape.md) and [Seed stored values in a test](/testing/seeding-stored-values.md).

## Pitfalls

- An edit pushed without a version bump is not offered as an update.[^official-code-modernization-1-2-0]
- `claude plugin publish` and `claude plugin tag` refuse a mod whose `engine.create` hook is not in the accepted form.[^cc-2-1-337-reference] See [Add or withhold a $ noun with engine.create](/anatomy/engine-create-nouns.md).
- In the claude.ai library, keep the same `name` so a new file replaces the saved plugin. See [Share a mod through an organization's library](/sharing/organization-library.md).

## Related

- [Share a mod as a GitHub marketplace](/sharing/github-marketplace.md)

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `On`, `Tier`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Developing one" and "The types are the reference".
[^official-code-modernization-1-2-0]: code-modernization 1.2.0, CHANGELOG.md.
