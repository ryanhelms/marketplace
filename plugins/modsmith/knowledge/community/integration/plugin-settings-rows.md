---
type: Pattern
title: "Pattern: keep a mod's settings in /config rows"
description: "Declaring options in the manifest's userConfig so they appear as /config rows, reading them from register's options, saving changes with $.config.set, relabelling a row with config.describe, and reading the session's own settings, as cc-stretch, claude-council, filetree and others do."
tags: [mods, community, integration, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-cc-stretch
    resource: https://github.com/pro-vi/cc-stretch
  - id: community-claude-council
    resource: https://github.com/hex/claude-council
  - id: community-filetree
    resource: https://github.com/data-goblin/claude-code-filetree
  - id: community-cache-tax
    resource: https://github.com/karanb192/cache-tax
  - id: community-work-mode
    resource: https://github.com/danyuchn/claude-work-mode
  - id: community-pii-guard
    resource: https://github.com/danyuchn/pii-guard
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: keep a mod's settings in /config rows

A mod's options belong where the person already changes settings: the `/config` menu. Community mods declare their options once in the manifest, read them at load, and write changes back through `$.config`, so the menu and the mod never disagree.

## How it works

1. **Declare** each option under `userConfig` in the plugin's manifest. Each field becomes a `/config` row keyed `<plugin>.<field>`. A string field that lists `options` draws as a picker.[^cc-2-1-337-types]
2. **Read** the values from the second argument of `register(on, options)`. Defaults are filled in, and a required field with no value fails the load and names the field.[^cc-2-1-337-types]
3. **Write** a change the person makes inside your pane with `$.config.set({ key: '<plugin>.<field>', value })`. Check the answer for `{ deny }` and say why it failed.[^cc-2-1-337-types]
4. **Hear changes** made in the menu with a `config.set` hook on your keys: await `next(e)`, then update your state if it did not deny.
5. **Read built-in rows** with `$.config.list()`, such as `theme` or `outputStyle`, and the settings files with `$.settings.read({ key })`.[^cc-2-1-337-types]

```ts
const r = await $.config.set({ key: 'mymod.highlight', value: 'amber' })
if (r.deny !== undefined) $.ui.toast(`Not saved: ${r.deny}`)
```

## How the mods differ

- **cc-stretch** saves a look chosen in its toolbar as two rows, one at a time, and reports which were saved if one is refused. It reads `theme` and `outputStyle` from `$.config.list()`.[^community-cc-stretch]
- **claude-council** writes one of its rows from a pane, and hooks `config.describe` to change a row's label so the menu says which answer is remembered.[^community-claude-council]
- **cache-tax** hooks `config.set` on `theme` to learn whether the person picked a light theme, then redraws its band.[^community-cache-tax]
- **filetree** writes rows through `$.config.set` from buttons in its own pane.[^community-filetree]
- **work-mode** reads the `language` setting to pick its locale.[^community-work-mode]
- **pii-guard** lets an environment variable read with `$.env.get` override where its service lives.[^community-pii-guard]

## Limits

- `$.config.set` answers `{ deny }` when a hook refuses, the value is invalid, a trusted source controls the row, or the row changes only in its dialog. It rejects a key no row has.[^cc-2-1-337-types]
- `$.settings.read` returns values unfiltered, helper commands and `env` included. Do not log them whole.[^cc-2-1-337-types]
- `$.env.get` and `$.env.set` take the variable name as a string literal, so `claude plugin validate` can list them.[^cc-2-1-337-types]
- Keep secrets out of plain options; a field marked sensitive is kept in secure storage.[^cc-2-1-337-types]

## Builds on

- [$.settings, $.env and $.config](/api/settings-env-config.md)
- [config.set and /config rows](/events/config-set.md)

[^community-cc-stretch]: cc-stretch at 8d0ef06e, `hooks/register.tsx`, read 2026-12-09.
[^community-claude-council]: claude-council at b074a914, `mods/council-pane/hooks/pane.tsx`, read 2026-12-09.
[^community-filetree]: filetree at d7f49f9f, `hooks/buttons.ts`, read 2026-12-09.
[^community-cache-tax]: cache-tax at e9446e02, `hooks/register.ts`, read 2026-12-09.
[^community-work-mode]: claude-work-mode at e19eda1e, `plugins/work-mode/hooks/config.ts`, read 2026-12-09.
[^community-pii-guard]: pii-guard at 6f10a064, `examples/claude-code-mod/hooks/register.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ConfigRow`, `config.set`, `config.list`, `PluginOptions`, `settings.read`, `env.get`.
