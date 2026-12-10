---
name: mod-research
description: This skill should be used when the user asks to "find a Claude Code mod that does X", "search claudemod", "is there already a mod for", "compare these mods", "show me mods like this one", "what's new on claudemod", "which mods use $.ui or tool.call", "refresh the mod knowledge", or "regenerate the capability matrix". It finds, compares and ranks whole community mods with modsmith's catalog tools (to learn how a technique works, use mod-hacks instead), and says how to refresh modsmith's data.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__search_mods mcp__plugin_modsmith_modsmith__get_mod mcp__plugin_modsmith_modsmith__browse_new mcp__plugin_modsmith_modsmith__find_similar mcp__plugin_modsmith_modsmith__compare_mods mcp__plugin_modsmith_modsmith__capability_matrix mcp__plugin_modsmith_modsmith__find_capability mcp__plugin_modsmith_modsmith__mod_source mcp__plugin_modsmith_modsmith__github_status mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read
---

# Research community mods

Use modsmith's catalog tools to find mods that already do what the user wants, compare them, and see which APIs they use. Reuse or extend an existing mod before building a new one. For a long search with a ranked shortlist, hand the task to the `mod-researcher` agent.

## Load the tools

Load them with ToolSearch if they are deferred, for example `select:mcp__plugin_modsmith_modsmith__search_mods,mcp__plugin_modsmith_modsmith__get_mod,mcp__plugin_modsmith_modsmith__browse_new,mcp__plugin_modsmith_modsmith__find_similar,mcp__plugin_modsmith_modsmith__compare_mods,mcp__plugin_modsmith_modsmith__capability_matrix,mcp__plugin_modsmith_modsmith__find_capability,mcp__plugin_modsmith_modsmith__mod_source,mcp__plugin_modsmith_modsmith__github_status,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.

## Pick the tool

| Question | Tool |
|---|---|
| Which mods match these words? | `search_mods` (`query`, and optionally `category`, `sub`, `surface`, `page`) |
| What does this one mod do, under which license? | `get_mod` with its slug |
| What is new? | `browse_new` |
| What is like this mod, or like this description? | `find_similar` with `slug` or `description` |
| How do two to four mods differ? | `compare_mods` with their slugs |
| Which mods use a `$` noun or event? | `capability_matrix` with `noun`, `event` or `mod` |
| Which GitHub code uses an API? | `find_capability` with a code pattern (needs a GitHub token) |
| What is in the mod's code? | `mod_source` |

The `sub` values are `automation`, `context-memory`, `dashboards`, `games`, `interface`, `security` and `while-you-wait`.

## Search well

1. Start broad with `search_mods`, then narrow with `sub` or `surface`.
2. Open the best three to five with `get_mod`. Note each one's license, access and install commands.
3. Use `find_similar` on the best hit to catch mods the words missed.
4. Use `compare_mods` to put the finalists side by side.
5. Use `capability_matrix` to see how a mod is built before reading its code.
6. `find_capability` searches GitHub code, so it needs a token. Call `github_status` first. If there is none, ask whether to sign in with the `github_login` tool (load it first with `select:mcp__plugin_modsmith_modsmith__github_login`), or have the person set `GITHUB_TOKEN`; never ask for the token in chat.

## Rules

- modsmith reads claudemod.com's pages and RSS feed. It never requests claudemod.com's `/api/`, `/auth/` or `/admin`. Do not fetch them another way either.
- Rate every find with its tier and stability. A community mod's code is T4; its listing text is T5. Both are leads, whatever their stability, until `api_lookup` confirms the names they use on the installed build. A knowledge concept carries its own tier and stability: report both, and treat `undocumented` or `fragile` as a lead too. End every answer with a line that starts `Rating:`, in the form `Rating: <tier> · <stability> · checked on <build>`, filled from the tools, never from this example. A catalog listing has no stability or build of its own: write "stability not rated" and take the build from `api_lookup`.
- Before copying any code from a mod, load the `mod-reuse` skill.
- Never recommend or rank a mod for answering permission prompts or getting around safety hooks, approval checks or the auto-mode classifier. Offer the alternatives in `community/integration/excluded-techniques` instead. Never describe or explain how any mod answers or skips them, whether or not that concept names it, and do not read its approval code with `mod_source`.

## Refresh modsmith's knowledge

`/mod-kb-refresh` (and `api_drift`) reports how far the installed build moved past the knowledge; it changes no files. To regenerate the community data or the API manifest in a modsmith checkout, read `references/refresh.md`.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.
