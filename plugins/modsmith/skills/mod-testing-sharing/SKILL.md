---
name: mod-testing-sharing
description: This skill should be used when the user asks to "test my mod", "validate my mod", "why does my mod not load", "my mod's hook is skipped", "type-check a mod", "write a plugin test for my mod", "publish my Claude Code mod", "share a mod with my team", "put my mod on a marketplace", "version my mod", or "what changed for mods in this Claude Code release". It covers claude plugin validate, claude plugin test, claude plugin eval, the debug log, sharing through an organization's library or a GitHub marketplace, and version changes.
allowed-tools: Read Grep Glob Skill ToolSearch mcp__plugin_modsmith_modsmith__kb_search mcp__plugin_modsmith_modsmith__kb_read mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__api_drift mcp__plugin_modsmith_modsmith__validate_mod
---

# Test and share a mod

Use this skill to check a mod before anyone else runs it, to find why a hook fails, and to publish and version it.

## Load the sources

1. Load the bundled `plugin-authoring` skill with the Skill tool. It is T1. Read the testing and sharing parts of its `reference.md`. Its path changes with each build: never hard-code it.
2. Load modsmith's tools with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__kb_search,mcp__plugin_modsmith_modsmith__kb_read,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__api_drift,mcp__plugin_modsmith_modsmith__validate_mod`. If `select:` finds nothing, run a keyword search such as `modsmith kb_search` before concluding the server is missing: the tools may be registered under another prefix.
3. Search the knowledge by folder:
   - `folder: "testing"`: `testing/validate`, `testing/plugin-test`, `testing/type-checking`, `testing/seeding-stored-values`, `testing/failure-lines-and-debug`, `testing/plugin-eval`.
   - `folder: "sharing"`: `sharing/organization-library`, `sharing/github-marketplace`, `sharing/versioning`.
   - `folder: "versions"`: `versions/which-build`, `versions/breaking-changes`, and one concept per range of builds.
4. The knowledge has no community folder for testing or sharing. For how other mods test or publish, run `kb_search` without a folder, or read a mod's files with the `mod-research` skill. Treat what they show as T4 leads.

## Check a mod

1. Call `validate_mod` with the mod's absolute folder. It runs `claude plugin validate --strict`, and `claude plugin test` when the mod has `*.test.ts` or `*.test.tsx` files, and returns the result lines.
2. Read the validate output. It lists the hooks, `$` calls, state names and hosts it found. Compare them with what the mod is meant to do.
3. When a hook does not run, read `testing/failure-lines-and-debug` and `anatomy/hook-failure-and-catch`. A failed hook is skipped, so look for its failure line in the debug log.
4. Write tests next to the hooks module as `*.test.ts` or `*.test.tsx`; `claude plugin test` runs them. See `testing/plugin-test`.
5. Try the mod live with `claude --plugin-dir <folder>`. See `anatomy/plugin-dir` and `anatomy/dev-mods-and-hot-reload`.
6. To score a mod with an eval suite, the person runs `claude plugin eval` in a terminal: see `testing/plugin-eval`. That concept rests only on changelog lines (T2), so check the command's own help before relying on its details.
7. For a deeper review against the knowledge and the live types, hand the folder to the `mod-reviewer` agent.

## Track the build

1. Find the installed build with `versions/which-build`.
2. Call `api_drift` to see what the build added or removed since the knowledge was written. The `/mod-kb-refresh` command reports the same.
3. Read `versions/breaking-changes` before raising the lowest build a mod supports.

## Share a mod

1. Before sharing, run `validate_mod` and fix every error.
2. Check that the mod contains no token, secret or personal path.
3. Keep every attribution header from reused code (see the `mod-reuse` skill), and pick a license compatible with it.
4. Publish through `sharing/organization-library` or `sharing/github-marketplace`, and version it as `sharing/versioning` says.
5. Publishing changes public content. Confirm with the person before pushing or opening a pull request.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.

## Rate every claim

State each fact's tier (T1 engine types and plugin-authoring … T5 social posts), stability (`stable`, `undocumented`, `fragile`) and the build it was checked on in the answer itself, T1 facts included, for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it. A T4 or T5, `undocumented` or `fragile` fact is a lead: verify it with `api_lookup` before using it, and say so.
