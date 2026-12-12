---
name: rulebook-manage
description: Create, update, override, re-scope, or delete canonical rules at project (.rules/) or global (~/.config/rulebook/rules/) scope, grounded in bundled Claude Code, Codex, and Antigravity reference docs.
---

# Manage Canonical Rules (`rulebook-manage`)

Author, edit, re-scope, override, or delete canonical rules in project (`.rules/`) or global (`~/.config/rulebook/rules/`) scope and keep every harness projection synchronized.

## Procedure

1. **Confirm scope and mechanism before writing**:
   - Determine whether this rule belongs in **project** scope (`scope: "project"`, default), **global** scope (`scope: "global"`), or should be stored in a centralized **hub** (`rulebook-hub` / `hub_store`).
   - Pick the right `mode`:
     - `always`: repo- or user-wide invariants needed on every turn (keep `AGENTS.md` < 200 lines and < 24,000 bytes; global always rules share Antigravity's 20,000-token budget with every project).
     - `glob`: file-type, layer, or monorepo package constraints (`paths: ["src/api/**/*.{ts,tsx}"]`).
     - `on-demand`: topic-triggered domain guides matched by `description`.
     - `manual`: explicit checklists or rubrics.
   - Route non-rules properly: multi-step interactive procedures belong in a **Skill**; deterministic security blocks belong in **Hooks** / permissions / Codex **`.codex/rules/*.rules`** (`docs_matrix(topic: "execpolicy")`).

2. **Consult bundled provider reference docs**:
   - Call `docs_matrix` for the chosen `mode` (or `global`, `hub`, `monorepo`, `budgets`) so the rule complies with Claude Code, Codex, and Antigravity specs.
   - Use `docs_search` or `docs_read` for edge cases.

3. **Inspect existing rules (and pulled hub rules)**:
   - Call `rules_list(scope)` (and `rules_read` on related rules).
   - **Never edit pulled files under `.rules/hub/<hub>/` directly**: to customize a centralized rule for one project, create a local rule with `overrides: "hub/<hub>/<rel>"` (or promote upstream changes with `hub_store`).

4. **Write via MCP, auto-sync, and resolve any `optimizationQuestions`**:
   - Call `rules_upsert(scope, name, mode, description, paths, overrides, harnesses, priority, body)` (or `rules_remove(scope, name)`). Rulebook automatically normalizes BOM/CRLF, deduplicates `paths`/`harnesses`, and strips redundant `./` prefixes on write.
   - Inspect returned `auditFindings`, `budgets`, `optimizationHints`, and `optimizationQuestions`.
   - If `optimizationQuestions` is non-empty (e.g., cross-scope duplication, shared duplicated sections across files, dead globs, or an unguarded CLI command prohibition that should graduate to `policy_manage`), **interview the user** using your native question tool (`AskUserQuestion` / `ask_question`) and apply their chosen `actionIds` (`optimize_apply`) or `toolCall` so every rule is stored in its most optimized form.
