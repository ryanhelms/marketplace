---
name: modsmith
description: This skill should be used when the user asks to "make a mod", "build a Claude Code mod", "add a pane", "theme Claude Code", "hook a tool call", "find a mod that does X", "search claudemod", or asks how a mod API such as $.ui, $.theme, $.tool, $.mcp or ui.render works. It routes to the right mod knowledge and search tools.
---

# Mod development

Route mod work to the right source. Phase 0 scaffold: the knowledge bundle, search server and Mod Studio pane arrive in later phases.

## Primary source

The Claude Code build ships the authoritative mod reference in its bundled `plugin-authoring` skill: `reference.md`, `look.md`, `examples/` and `types/claude-code.d.ts`. Load that skill for API facts, and grep its types file for exact names. Its path changes with each build, so never hard-code it.

## Rate every claim

Label each fact with its source tier and stability:

| Tier | Source |
|---|---|
| T1 | Engine types and the bundled `plugin-authoring` skill |
| T2 | Official docs and the changelog |
| T3 | Official example plugins |
| T4 | Community mod source code |
| T5 | Blogs, forums, social posts |

Stability: stable, undocumented or fragile.

## Hard limits

Never describe or build a technique that gets around permission prompts, safety hooks, approval checks or the auto-mode classifier.
