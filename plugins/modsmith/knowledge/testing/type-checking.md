---
type: Technique
title: "Type-check a mod"
description: "Once the engine has loaded a mod it lays the API types and a tsconfig in .claude-plugin/types/, so tsc -p <mod folder> type-checks it; otherwise use the types file's header tsconfig, kept outside the mod."
tags: [mods, testing, typescript, tsconfig]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.323"]
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Type-check a mod

The engine writes the types; there is no command to generate them. How you type-check depends on whether the engine has loaded the mod from a folder it is watching.[^cc-2-1-337-skill]

## After the mod has loaded: tsc -p

When the engine loads a mod from the session's mods folder, or from a `--plugin-dir` or `CLAUDE_CODE_PLUGIN_DIRS` folder it hot-reloads, it lays these in `<mod>/.claude-plugin/types/` at every load and reload:[^cc-2-1-337-reference]

| Path | What it types |
| --- | --- |
| `claude-code/index.d.ts` | The whole API: events, `$`, elements |
| `claude-code-tools/index.d.ts` | The built-in tools of this build; a check like `e.tool === "Bash"` narrows `e` |
| `claude-code-mcp/index.d.ts` | The MCP tools that were connected at the mod's last reload |
| `<plugin>/index.d.ts` | Each `dependencies` plugin's contract |
| `tsconfig.json` | Options the mod's own `tsconfig.json` extends |

Then run:

```sh
tsc -p ~/.claude/dev-mods/<session-id>/my-mod
```

Your editor uses the same files.[^cc-2-1-337-reference] A mod with no `tsconfig.json` of its own gets one from the engine that extends the laid one.[^cc-2-1-337-types]

## Before it loads, or from a folder never written to

A folder the session loads but does not hot-reload, such as a `--plugin-dir` under `claude -p` or an installed plugin, never has types laid in it.[^cc-2-1-337-reference] Use the `tsconfig.json` printed in the header of `types/claude-code.d.ts`. Keep it outside the mod folder, with its `include` naming that types file and the mod's `hooks` folder.[^cc-2-1-337-skill]

The header's options include `strict`, `noUncheckedIndexedAccess`, `noEmit`, `moduleResolution: "bundler"`, `jsxFactory: "h"` and `jsxFragmentFactory: "Fragment"`, with `lib` set to `es2023` and no DOM.[^cc-2-1-337-types]

## Inside validate

Since 2.1.323, `claude plugin validate` also type-checks a TypeScript hooks module. Each finding is a warning; `--strict` fails on it.[^claude-code-changelog] See [Validate a mod](/testing/validate.md).

## Pitfalls

- Do not edit the laid files. They are regenerated at every load and after an update. When the build updates, regenerate rather than edit.[^cc-2-1-337-reference]
- The MCP types refresh when you save the mod; a restart never replaces them.[^cc-2-1-337-reference]
- `.claude-plugin/types/` should not be shared. The engine writes a `.gitignore` there.[^cc-2-1-337-reference]
- A tool another build has but this one lacks is compared through `String(e.tool)`.[^cc-2-1-337-reference]

## Related

- [JSX, h and surfaces](/anatomy/jsx-and-surfaces.md)
- [Plugin dependencies and noun contracts](/anatomy/dependencies-and-nouns.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md: "WHERE THE TYPES ARE".
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "The types are the reference".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts, header.
[^claude-code-changelog]: Claude Code changelog, 2.1.323.
