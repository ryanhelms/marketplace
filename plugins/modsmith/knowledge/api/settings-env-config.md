---
type: Reference
title: "$.settings, $.env and $.config: settings, variables and the config menu"
description: "How a mod reads merged settings with $.settings.read, reads and sets environment variables with $.env, and lists or changes /config rows with $.config."
tags: [mods, api, settings, env, config]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.299", "2.1.301", "2.1.311"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: official-claude-security-0-13-1
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-security
---

# $.settings, $.env and $.config: settings, variables and the config menu

Three small nouns about how the session is configured. `$.settings` reads the settings files, read only. `$.env` reads and sets the process's environment variables. `$.config` lists and changes the rows of the `/config` menu.[^cc-2-1-337-types]

## Methods

| Call | Returns |
| --- | --- |
| `$.settings.read()` | the settings merged over every source, keyed as a `settings.json` is |
| `$.settings.read({ source })` | one source's settings as loaded: `user`, `project`, `local`, `flag` or `policy` |
| `$.settings.read({ key })` | one top-level key's value, or `undefined` |
| `$.env.get(name)` | the value, or `undefined` when unset |
| `$.env.set(name, value \| undefined)` | `{}` once set or unset, or `{ deny }` saying why not |
| `$.config.list()` | `ConfigRow[]`: `key`, `label`, `kind`, `value`, `options?`, `provider`, `isLocked` |
| `$.config.set({ key, value })` | `{ value }` once written, or `{ deny }` |

[^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  const started = await next(e)
  const noColor = await $.env.get("NO_COLOR")
  const days = await $.settings.read({ key: "cleanupPeriodDays" })
  $.ui.log(`plain=${noColor !== undefined} cleanup=${days ?? "default"}`, { to: "debug" })
  return started
})
```

Anthropic's claude-security mod reads the settings and several terminal variables such as `NO_COLOR` and `TERM` this way before drawing.[^official-claude-security-0-13-1]

## Rules

- `$.settings.read` is a snapshot of plain data at each call. With no hook, a scalar comes from the highest source that has it, lists are joined, and objects are merged.[^cc-2-1-337-types]
- `$.env.get` and `$.env.set` take the name as a string literal; `claude plugin validate` lists the names a module reads and writes, and a name the module does not spell is refused.[^cc-2-1-337-types]
- `$.env.set` changes this process and everything it starts later: Bash children, MCP servers and `$.process` commands. Some names can only be set at launch.[^cc-2-1-337-types]
- `$.config.set` changes a row as if the person did in the menu. It answers `{ deny }` in four cases: a hook refused it, the value is not valid for the row, a trusted source controls the row, or the row can only be changed in its dialog. It rejects a key no row has.[^cc-2-1-337-types]

## Pitfalls

- Settings values cross unfiltered, `env` and helper commands included. Do not log them whole.[^cc-2-1-337-types]
- `$.env.set("DISABLE_COMPACT", ...)` can only turn compaction off, not back on (2.1.311).[^claude-code-changelog]
- 2.1.299 changed how a user-installed mod's `$.env.set` relates to managed settings' command hooks; that interaction is excluded from this bundle.[^claude-code-changelog]
- Before 2.1.301 `$.env.set` returned nothing; it now resolves `{}` or `{ deny }`, so check the answer.[^claude-code-changelog]
- In a background session whose folder is not trusted yet, the folder's settings files are left out of every read, and most values they set are missing from `$.env.get`.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^claude-code-changelog]: Claude Code changelog.
[^official-claude-security-0-13-1]: claude-security 0.13.1, `hooks/live/register.js`.
