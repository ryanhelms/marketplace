---
name: forge-rules
description: Synchronize shared development, git branching, Helms UI, and Cloudflare deploy rules from ryanhelms/plugin-rulebook-hub and keep @ryanhelms/* GitHub Packages dependencies updated.
---

# Sync Shared Rulebook Hub and Org Dependencies (`forge-rules`)

Use `forge_sync_rules` and `forge_sync_deps` to keep a plugin repo and its website aligned with shared organization rules and packages.

## Workflow

1. **Check or pull shared rules:** Call `forge_sync_rules(check: true)` to detect projection drift, or `forge_sync_rules(fetch: true)` to pull the latest rules from `ryanhelms/plugin-rulebook-hub` and recompile `AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, and `.agents/rules/`.
2. **Never hand-edit compiled projections or `.rules/hub/`:** Promote shared changes upstream to `ryanhelms/plugin-rulebook-hub` via `rulebook hub store`, or create a local rule in `.rules/` with `overrides: "hub/plugin-rulebook-hub/<relPath>"`.
3. **Sync `@ryanhelms/*` packages:** Call `forge_sync_deps(dry_run: true)` to inspect outdated `@ryanhelms/tokens`, `@ryanhelms/ui`, `@ryanhelms/okf`, or `@ryanhelms/mcp-kit` versions across `.` and `site/`, then run without `dry_run` and refresh lockfiles (`NODE_AUTH_TOKEN=$(gh auth token) npm install`).
