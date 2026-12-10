---
name: rulebook-hub
description: Initialize, register, browse, store/promote rules into, subscribe to, and sync from an optional centralized rulebook hub repository across project and global scopes.
---

# Manage Centralized Rulebook Hub (`rulebook-hub`)

Use this skill only when the user wants centralized multi-repo rule sharing via a dedicated git repository (rulebook works standalone without a hub).

## Workflows

### 1. Initialize a New Centralized Hub Repository
1. Ask the user for the target repository directory (e.g., `~/GitHub/<org>/my-rulebook`), optional logical hub `name`, and optional git `remote`.
2. Call `hub_init` with `hub_path`, `name`, `remote`, `git_init: true`, `commit: true` (auto-commits locally by default; never auto-pushes), and `register: true`.
3. Report the created `rulebook-hub.json`, `rules/`, `packs/base.json`, `README.md`, local commit hash, and global registration in `~/.config/rulebook/config.json`.

### 2. Register an Existing Local or Remote Hub
- Call `hub_register` with `action: "register"`, `name`, and `hub_path` and/or `remote` (`set_default: true` if desired).
- To inspect registered hubs: call `hub_register` with `action: "list"` (or `rules_status`).

### 3. Browse, Search, or Read Hub Rules
- Call `hub_browse` with `action: "catalog"` (list all packs and rules), `action: "search"` + `query`, or `action: "read"` + `rule_path`. Pass `fetch: true` when refreshing a remote-cached hub.

### 4. Store or Promote a Rule into the Hub
1. Consult `docs_matrix` for the rule's `mode` (`always`, `glob`, `on-demand`, `manual`) to verify cross-provider compliance.
2. Call `hub_store`:
   - **New/updated hub rule**: pass `name` (e.g., `stacks/node-esm.md`), `mode`, `description`, `paths` (for `glob`), `body`, and optional `pack` (e.g., `node-ts`).
   - **Promote from current project**: pass `from_repo_rule` (e.g., `api.md`), optional destination `name`, optional `pack`, and optional `link_local: true` (replaces the local copy with a hub subscription + pull).
3. `hub_store` validates frontmatter/globs, updates `packs/<pack>.json` and hub `README.md`, and **auto-commits locally** (`commit: true` default; never auto-pushes). Tell the user the commit hash so they can push when ready.

### 5. Subscribe a Project or Global Install to a Hub
1. Confirm target `scope` (`"project"` or `"global"`), hub `name`, and desired `packs` / `include` / `exclude`.
2. Call `hub_subscribe` — stores a portable subscription in `.rules/config.json` (never writing machine-specific absolute paths into committed project config) or `~/.config/rulebook/config.json`, materializes rules into `hub/<name>/` with SHA-256 locking in `hub-lock.json`, and compiles all harness projections.

### 6. Pull / Check Hub Updates
- Check freshness without writing: `hub_sync(scope, check: true, fetch: true)`.
- Pull latest subscribed rules and re-sync projections: `hub_sync(scope, fetch: true)`.
- If `hub_sync` flags local edits to a pulled file inside `.rules/hub/<name>/`, **do not pass `force: true` blindly** — offer either `hub_store` to push the edit upstream or creating a local rule in `.rules/` with `overrides: "hub/<name>/<rel>"`.
