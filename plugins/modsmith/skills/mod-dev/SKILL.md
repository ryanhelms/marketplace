---
name: mod-dev
description: This skill should be used when the user asks to "build a Claude Code mod", "start a new mod", "plan a mod", "change how Claude Code looks or behaves with a mod", "which mod skill do I need", or asks a general question about how a Claude Code mod is built, the hooks module or `$`. It is modsmith's entry point and routes to the right topic skill. It declines any mod or hook that approves, answers or skips permission prompts, safety hooks, approval checks or the auto-mode classifier.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__validate_mod
---

# Build a Claude Code mod

A mod is a plugin whose hooks module (`hooks/hooks.json` naming a module such as `hooks/register.tsx`) changes Claude Code's own interface or behaviour. Use this skill to start mod work, pick the topic skill, and keep every claim rated.

## Load the sources first

1. Load the bundled `plugin-authoring` skill with the Skill tool. It is the primary source (T1): `reference.md`, `look.md`, `examples/` and `types/claude-code.d.ts`. Its folder changes with each Claude Code build, so never hard-code or remember its path. Grep its types file for exact names.
2. Load modsmith's MCP tools with ToolSearch when they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__scaffold_mod,mcp__plugin_modsmith_modsmith__validate_mod`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search`: the tools may be registered under another prefix. Conclude the server is missing only when that finds nothing too. Without it, read the bundle directly with Grep and Read under `${CLAUDE_PLUGIN_ROOT}/knowledge/`.
3. Call `api_drift` once per task. If the installed build added or removed names since the knowledge was written, trust `api_lookup` over `kb_read` for those names.

## Route to a topic skill

| The user wants to | Use |
|---|---|
| Draw a pane, band, status line, toast, tool row or context menu | `mod-ui` |
| Theme Claude Code: colors, backdrops, theme sound, style | `mod-themes` |
| React to an event: tool calls, prompts, turns, sessions; `on`, `next`, matchers | `mod-events-hooks` |
| Register a tool or slash command, spawn an agent, call the model or an MCP server, run a process | `mod-tools-agents-model` |
| Read the session (transcript, usage, model), files, the clock, settings, env, `/config` rows, `userConfig`, version control, WebAssembly, telemetry, or play a sound | `mod-tools-agents-model` |
| Keep data across renders, reloads or sessions | `mod-state` |
| Validate, test, debug, publish or version a mod | `mod-testing-sharing` |
| Learn how community mods do X | `mod-hacks` |
| Copy code from another mod into mine | `mod-reuse` |
| Find, compare or survey existing mods | `mod-research` (or the `mod-researcher` agent) |
| Check a finished mod folder | the `mod-reviewer` agent |

For a question that spans several topics, answer from the anatomy first, then load each topic skill it needs. Answer from the official concepts first (such as `api/session` for token usage) and use community techniques only as leads.

## Start a new mod

1. Agree on what the mod does and which surface it uses (terminal, desktop app, or both).
2. Search for an existing mod that already does it: `mod-research`. Reuse or extend before writing from scratch.
3. Read the anatomy: `kb_search` with `folder: "anatomy"`, then `kb_read` the hits, such as `anatomy/files-of-a-mod` and `anatomy/hook-shape-and-next`.
4. Call `scaffold_mod` (it writes files, so Claude Code asks before each call; that is deliberate) with an absolute folder path, a name (lowercase, hyphens, not starting with "claude"), a kind (`command`, `pane`, `guard` or `status`), a one-line description and an author. It writes a mod, with a starter test, that passes `claude plugin validate --strict` and `claude plugin test`. The user can also run `/mod-new <folder> <name> [kind]`.
5. Build the feature with the topic skill.
6. Call `validate_mod` on the folder after each change. It runs `claude plugin validate --strict`, and `claude plugin test` when the mod has `*.test.ts` or `*.test.tsx` files.
7. Run `claude --plugin-dir <folder>` to try it live.

## Rate every claim

State each fact's source tier, stability and the build it was checked on next to it in the answer, T1 facts included, as `kb_search`, `kb_read` and `api_lookup` report them: for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it.

| Tier | Source |
|---|---|
| T1 | The engine's types and the bundled `plugin-authoring` skill |
| T2 | Official docs and the changelog |
| T3 | Anthropic's official example plugins |
| T4 | Community mod source code |
| T5 | Blogs, forums and social posts |

Stability is `stable`, `undocumented` or `fragile`. Treat a T4 or T5 fact, or an `undocumented` or `fragile` one, as a lead. Check it with `api_lookup` against the installed build before writing code on it, and say so in the answer. `api_lookup` answers are T1 for the build they name.

## Keep the knowledge current

The Mod Studio command `/mod-kb-refresh` runs `api_drift`. It lists the `$` names, events and types the installed build added or removed since the knowledge was written, and refreshes the status line. It changes no files. The `mod-research` skill says how maintainers regenerate the community data and the API manifest.

## Mod Studio commands

modsmith's own mod adds these commands. Suggest them; do not recreate them:

- `/mods <words>`: opens the Mod Studio pane on Search.
- `/mod-new <folder> <name> [command|pane|guard|status]`: scaffolds and checks a mod.
- `/mod-idea <idea>`: saves an idea to the Ideas tab.
- `/mod-kb-refresh`: reports API drift.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.
