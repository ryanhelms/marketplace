---
name: mod-state
description: This skill should be used when the user asks to "keep data in a mod", "persist a mod's data across sessions", "remember a value between restarts in a mod", "share state between a mod's hooks and its pane", "survive a mod hot reload", "store per-session data in a mod", or asks how atoms, `$.state`, `$.store`, the state type contract or values kept with the transcript work in a Claude Code mod. It routes state work to the bundled plugin-authoring skill, modsmith's state knowledge and the live types.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__validate_mod
---

# Keep state in a mod

A mod keeps data at several lifetimes: within a render, within a session, with the transcript, and across sessions. Use this skill to pick the right store for each value and declare its type.

## Load the sources

1. Load the bundled `plugin-authoring` skill with the Skill tool. It is T1. Grep its `types/claude-code.d.ts` for `state` and `store`, then read the matching part of `reference.md`. Its path changes with each build: never hard-code it.
2. Load modsmith's tools with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__validate_mod`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.
3. Search the knowledge with `kb_search` and `folder: "state"`:

| Lifetime | Concept |
|---|---|
| Redraw a view when a value changes | `state/atoms` |
| One session | `state/session-state` |
| With the transcript, so a resumed session gets it back | `state/kept-with-transcript` |
| Across sessions | `state/store` |
| Declare the types other code reads | `state/type-contract` |
| What a hot reload keeps | `state/reloads-and-shape`, `anatomy/reload-and-shape` |

4. Options the person sets for the mod belong in `userConfig` (`anatomy/user-config`). Claude Code's own settings and environment are read with `$.settings` and `$.env` (`api/settings-env-config`). Neither is a store for the mod's own data.
5. Read `api/state` and `api/store` for the methods, and confirm each with `api_lookup`, for example `api_lookup("$.store.set")`.
6. For per-session records and capped logs, see `community/sessions/session-keyed-store`, and search `kb_search` with `folder: "community/sessions"` for more. These are T4 leads: check each name with `api_lookup`.

## Choose and declare

1. Use the shortest lifetime that works. Keep secrets and tokens out of every store.
2. Name keys with the mod's own prefix, such as `my-mod.tab`, so they do not clash with other mods.
3. Declare the state's types in the plugin's types file, as `state/type-contract` shows. `validate_mod` (which runs `claude plugin validate`) reports the state names it finds; compare them with the declaration.
4. Seed stored values in tests: see `testing/seeding-stored-values` and the `mod-testing-sharing` skill.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.

## Rate every claim

State each fact's tier (T1 engine types and plugin-authoring … T5 social posts), stability (`stable`, `undocumented`, `fragile`) and the build it was checked on in the answer itself, T1 facts included, for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it. A T4 or T5, `undocumented` or `fragile` fact is a lead: verify it with `api_lookup` before using it, and say so.
