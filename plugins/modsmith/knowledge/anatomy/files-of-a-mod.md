---
type: Specification
title: "The files of a mod"
description: "A mod is a plugin folder of three hand-written files: a manifest, a hooks.json that names one module, and that module exporting register."
tags: [mods, anatomy, plugin-json, hooks-json]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
since: "2.1.287"
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
---

# The files of a mod

A mod is a Claude Code plugin whose behaviour lives in one hooks module. You write three files by hand; there is no scaffold command for this kind of plugin.[^cc-2-1-337-skill] Mods arrived in 2.1.287.[^claude-code-changelog]

## The three files

| File | What it holds |
| --- | --- |
| `.claude-plugin/plugin.json` | The manifest: `name`, `version`, `description`. |
| `hooks/hooks.json` | `{ "modules": ["./register.tsx"] }`: one path, relative to `hooks.json`. |
| `hooks/register.tsx` (or `.ts`) | The hooks module. It exports `register`. |

A minimal module:

```ts
import type { Register } from 'claude-code'

export const register: Register = (on, options) => {
  on('session.start', ($, e, next) => {
    $.ui.status('hello from my mod')
    return next(e)
  })
}
```

The `claude-code` import is for types only. At run time it is empty.[^cc-2-1-337-types]

## A fourth file for stored values

A mod that keeps values in `$.state` adds `types/index.d.ts`, its type contract. It declares each value under the mod's name in `interface PluginState`. The manifest points to it with `"types": "./types/index.d.ts"`.[^cc-2-1-337-skill] Anthropic's theme-examples plugin ships exactly this layout: a manifest with `types`, and a `hooks.json` naming `./register.tsx`.[^official-theme-examples-0-6-0]

## Rules for the module's files

- The module, and every plugin file it imports, ends in `.ts`, `.tsx`, `.jsx`, `.js`, `.mjs`, `.cjs`, `.mts` or `.cts`. Any other file is not loaded.[^cc-2-1-337-reference]
- Every such file is an ES module, whatever its suffix. There is no `require`.[^cc-2-1-337-types]
- Import other plugin files with an `import` declaration. A module that contains a dynamic `import()` does not load.[^cc-2-1-337-reference]

## Pitfalls

- `claude plugin init` scaffolds a different kind of plugin, one of command hooks. Do not use it for a mod.[^cc-2-1-337-reference]
- `hooks.json` takes one module path. Split code into files the module imports, not into a second module entry.[^cc-2-1-337-skill]

## Related

- [register and on](/anatomy/register-and-on.md)
- [Where dev mods live and when they load](/anatomy/dev-mods-and-hot-reload.md)
- [Validate a mod](/testing/validate.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts.
[^claude-code-changelog]: Claude Code changelog.
[^official-theme-examples-0-6-0]: theme-examples 0.6.0.
