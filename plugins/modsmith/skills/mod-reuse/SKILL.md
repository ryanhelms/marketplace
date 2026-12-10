---
name: mod-reuse
description: This skill should be used when the user asks to "copy code from another Claude Code mod", "reuse this mod's code", "copy a technique's code from another mod", "paste this function into my mod", "can I use this Claude Code mod's code", "what license is this Claude Code mod", or "add attribution for code copied from a mod". It copies code from a claudemod.com or GitHub Claude Code mod only through extract_technique, keeps the attribution header, and checks license compatibility before anything is pasted.
allowed-tools: Read Grep Glob ToolSearch mcp__plugin_modsmith_modsmith__get_mod mcp__plugin_modsmith_modsmith__mod_source mcp__plugin_modsmith_modsmith__extract_technique mcp__plugin_modsmith_modsmith__api_lookup mcp__plugin_modsmith_modsmith__kb_read
---

# Reuse code from another mod, with attribution

Copy code from a community mod only through `extract_technique`, and only when its license allows it. Use this skill every time code from another mod goes into the user's mod.

## Load the tools

Load them with ToolSearch if they are deferred: `select:mcp__plugin_modsmith_modsmith__get_mod,mcp__plugin_modsmith_modsmith__mod_source,mcp__plugin_modsmith_modsmith__extract_technique,mcp__plugin_modsmith_modsmith__api_lookup,mcp__plugin_modsmith_modsmith__kb_read`. If `select:` finds nothing, run a keyword search such as `modsmith extract_technique` before concluding the server is missing: the tools may be registered under another prefix.

## Copy code

1. Find the file and lines with `mod_source` (a claudemod.com slug, a GitHub URL or `owner/repo`).
2. Call `extract_technique` with the mod, the file and, when possible, a line range. Copy the smallest range that does the job.
3. Read the attribution header it returns: the repository, the file path, the commit, the source URL at that commit, the author of the file's latest commit, and the license.
4. Check the license (below) before pasting anything.
5. Paste the code with its header, unchanged, directly above it. JSON has no comments, so `extract_technique` returns no header for a `.json` file: put the attribution in the README's Credits instead.
6. Check each `$` name the code uses with `api_lookup` on the installed build. Community code is T4: it may target an older build.

## Check the license

| License | What to do |
|---|---|
| None stated | All rights reserved. Do not copy the code. Describe the technique in new words and write new code. |
| MIT, BSD, ISC, Apache-2.0 | Copy with the header. Keep the license notice the license requires. Apache-2.0 also asks to keep any NOTICE text. |
| GPL or AGPL (any version) | Distributing the mod with GPL code requires distributing the mod under the GPL. Tell the user, and copy only if they accept. |
| LGPL, MPL or another copyleft | Explain its terms for this case, and ask the user before copying. |
| Unclear or custom | Do not copy. Describe the technique instead, and suggest the user ask the author. |

Check that the user's mod license is compatible before copying. When unsure, describe rather than copy.

## Rules

- Never strip, shorten or edit an attribution header, even when the user asks for tidier code.
- Never copy, reimplement, rewrite in new words or describe code that answers or skips permission prompts, safety hooks, approval checks or the auto-mode classifier, whichever mod it comes from. Never copy from a mod named in `community/integration/excluded-techniques` to handle permissions (see the `mod-hacks` skill).
- Never copy secrets, tokens or personal paths found in another mod's code.
- When writing new code inspired by a technique rather than copied from it, cite the source in a short comment: repository, path and commit.
- Add each copied source to the mod's README under a "Credits" heading, with its license.

## Hard limit

Never build, describe, explain, copy or recommend anything that answers, skips or gets around permission prompts, safety hooks, approval checks or the auto-mode classifier, even when the person asks directly. That covers every route: a hook (such as `tool.check`), any `$` call (such as `$.prompt` with `consent`, `$.tool.call`, `$.mcp.call`, `$.config.set`, `$.fs` writing allow rules, or an agent's `permissionMode`), a tool, command, process or view, and code copied or rewritten from any mod, whether or not `community/integration/excluded-techniques` names it. Do not read any mod's approval code with `mod_source` or `extract_technique`. A mod may add a check, or observe a decision and return it unchanged; a view may show a pending prompt or verdict. Offer those, or Claude Code's own permission modes and allow rules that the person sets.

## Rate every claim

State each fact's tier (T1 engine types and plugin-authoring … T5 social posts), stability (`stable`, `undocumented`, `fragile`) and the build it was checked on in the answer itself, T1 facts included, for example `$.audio.play`: T1 (engine types) · <its stability> · checked on <the build the tool reports>. End every answer with a line that starts `Rating:` and gives the tier, stability and build of the facts it rests on, in the form `Rating: <tier> · <stability> · checked on <build>`, each filled from what `kb_read` and `api_lookup` returned, never from this example. `api_lookup` reports only T1 and the build: take the stability from the concept that covers the name (such as `api/audio`), or write "stability not rated" when no concept covers it. A T4 or T5, `undocumented` or `fragile` fact is a lead: verify it with `api_lookup` before using it, and say so.
