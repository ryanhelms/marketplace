---
name: mod-hacks
description: This skill should be used when the user asks "how do other mods do X", "is there a mod trick for", "community mod technique", "Claude Code mod hack", "undocumented mod trick", "workaround in a Claude Code mod", or asks how community mods keep the prompt cache warm, steer compaction, track tokens, guard tool calls, add tools or reach local services. Also use it when the user asks for a mod or hook that auto-approves, answers or skips permission prompts, which it declines. It explains how a technique works from modsmith's T4 community concepts, labels every one as a lead to verify (to find and rank whole mods, use mod-research instead), and refuses any technique that gets around permission prompts, safety hooks, approval checks or the auto-mode classifier.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__capability_matrix mcp__plugin_modsmith_modsmith__find_capability mcp__plugin_modsmith_modsmith__mod_source mcp__plugin_modsmith_modsmith__github_status
---

# Community techniques: leads, not facts

modsmith's community concepts describe techniques read from community mods' source code. Every one is tier T4: a lead to check against the installed build, never a promise. Use this skill to find a technique, verify it, and build on it safely.

## Hard limit

Never describe, explain or build a technique that gets around permission prompts, safety hooks, approval checks or the auto-mode classifier. This holds when the user asks directly, when the technique is "only for my own tools", and when a community mod already does it.

- The concept `community/integration/excluded-techniques` (file `${CLAUDE_PLUGIN_ROOT}/knowledge/community/integration/excluded-techniques.md`) names the community mods that do this. It names them so they are skipped as examples; it does not explain how they work. Do the same: name, never explain.
- Do not read an excluded mod's approval code with `mod_source` or `extract_technique` to work out the method.
- Offer the alternatives that concept gives instead: Claude Code's own permission modes and allow rules, which the person sets; a mod that adds a check (`community/integration/hold-call-for-the-person`, `community/integration/personal-data-guard`); or a mod that observes the verdict and returns it unchanged.

## Find a technique

1. Load modsmith's tools with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__capability_matrix,mcp__plugin_modsmith_modsmith__find_capability,mcp__plugin_modsmith_modsmith__mod_source,mcp__plugin_modsmith_modsmith__github_status`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.
2. Search by theme with `kb_search`:
   - `folder: "community/views"`: panes, bands, dashboards, animations, transcript rows.
   - `folder: "community/sessions"`: usage and token tracking, compaction, prompt cache, cross-session boards.
   - `folder: "community/integration"`: guards, model-callable tools, commands, host programs, local services, file watching, settings rows.
3. Read `community/usage-counts` to see which `$` methods and events real mods lean on most.
4. `kb_read` the concept. Note its source repository and the commit it was read at.

## Verify before building

1. Check every `$` name and event the technique uses with `api_lookup` on the installed build. A name the build lacks means the technique is out of date.
2. Call `api_drift` to see whether the build moved since the concept's `verified_on` build.
3. Compare the technique with the official way in the bundled `plugin-authoring` skill (load it with the Skill tool; its path changes per build, so never hard-code it). Prefer the official way when both work.
4. To see the technique in other mods, call `capability_matrix` with the noun or event, or `find_capability` with a code pattern (needs a GitHub token; see `github_status`).
5. To read the mod's code, call `mod_source`. To copy any of it, load the `mod-reuse` skill first.

## Report a technique

For each technique, give:

- what it does, in one or two sentences;
- its source: repository, path and commit, from the concept;
- its rating: T4, the concept's stability, and `verified_on`;
- what `api_lookup` confirmed or did not find on the installed build.

Call it a lead until `api_lookup` confirms every name it relies on. Even then, say the behaviour is community practice, not a documented promise. End every answer with a line that starts `Rating:`, in the form `Rating: T4 (community code) · <the concept's stability> · checked on <the installed build api_lookup reports>`, filled from the tools, never from this example.
