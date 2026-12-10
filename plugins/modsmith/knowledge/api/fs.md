---
type: Reference
title: "$.fs: files through the engine"
description: "The $.fs methods a mod uses to read, write, list, stat, move and remove files, their size limits, and compare-and-set writes."
tags: [mods, api, fs, files]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: official-claude-security-0-13-1
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-security
---

# $.fs: files through the engine

A mod has no Node `fs`. It reads and writes files with `$.fs`, as the engine's own process reaches them. A relative path resolves from the session's working directory, and text is UTF-8. A file the mod ships is under `$.plugin.root`.[^cc-2-1-337-types]

## Methods

| Call | Returns |
| --- | --- |
| `read(path, { as?, offset?, length? })` | the text, or `{ base64 }` with `as: "bytes"` |
| `write(path, data, { ifVersion? })` | nothing, or `{ isSet, version }` with `ifVersion` |
| `remove(path, { ifVersion? })` | nothing, or `{ isDeleted, version }` |
| `rename(from, to)` | nothing; moves one regular file in one step |
| `copy(from, to)` | nothing; copies one regular file, keeping its modification time |
| `list(path?)` | `FsEntry[]`: `{ name, kind, size, mtimeMs, isLink }` |
| `exists(path)` | `boolean` |
| `stat(path, { resolve? })` | `{ kind, size, mtimeMs, isLink, version }`, plus `realPath` with `resolve: true` |
| `ancestors({ names, of?, below? })` | the named instruction files above the start folder, root first, `{ dir, name, content }` each |

[^cc-2-1-337-types]

`data` for `write` is a string or `{ base64 }`. `write` creates missing directories. `remove` takes a file, a link itself or an empty directory, never what is inside one.[^cc-2-1-337-types]

## Compare-and-set

`stat` answers a `version`. A `write` or `remove` with `{ ifVersion: version }` acts only while the file still stands at it; `ifVersion: 0` writes only while the file is absent, so one caller creates it. This is atomic against other such calls in any session, not against other writers.[^cc-2-1-337-reference]

```ts
const claim = await $.fs.write(".locks/build", "mine", { ifVersion: 0 })
if (!claim.isSet) $.ui.toast("Another session holds the build lock.")
```

## Limits

- A read's answer or a write over 4 MiB rejects. Read a larger file in ranges with `offset` and `length`.[^cc-2-1-337-types]
- A network location is rejected untouched.[^cc-2-1-337-types]
- `write` follows no link at the path; a link or directory there rejects.[^cc-2-1-337-types]
- `rename` rejects across devices (`EXDEV`).[^cc-2-1-337-types]

## Pitfalls

- Each call raises `fs.read` or `fs.write`, so another mod's guard can refuse it.[^cc-2-1-337-reference]
- To check that a path stays inside a folder, compare `realPath` from `stat(path, { resolve: true })` against a root resolved the same way. A deny-list on spellings is only best effort. Anthropic's claude-security mod resolves paths this way before it reads them.[^cc-2-1-337-reference][^official-claude-security-0-13-1]
- If a text range splits a character, that edge comes back as U+FFFD. Read bytes instead when this matters.[^cc-2-1-337-types]
- `remove`, `rename`, `copy`, byte writes and `ifVersion` arrived in 2.1.333.[^claude-code-changelog]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
[^official-claude-security-0-13-1]: claude-security 0.13.1, `hooks/live/register.js`.
