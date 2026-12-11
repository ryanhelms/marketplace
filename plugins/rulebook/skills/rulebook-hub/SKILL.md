---
name: rulebook-hub
description: Initialize, register, extend, browse, store/promote rules into, subscribe 1-to-many hubs, and sync centralized rulebook hub repositories (including hub inheritance, cross-hub packs, and policy locks) across project and global scopes.
---

# Manage Centralized Rulebook Hubs (`rulebook-hub`)

Use this skill when the user wants centralized multi-repo rule sharing via dedicated hub git repositories, multi-hub layering (`hubs: [...]`), or hub-to-hub inheritance (`extends` in `rulebook-hub.json`).

## Workflows

### 1. Initialize a New Centralized Hub Repository
1. Ask the user for the target repository directory (e.g., `~/GitHub/<org>/org-rules`), optional logical hub `name`, optional `remote`, optional parent `extends` hubs, and optional `required_packs`.
2. Call `hub_init` with `hub_path`, `name`, `remote`, `extends`, `required_packs`, `git_init: true`, `commit: true` (auto-commits locally by default; never auto-pushes), and `register: true`.
3. Report the created `rulebook-hub.json` (v2), `rules/`, `packs/base.json`, `README.md`, local commit hash, and global registration in `~/.config/rulebook/config.json`.

### 2. Configure Hub Inheritance & Required Packs (`hub_extend`)
- To make a specialized hub (e.g., `plugins-hub`) inherit from a base hub (e.g., `org-base`), call `hub_extend` with `action: "add"`, `hub_name` (or `hub_path`), `parent_name`, optional `parent_remote` (for transitive remote auto-resolution), `parent_ref`, and `packs` (omit `packs` to inherit parent `defaultPacks`).
- To remove a parent hub: `hub_extend(action: "remove", hub_name, parent_name)`.
- To set mandatory packs always pulled whenever a hub is used: `hub_extend(action: "set-required-packs", hub_name, required_packs: ["security"])`.

### 3. Register, Browse, Search, or Read Hub Rules
- Call `hub_register` with `action: "register"` / `"list"` / `"unregister"`.
- Call `hub_browse` with `action: "catalog"` (shows `extends`, `requiredPacks`, and cross-hub packs), `"search"` + `query`, or `"read"` + `rule_path`.

### 4. Store or Promote a Rule into a Hub
1. Consult `docs_matrix` for the rule's `mode` (`always`, `glob`, `on-demand`, `manual`).
2. Call `hub_store`:
   - Pass `locked: true` for base invariants that downstream child hubs and repos must not exclude or override.
   - Pass `overrides: "<parent-hub>/<relPath>"` (or matching explicit `id`) in a child hub to intentionally refine an unlocked parent rule.
   - Pass `pack` and optional `pack_extends` (supports intra-hub packs and cross-hub `"<parent-hub>:<pack>"`).
   - Pass `from_repo_rule` (+ `link_local: true`) to promote an existing project rule into a hub.

### 5. Subscribe 1-to-Many Hubs (Project or Global Scope)
- Call `hub_subscribe(action: "subscribe", scope, hub_name, packs, include, exclude)` — **upserts by hub name** by default without disturbing other subscribed hubs.
- Control sibling layer precedence (later overrides earlier): pass `before`, `after`, `position`, or `action: "reorder"` with `order: [...]`, or `replace: true` to replace the entire `hubs[]` list.
- Remove a hub cleanly (and prune its materialized files): `hub_subscribe(action: "unsubscribe", scope, hub_name)`.
- Rules materialize by originating hub under `hub/<origin-hub>/<relPath>` (deduplicating diamonds) with `resolvedOrder` pinned in `hub-lock.json` v2.

### 6. Pull, Explain Provenance, and Migrate v2 Configs
- Pull/check all direct and transitive hubs: `hub_sync(scope, check: true|false, fetch: true)`.
- Inspect resolved DAG, effective rules, override chains, and per-hub budget breakdown: `rules_explain(scope, rule?)`.
- Upgrade legacy v1/v2 configs (`.rules/config.json` / `~/.config/rulebook/config.json`) to config v3 (`hubs: [...]`) and `hub-lock.json` v2: preview via `rules_migrate_config(scope, dry_run: true)` then apply with `dry_run: false`.
