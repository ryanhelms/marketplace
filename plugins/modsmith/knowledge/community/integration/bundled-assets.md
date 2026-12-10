---
type: Pattern
title: "Pattern: ship data, scripts and media with the plugin"
description: "Finding files the plugin ships through $.plugin.root and reading them with $.fs or running them with $.process, for price tables, rules text, media, config and helper programs, as claude-carbon, turbo, show-your-work, just-do-it, multi-core, lcu-approve and automode do."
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
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: community-turbo
    resource: https://github.com/tobihagemann/turbo
  - id: community-show-your-work
    resource: https://github.com/iamumeransari/claude-show-your-work
  - id: community-just-do-it
    resource: https://github.com/Lifecycle-Innovations-Limited/claude-ops
  - id: community-multi-core
    resource: https://github.com/greenpolo/cc-multi-cli-plugin
  - id: community-lcu-approve
    resource: https://github.com/amontlabs/lcu
  - id: community-automode
    resource: https://github.com/mralexivy/AutoMode
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: ship data, scripts and media with the plugin

A hooks module should stay small. Community mods keep data tables, long text, media and helper programs as plain files in the plugin, and find them through `$.plugin.root`, the folder the plugin is installed in.[^cc-2-1-337-types]

## How it works

1. Put the file in the plugin, for example `data/prices.json` or `scripts/helper.py`.
2. Build its path from `$.plugin.root`. It is a value, not a call: `` `${$.plugin.root}/data/prices.json` ``.[^cc-2-1-337-types]
3. Read text with `$.fs.read(path)`, or bytes with `{ as: 'bytes' }`.[^cc-2-1-337-types] Parse it once and keep it in a module variable.
4. Run a shipped program with `$.process.run` or `$.process.spawn`, passing the path as an argument.
5. Catch a missing or broken file and fall back to built-in defaults.

```ts
let prices: Record<string, number> | undefined
async function loadPrices($: EngineInterface) {
  prices ??= JSON.parse(await $.fs.read(`${$.plugin.root}/data/prices.json`))
  return prices
}
```

## What the mods ship

- **Data tables.** claude-carbon reads emission factors and prices from JSON files, and its own `plugin.json` for the version.[^community-claude-carbon]
- **Long text.** turbo reads a rules file once and reuses it.[^community-turbo]
- **Media and vendored scripts.** show-your-work opens a splash video (with a still image as fallback), tour images, and a vendored diagram library for its pages.[^community-show-your-work]
- **Config.** lcu-approve and automode read a config file that ships with the plugin.[^community-lcu-approve][^community-automode]
- **Helper programs.** just-do-it runs Python scripts from the plugin with `python3 -I`; multi-core starts a Node gateway from it.[^community-just-do-it][^community-multi-core]

## Limits

- The plugin folder is a cached copy. Treat it as read-only and write your own data under the plugin's data folder (`CLAUDE_PLUGIN_DATA` from `$.process.hookEnv()`) or in `$.store`.[^cc-2-1-337-types]
- The folder layout above `$.plugin.root` is not promised. show-your-work lists the parent folder to spot other installed versions; that can break when the cache layout changes.[^community-show-your-work]
- `$.fs.read` has size limits; see [$.fs](/api/fs.md). Split very large data, or read only the part you need.

## Builds on

- [$.fs](/api/fs.md)
- [$.process](/api/process.md)
- [The shape of $](/api/overview.md)

[^community-claude-carbon]: claude-carbon at ffeb97f5, `hooks/mod/register.tsx`, read 2026-12-09.
[^community-turbo]: turbo at 5129df98, `claude/hooks/rules.ts`, read 2026-12-09.
[^community-show-your-work]: show-your-work at a4e2f55c, `hooks/onboarding.tsx`, `hooks/document.ts`, `hooks/register.tsx`, read 2026-12-09.
[^community-just-do-it]: claude-ops at 5dc9529b, `claude-ops/skills/ops-jdi/plugin/hooks/register.tsx`, read 2026-12-09.
[^community-multi-core]: cc-multi-cli-plugin at c5e8304e, `plugins/multi-core/hooks/register.ts`, read 2026-12-09.
[^community-lcu-approve]: lcu at cbb31b75, `adapters/claude-mod/lcu-approve/hooks/register.tsx`, read 2026-12-09.
[^community-automode]: AutoMode at a436c8e3, `hooks/guardian.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `plugin.root`, `fs.read`, `process.hookEnv`.
