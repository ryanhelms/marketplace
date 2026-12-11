---
name: rulebook-sync
description: Compile canonical rules into Claude Code, Codex, and Antigravity projections for project or global scope, check drift (--check), pull centralized hub updates, and inspect harness budgets.
---

# Sync Canonical Rules (`rulebook-sync`)

Project canonical rules deterministically into native harness files for **project** or **global** scope, optionally refreshing subscribed centralized hub rules first.

## Procedure

1. **Check status and hub freshness (if subscribed)**:
   - Call `rules_status` to see whether project/global scopes are initialized, whether v2→v3 config migration is required (`rules_migrate_config`), and which hubs are subscribed.
   - If the user wants to pull upstream hub updates first, call `hub_sync(scope, check: false, fetch: true)` (or `hub_sync(scope, check: true)` to inspect without writing).

2. **Compile projections or check drift**:
   - Read-only drift check: call `rules_sync(scope, check: true)`.
   - Write & prune stale projections: call `rules_sync(scope, check: false)`.

3. **Handle conflicts & policy locks safely**:
   - Never pass `force: true` blindly on `conflicts`.
   - For unmanaged projection conflicts, recommend `rulebook-migrate` or `managed-section` mode.
   - For locally modified `.rules/hub/<hub>/` files, offer `hub_store` to push upstream or moving the change into a local rule with `overrides: "hub/<hub>/<rel>"` (unless the rule is `locked: true`, in which case it cannot be overridden or excluded).

4. **Summarize results, provenance & budgets**:
   - Call `rules_audit(scope)` (and `rules_explain(scope)` for multi-hub provenance) and report created/updated/pruned files alongside per-hub and total byte/line/token budgets.
