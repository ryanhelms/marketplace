---
name: rulebook-migrate
description: Import and consolidate existing Claude Code, Codex, Antigravity, and Cursor rule files (CLAUDE.md, AGENTS.md, GEMINI.md, .claude/rules/, .agents/rules/, .cursor/rules/) into canonical .rules/.
---

# Migrate Existing Rules into `.rules/` (`rulebook-migrate`)

Safely consolidate legacy harness-specific rule files into a single canonical `.rules/` source of truth without losing guidance or disturbing execpolicy/local files.

## Procedure

1. **Preview the migration first (never write without previewing)**:
   - Call `rules_migrate` with `{"dry_run": true}` (CLI fallback: `node <plugin>/scripts/rulebook.mjs migrate`).
   - Consult `docs_matrix(topic: "execpolicy")` if `.codex/rules/*.rules` files are detected so you can explain clearly why they are preserved untouched.

2. **Present the migration plan and confirm with the user**:
   - List every discovered source file, its proposed canonical target `.rules/<path>.md`, mapped `mode` (`always`, `glob`, `on-demand`, `manual`), and extracted `paths` / `description`.
   - Explicitly list `preserved` files (`CLAUDE.local.md`, `.codex/rules/*.rules`) and `skipped` files (symlinks, already-managed files, empty files).
   - Ask whether to proceed, whether any imported `always` rules should instead become `glob` or `on-demand`, and whether to remove legacy `.cursor/rules/` or `GEMINI.md` (`remove_legacy: true`) after importing.

3. **Execute and verify**:
   - Call `rules_migrate` with `{"dry_run": false, "remove_legacy": <choice>}` (CLI fallback: `node <plugin>/scripts/rulebook.mjs migrate --apply`).
   - Call `rules_audit` to verify budgets, normalized globs, and zero drift.
   - If any imported `AGENTS.md` content exceeds 200 lines or 24 KB, offer to split domain sections into `mode: glob` or `mode: on-demand` rules via `rulebook-manage`.
