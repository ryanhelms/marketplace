---
type: Reference
title: "userConfig options"
description: "Fields a manifest declares under userConfig reach register as options, with defaults filled in; a change to one reloads the mod."
tags: [mods, anatomy, user-config, options]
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

# userConfig options

`userConfig` in `plugin.json` declares settings a person can change. Their values reach the hooks module as `options`, the second argument of `register`.[^cc-2-1-337-types]

```json
{
  "name": "focus-band",
  "version": "0.2.0",
  "userConfig": {
    "mode": {
      "type": "string",
      "title": "Mode",
      "description": "How loud the band is.",
      "default": "quiet",
      "options": ["quiet", "loud"]
    },
    "showClock": { "type": "boolean", "title": "Show clock", "default": true }
  }
}
```

```ts
export const register: Register = (on, options) => {
  const isLoud = options.mode === 'loud'
  // hooks close over isLoud
}
```

Anthropic's code-modernization plugin declares several such fields, string pickers and booleans, each with a `title`, `description` and `default`.[^official-code-modernization-1-2-0]

## How values are stored and checked

- Values live in `settings.json` under `pluginConfigs[<plugin>].options`. Sensitive fields go to secure storage instead.[^cc-2-1-337-types]
- They are validated against the declared `type` before the module loads. A required field with no value fails the load and names the field.[^cc-2-1-337-types]
- A `string` field that lists `options` holds one of them. The config menu draws it as a picker. A stored value outside the list counts as unset, so the default applies.[^cc-2-1-337-types]
- Each value is a string, number, boolean or list of strings.[^cc-2-1-337-types]

## Changing a value

Each non-secret field is a row in the config menu. A change there reloads the module, and `register` runs again with the new `options`. Within one activation the object never changes, so hooks can safely close over it.[^cc-2-1-337-reference]

For a plugin loaded with `--plugin-dir`, the settings key is the manifest `name`, or `<name>@inline`.[^cc-2-1-337-types]

## In tests

`claude plugin test` gives the plugin its manifest defaults unless the test passes values with `test(name, { options }, body)`. See [What a plugin test holds](/testing/plugin-test.md).[^cc-2-1-337-reference]

## Pitfalls

- Do not read an option once at module load and cache it elsewhere expecting live updates. The reload delivers the new value; nothing else does.[^cc-2-1-337-types]
- Keep a picker's `default` among its listed `options`; the reference writes it that way, and a stored value outside the list counts as unset.[^cc-2-1-337-reference]

## Related

- [register and on](/anatomy/register-and-on.md)
- [Load a mod from disk](/anatomy/plugin-dir.md)

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `PluginOptions`, `Register`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Developing one".
[^official-code-modernization-1-2-0]: code-modernization 1.2.0, .claude-plugin/plugin.json.
