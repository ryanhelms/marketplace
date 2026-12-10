---
type: Technique
title: "Which build am I on"
description: "How to find the Claude Code build you run, how to read its version string, and why verified_on, the bundled skill and the types all belong to one build."
tags: [mods, versions, verified-on, types]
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
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Which build am I on

Run `claude --version` before you trust any concept in this bundle. Compare the number with the concept's `verified_on`. If your build is newer, check the version pages for changes since then. If it is older, the API you read about may not exist yet.

## Read the version string

`claude --version` prints the engine's full version. A release looks like `2.1.337`. A development build adds its date, time and commit, for example `2.1.337-dev.20261201.t101500.sha1a2b3c4`.[^cc-2-1-337-types]

A mod can read the same thing at run time with `$.session.version()`. It returns `version` (the full string), `base` (the release part, with `-dev` for a development build) and `builtAt`. `base` is absent when the version is not spelled as a release.[^cc-2-1-337-types]

```ts
const { version, base } = await $.session.version();
const isDevBuild = base?.endsWith("-dev") ?? false;
```

## What `verified_on` means

Every concept here names the build it was last checked against in `verified_on`. This bundle's T1 sources come from 2.1.337. The changelog it read runs to 2.1.340. A concept with `verified_on: "2.1.337"` can miss later additions, such as the 2.1.339 changes to `$.model`.[^claude-code-changelog] Use `since` and `changed_in` on a concept to see when a feature arrived and when it changed. The [version pages](/versions/index.md) are the reference for both.

## The skill and the types are per build

- **The bundled skill.** The `plugin-authoring` skill ships inside Claude Code. Its steps change between builds; the changelog records many skill changes, for example in 2.1.290, 2.1.295 and 2.1.317.[^claude-code-changelog]
- **The skill's types.** The engine writes `types/claude-code.d.ts` in the skill's folder as the skill loads. After a restart, the next load writes a new one.[^cc-2-1-337-skill]
- **The mod's types.** Once the engine loads your mod from a folder it hot-reloads, it lays the same declarations in `<mod>/.claude-plugin/types/`, with a `tsconfig.json` your own extends. They are rewritten at every load and after an update.[^cc-2-1-337-reference]
- **The header.** The first line of the types file names the build that wrote it, for example `// Written by Claude Code 2.1.337.`[^cc-2-1-337-types]

Where prose and types disagree, trust the types from your own build.

## Spanning several builds

- State an `engines["claude-code"]` range in `plugin.json` to say which builds a mod supports. The types say this is honoured from 2.1.323.[^cc-2-1-337-types]
- A hook on an event name the build does not know refuses the whole module. Hook a glob such as `prompt.*` and test `next.event` instead.[^cc-2-1-337-types]
- A call to a `$` method the build lacks still loads, then throws a `TypeError` where it runs. Wrap it in `try`/`catch`.[^cc-2-1-337-types]

```ts
try {
  await $.ui.notify("Done");
} catch {
  // older build: no $.ui.notify
}
```

See [Breaking and behaviour changes](/versions/breaking-changes.md) for each version's changes.

## Pitfalls

- Never edit a copy of the generated types. The engine replaces them on the next load.[^cc-2-1-337-types]
- Don't publish `.claude-plugin/types/`. It belongs to your build, not the mod.[^cc-2-1-337-reference]
- The skill-folder types file is far longer than the API file beside a mod (about 31,800 lines against about 14,000 in 2.1.337), because it also holds the session's built-in tools. Grep it rather than read it.[^cc-2-1-337-skill]

[^cc-2-1-337-types]: Claude Code 2.1.337 types: the file header, `SessionVersion`, and the doc comment on `on`.
[^cc-2-1-337-skill]: Claude Code 2.1.337 plugin-authoring skill: "where the types are".
[^cc-2-1-337-reference]: Claude Code 2.1.337 reference.md: "the types are the reference" and the sharing steps.
[^claude-code-changelog]: Claude Code changelog, entries 2.1.287 to 2.1.340.
