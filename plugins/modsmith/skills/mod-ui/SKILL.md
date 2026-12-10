---
name: mod-ui
description: This skill should be used when the user asks to "add a pane to Claude Code", "draw a panel beside the Claude Code chat", "show a band above the Claude Code prompt", "add a status line from a mod", "show a toast from a mod", "draw on a tool call's row in Claude Code", "add a context menu item in a mod", "add a button or input to a mod", or asks how `ui.render`, `$.ui`, Pane, AbovePrompt, ToolUse, ContextMenu, Box or Text work in a Claude Code mod. It routes drawing work to the bundled plugin-authoring skill, modsmith's ui knowledge and the live types.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__validate_mod
---

# Draw a mod's interface

A mod draws through the `ui.render` hook and the `$.ui` noun: panes, the band above the prompt, tool-call rows, context menus, status lines and toasts. Use this skill to pick the right surface and get exact component props.

## Load the sources

1. Load the bundled `plugin-authoring` skill with the Skill tool. It is T1. Read the drawing sections of its `reference.md` and its `examples/`. Its path changes with each build: never hard-code it.
2. Load modsmith's tools with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__validate_mod`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.
3. Search the knowledge with `kb_search` and `folder: "ui"`. Start with these concepts:
   - `ui/render-components`: every site a mod can draw.
   - `ui/elements-by-surface`: which elements each surface (terminal, desktop) draws.
   - `ui/render-hook`, `ui/pane`, `ui/pane-layout`, `ui/above-prompt`, `ui/tool-use`, `ui/context-menu`, `ui/status-and-toast`.
   - `ui/box-and-text`, `ui/buttons-and-links`, `ui/fields-and-lists`, `ui/media-elements` and `ui/picture-cards` for the elements inside a view.
   - `ui/input-events` and `ui/ui-key` for presses, typing and key chords.
   - `ui/pattern-live-view` and `ui/pattern-multi-view-pane` (T3 patterns).
4. Read the `$.ui` methods in `api/ui-panes`, `api/ui-view-and-keys` and `api/ui-notices`.
5. Confirm every component name and prop with `api_lookup` before writing code, for example `api_lookup("PaneProps")` or `api_lookup("$.ui.open")`. The answer is T1 for the installed build.
6. For layouts the official sources do not cover, search community patterns with `kb_search` and `folder: "community/views"`. These are T4 leads: check each name they use with `api_lookup`.

## Build a view

A status line set with `statusLine` in `settings.json` is a settings script, not a mod: this skill covers a status line a mod draws with `$.ui`.

1. Pick the surface. A pane suits a view that stays and updates. The band suits a short status. A tool row suits per-call detail. A toast suits a one-off notice.
2. Check `ui/elements-by-surface` for what the terminal and the desktop app each draw. Plan a fallback when the mod runs on both (see `community/views/per-surface-fallbacks`, a T4 lead).
3. Keep view data in state, not in the render function. Load `mod-state` for atoms, `$.state` and `$.store`.
4. Open a pane from a slash command. Load `mod-tools-agents-model` for `$.command`.
5. Check the mod with `validate_mod` after each change. Load `mod-testing-sharing` to write a render test.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.

## Rate every claim

State each fact's tier (T1 engine types and plugin-authoring … T5 social posts), stability (`stable`, `undocumented`, `fragile`) and the build it was checked on in the answer itself, T1 facts included, for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it. A T4 or T5, `undocumented` or `fragile` fact is a lead: verify it with `api_lookup` before using it, and say so.
