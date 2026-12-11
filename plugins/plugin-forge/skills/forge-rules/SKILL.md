---
name: forge-rules
description: Synchronize shared development, docs-parity, pre-commit, Helms UI, and local Cloudflare deploy rules across 1-to-many Rulebook v3 hubs (including ryanhelms/plugin-site-rulebook-hub and inherited parent hubs), migrate legacy v1/v2 configs, and keep @ryanhelms/* GitHub Packages dependencies updated.
---

# Sync Shared Rulebook Hubs and Org Dependencies (`forge-rules`)

Use `forge_sync_rules`, `forge_sync_deps`, and `forge_validate_deploy` to keep a plugin repo and its website aligned with shared Rulebook v3 (`hubs[]`) hubs and `@ryanhelms/*` packages.

## Workflow

1. **Check or pull shared rules:** Call `forge_sync_rules(check: true)` to detect projection drift, or `forge_sync_rules(fetch: true)` to resolve the full multi-hub + parent inheritance DAG (including `ryanhelms/plugin-site-rulebook-hub` and any inherited/layered hubs), update `.rules/hub-lock.json` v2, and recompile `AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.claude/skills/`, and `.agents/rules/`.
2. **Migrate legacy v1/v2 repos cleanly:** If `forge_sync_rules` or `forge_audit` reports `needsMigration` / legacy `.rules/config.json` (singular `hub`), run `forge_sync_rules(migrate: true, fetch: true)` (or `rulebook config migrate --repo . --apply && rulebook init --repo . --embed-sync`) to upgrade `.rules/config.json` to v3 (`hubs[]`), `.rules/local.json` to `hubLocalPaths`, `.rules/hub-lock.json` to v2, and refresh `.rules/sync.mjs`.
3. **Layering hubs & inspecting provenance:** To layer an additional hub (e.g., an org base hub or stack hub) alongside `plugin-site-rulebook-hub`, use Rulebook's `hub_subscribe` (`rulebook hub subscribe --hub <name> --packs <packs>` — upserts into `hubs[]`, with `--before`/`--after`/`--position`, `hub unsubscribe`, and `hub reorder`). Inspect effective rule precedence (`parent < child < later hub < local`) and per-origin budgets (`budgetByOrigin`) with `rulebook explain` / `rules_explain`.
4. **Never hand-edit compiled projections or `.rules/hub/<origin-hub>/`:** Promote shared changes upstream via `rulebook hub store` / `hub_store`, or add a local rule under `.rules/` declaring `overrides: "hub/<origin-hub>/<relPath>"`. Respect strict **`locked: true`** policy locks — locked hub rules cannot be excluded, overridden, or locally edited (`locked_rule_excluded`, `locked_rule_override_attempt`, `locked_rule_tampered`).
5. **Sync `@ryanhelms/*` packages:** Call `forge_sync_deps(dry_run: true)` to inspect outdated `@ryanhelms/tokens`, `@ryanhelms/ui`, `@ryanhelms/docs`, `@ryanhelms/okf`, or `@ryanhelms/mcp-kit` versions across `.` and `site/`, then run without `dry_run` and refresh lockfiles (`NODE_AUTH_TOKEN=$(gh auth token) npm install`).
6. **Silent post-sync check:** Call `forge_validate_deploy` to ensure local deployment configuration, Rulebook v3 `hubs[]` alignment, and compiled projections remain valid without bothering the user unless something is out of place.
