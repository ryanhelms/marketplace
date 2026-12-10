---
name: mod-tools-agents-model
description: This skill should be used when the user asks to "register a tool from a mod", "add a slash command to a mod", "spawn a subagent from a mod", "call the model from a mod", "fork the conversation from a mod", "call an MCP server from a mod", "run a shell command from a mod", "read token usage in my mod", "read the transcript from a mod", "read or write files from a mod", "run a timer in a mod", "read settings or environment variables in a mod", "add options to my mod", "play a sound from a mod", or asks how a host or session noun works: `$.tool`, `$.command`, `$.agent`, `$.model`, `$.mcp`, `$.process`, `$.http`, `$.prompt`, `$.turn`, `$.session`, `$.fs`, `$.clock`, `$.settings`, `$.env`, `$.config`, `userConfig`, `$.audio`, `$.vcs`, `$.wasm` or `$.telemetry`.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__capability_matrix mcp__plugin_modsmith_modsmith__validate_mod
---

# Host and session nouns in a mod

These `$` nouns let a mod act and read its surroundings: register a tool the model calls, add a slash command, spawn a subagent, call the model, reach an MCP server, run a host program, read the session, files, time and settings, or play a sound. Use this skill to pick the noun and get its exact signature.

## Load the sources

1. Load the bundled `plugin-authoring` skill with the Skill tool. It is T1. Grep its `types/claude-code.d.ts` for the noun, then read the matching part of `reference.md`. Its path changes with each build: never hard-code it.
2. Load modsmith's tools with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__capability_matrix,mcp__plugin_modsmith_modsmith__validate_mod`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.
3. Read the noun's concept (`kb_search` with `folder: "api"`):

| Goal | Concept |
|---|---|
| A tool the model calls | `api/tool` |
| A slash command | `api/command`, then `events/command-run` |
| A subagent | `api/agent` |
| A completion, stream or fork of the model | `api/model` |
| Call or connect an MCP server | `api/mcp` |
| Run a host program | `api/process`, `api/process-open` |
| Fetch over the network | `api/http` |
| Submit or fill the prompt, abort a turn | `api/prompt-and-turn` |
| Read the transcript, folders, model or token usage; append, compact or wait | `api/session` |
| Read, write, list or move files | `api/fs` |
| The time, delays and intervals | `api/clock` |
| Claude Code's settings, environment variables, `/config` rows | `api/settings-env-config` |
| Options the person sets for the mod | `anatomy/user-config` |
| Play a clip or speak text | `api/audio` (for theme sound, use `mod-themes`) |
| Version control, WebAssembly, telemetry | `api/vcs-wasm-telemetry` |

4. Read `anatomy/dollar-interface` for what `$` holds and the module's sandbox, and `anatomy/engine-create-nouns` to add or withhold a noun.
5. Confirm every method with `api_lookup` before writing code, for example `api_lookup("$.tool.register")` or `api_lookup("$.session")`. A noun lookup lists each method and marks those newer than the knowledge.
6. Answer from the official concept first. For token usage, read `api/session` before anything else. Only then search community patterns with `kb_search` and `folder: "community/integration"` or `folder: "community/sessions"` (such as `community/integration/model-callable-tools`, `community/integration/host-programs`, `community/sessions/usage-from-session-measure`). These are T4 leads: check each name with `api_lookup`. Call `capability_matrix` with `noun` set to the noun to find mods that use it.

## Build it

1. A model-callable tool needs two parts: the declaration with `$.tool.register` and a `tool.run` hook that serves its calls. Read `api/tool` and `events/tool-check-and-run`.
2. Before a mod reaches the network or runs host programs, read the concept's pitfalls. Tell the person which hosts the mod contacts and which programs it runs.
3. Keep secrets out of files the mod writes and out of telemetry it sends.
4. Check the mod with `validate_mod`. Its output lists the `$` calls it found; compare them with the plan.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.

## Rate every claim

State each fact's tier (T1 engine types and plugin-authoring … T5 social posts), stability (`stable`, `undocumented`, `fragile`) and the build it was checked on in the answer itself, T1 facts included, for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it. A T4 or T5, `undocumented` or `fragile` fact is a lead: verify it with `api_lookup` before using it, and say so.
