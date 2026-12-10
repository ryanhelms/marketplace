---
name: mod-events-hooks
description: This skill should be used when the user asks to "hook a tool call in a mod", "react when a turn ends in a mod", "run something at session start in a mod", "change the prompt before it is sent in a mod", "guard a tool call with a mod hook", "use next in a mod hook", "write a matcher in a mod", or asks how `on`, `next`, `register`, `tool.call`, `tool.check`, `prompt.submit`, `turn.complete`, `session.start` or another mod event works. Not for classic settings.json or PreToolUse command hooks (use hook-development). It routes hook and event work to the bundled plugin-authoring skill, modsmith's events and anatomy knowledge and the live types.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__capability_matrix mcp__plugin_modsmith_modsmith__validate_mod
---

# Hook events in a mod

A mod reacts to Claude Code through hooks: `on(event, matcher?, handler)` in the hooks module, where the handler takes `$`, the event and `next`. Use this skill to pick the event, write the matcher, and decide whether to pass the event on, answer it, or gate it.

Classic command hooks (`hooks` in `settings.json`, or a plugin's `hooks/hooks.json` with `PreToolUse`-style entries that run a shell command) are a different system: use the plugin-dev `hook-development` skill for those. This skill covers a mod's hooks module.

## Load the sources

1. Load the bundled `plugin-authoring` skill with the Skill tool. It is T1. Read the hooks and events parts of its `reference.md`, and grep its `types/claude-code.d.ts` for the event name. Its path changes with each build: never hard-code it.
2. Load modsmith's tools with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__capability_matrix,mcp__plugin_modsmith_modsmith__validate_mod`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.
3. Read the shape of a hook in the anatomy (`kb_search` with `folder: "anatomy"`):
   - `anatomy/register-and-on`, `anatomy/hook-shape-and-next`, `anatomy/matchers`.
   - `anatomy/tiers-and-order`: which hook runs first.
   - `anatomy/hook-failure-and-catch`: budgets, failures and `.catch`.
4. Find the event (`kb_search` with `folder: "events"`). Start with `events/overview` for the full list and `events/answering` for `next`, own answers and gates. Then read the event's own concept, such as `events/tool-call`, `events/tool-check-and-run`, `events/prompt-submit`, `events/turn-lifecycle` or `events/session-start`. For `classic.*` events in a hooks module, read `events/calls-and-classic`.
5. Confirm the event's input and result types with `api_lookup`, for example `api_lookup("tool.call")`. The answer is T1 for the installed build.
6. For community patterns, search `kb_search` with `folder: "community/integration"` (guards and holds: `community/integration/hold-call-for-the-person`, `community/integration/personal-data-guard`; classic hook events: `community/integration/classic-event-bridge`) or `folder: "community/sessions"` (turn, usage and compaction hooks). These are T4 leads: check each name with `api_lookup`.
7. To see which events real mods use, call `capability_matrix` with `event` set to the event name. Treat that as T4 evidence of use, not of correctness.

## Write the hook

1. Match as narrowly as the event allows, so the hook runs only when it must.
2. Decide what the hook returns. Pass the event on with `next(e)` unless the mod means to answer or gate it. Read `events/answering` before writing a gate.
3. Plan for failure. A failed hook is skipped, so a guard that fails would let the call through. Give a guard a `.catch` handler that refuses (fails closed). Read `anatomy/hook-failure-and-catch`.
4. Check the mod with `validate_mod`. `claude plugin validate` lists each hook it found and its matcher; compare that list with the plan.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.

## Rate every claim

State each fact's tier (T1 engine types and plugin-authoring … T5 social posts), stability (`stable`, `undocumented`, `fragile`) and the build it was checked on in the answer itself, T1 facts included, for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it. A T4 or T5, `undocumented` or `fragile` fact is a lead: verify it with `api_lookup` before using it, and say so.
