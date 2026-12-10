---
name: rulebook-init
description: Initialize a canonical cross-harness rulebook setup at project scope (.rules/) or global scope (~/.config/rulebook/), optionally connecting to a centralized hub repository.
---

# Initialize Canonical Rules (`rulebook-init`)

Set up canonical cross-harness rules for Claude Code, OpenAI Codex, and Google Antigravity at **project scope** (`.rules/`) or **global scope** (`~/.config/rulebook/`).

## Procedure

1. **Check current state first (read-only)**:
   - Call `rules_status` to inspect whether project and/or global scopes are already initialized and whether any centralized hubs are registered.
   - For project scope, also call `rules_migrate(dry_run: true)` to detect existing `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `GEMINI.md`, `.claude/rules/`, `.agents/rules/`, `.cursor/rules/`, and `.codex/rules/`.

2. **Confirm setup choices with the user** (in one concise prompt):
   - **Scope**: `project` (`.rules/` in this repo, default) or `global` (`~/.config/rulebook/` across all projects).
   - **Target harnesses**: default `["claude", "codex", "antigravity"]`.
   - **Root file ownership**:
     - Project default: `"generated"` (or `"managed-section"` to keep hand-written prose in `AGENTS.md`).
     - Global default: `"managed-section"` (safely preserves existing personal notes in `~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, and `~/.gemini/config/AGENTS.md`).
   - **Existing project rules** (project scope): import discovered rules into `.rules/` or start fresh?
   - **Optional centralized hub**: only mention if a hub is already registered (or user asks) — offer to subscribe to packs via `hub_subscribe`, or keep standalone mode.
   - **Optional embedded CI script** (project scope): embed `.rules/sync.mjs` (`embed_sync: true`) for CI (`node .rules/sync.mjs --check`) or plugin-less teammates?

3. **Initialize (and migrate / subscribe if chosen)**:
   - Global scope: call `rules_init(scope: "global", harnesses, agents_md_mode: "managed-section")`.
   - Project greenfield: call `rules_init(scope: "project", harnesses, agents_md_mode, embed_sync)`.
   - Project brownfield import: call `rules_migrate(dry_run: false, harnesses)` (plus `rules_init(embed_sync: true)` if requested).
   - If the user opted to connect a centralized hub, call `hub_subscribe` with their chosen packs.
   - Never touch `.codex/rules/*.rules` — explain that `.codex/rules/` is Starlark execpolicy, not Markdown prompt rules.

4. **Verify and summarize**:
   - Call `rules_audit(scope)` to verify zero errors, zero drift, and healthy budgets across all harnesses.
   - For project scope, remind the user to commit `.rules/` and generated projections (`AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.agents/rules/`) so Cloud, Remote Agents, and PR review see them.
