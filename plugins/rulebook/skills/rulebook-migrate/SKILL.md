---
name: rulebook-migrate
description: Import and consolidate existing Claude Code, Codex, Antigravity, and Cursor rule files (CLAUDE.md, AGENTS.md, GEMINI.md, .claude/rules/, .agents/rules/, .cursor/rules/) into canonical .rules/.
---

# Migrate Existing Rules into `.rules/` (`rulebook-migrate`)

Safely consolidate legacy harness-specific rule files into a single canonical `.rules/` source of truth without losing guidance or disturbing execpolicy/local files.

## Procedure

1. **Preview first (never write without previewing)**:
   - Call `rules_adopt(scope, dry_run: true)` (or `rules_migrate(dry_run: true)` for legacy project-only preview) to discover unmanaged rules and `.codex/rules/*.rules` policies across Claude, Codex, Antigravity, Cursor, Copilot, and Windsurf.
   - Use `rules_bootstrap` / `rules_adopt(dry_run: false)` to back up originals into `.rules/.backups/` (or `~/.config/rulebook/backups/`), consolidate deduplicated rules and canonical JSON policies, and synchronize all active harnesses idempotently.
   - Use `rules_absorb` to fold later direct edits to native harness files back into canonical storage (refusing tampered `locked: true` hub rules), and `rules_restore` to roll back any backup snapshot.

2. **Present the migration plan and confirm with the user**:
   - List every discovered source file, its proposed canonical target `.rules/<path>.md`, mapped `mode` (`always`, `glob`, `on-demand`, `manual`), and extracted `paths` / `description`.
   - Explicitly list `preserved` files (`CLAUDE.local.md`, `.codex/rules/*.rules`) and `skipped` files (symlinks, already-managed files, empty files).
   - Ask whether to proceed, whether any imported `always` rules should instead become `glob` or `on-demand`, and whether to remove legacy `.cursor/rules/` or `GEMINI.md` (`remove_legacy: true`) after importing.

3. **Execute and verify**:
   - Call `rules_migrate` with `{"dry_run": false, "remove_legacy": <choice>}` (CLI fallback: `node <plugin>/scripts/rulebook.mjs migrate --apply`).
   - Call `rules_audit` to verify budgets, normalized globs, and zero drift.
   - If any imported `AGENTS.md` content exceeds 200 lines or 24 KB, offer to split domain sections into `mode: glob` or `mode: on-demand` rules via `rulebook-manage`.
