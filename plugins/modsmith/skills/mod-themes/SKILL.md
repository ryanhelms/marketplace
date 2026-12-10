---
name: mod-themes
description: This skill should be used when the user asks to "theme Claude Code", "make a Claude Code theme", "change Claude Code's colors", "add a backdrop to Claude Code", "add a moving background to Claude Code", "frosted glass in a Claude Code theme", "per-project Claude Code theme", "add sound to a Claude Code theme", "restyle Claude Code's conversation", or asks how `$.theme`, `$.theme.set`, makeColors or message style work in a mod. It routes theme work to the bundled plugin-authoring skill's look guide, modsmith's look knowledge and the live types.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__search_mods mcp__plugin_modsmith_modsmith__get_mod mcp__plugin_modsmith_modsmith__validate_mod
---

# Theme Claude Code

A theme mod sets colors, grounds, backdrops, sound and message style through `$.theme`. Use this skill to build one from the official look guide and check each name against the installed build.

To switch a built-in theme, use `/theme`; this skill builds a theme mod.

## Load the sources

1. Load the bundled `plugin-authoring` skill with the Skill tool. It is T1. Read its `look.md` first, then the theme parts of `examples/`. Its path changes with each build: never hard-code it.
2. Load modsmith's tools with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__search_mods,mcp__plugin_modsmith_modsmith__get_mod,mcp__plugin_modsmith_modsmith__validate_mod`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.
3. Search the knowledge with `kb_search` and `folder: "look"`. Start with these concepts:
   - `look/theme-set`: setting a theme with `$.theme.set`.
   - `look/make-colors`: deriving a palette with makeColors.
   - `look/grounds-and-glass`, `look/backdrops-and-scenes`: still and moving backgrounds.
   - `look/theme-sound`: ambience and audio cues.
   - `look/theme-style`: restyling the conversation's rows.
   - `look/per-project-themes`: a T3 pattern from the official theme examples.
4. Read `api/theme` for the noun and `api/audio` for sound.
5. Confirm every method and type with `api_lookup` before writing code, for example `api_lookup("$.theme.set")`.
6. The knowledge has no community folder for themes. To see how others did it, call `search_mods` with a query such as "theme" (and `sub: "interface"` to narrow it), or load `mod-research`. Treat what they show as T4 leads.

## Build a theme

1. Start from the colors: derive them with makeColors rather than picking every token by hand.
2. Add a ground or backdrop only after the colors read well in both the terminal and the desktop app.
3. Keep sound optional and quiet by default. Let the person turn it off.
4. For a theme per project, follow `look/per-project-themes` and keep the choice in `$.store` (load `mod-state`).
5. Check the mod with `validate_mod` after each change, then try it live with `claude --plugin-dir <folder>`.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.

## Rate every claim

State each fact's tier (T1 engine types and plugin-authoring … T5 social posts), stability (`stable`, `undocumented`, `fragile`) and the build it was checked on in the answer itself, T1 facts included, for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it. A T4 or T5, `undocumented` or `fragile` fact is a lead: verify it with `api_lookup` before using it, and say so.
