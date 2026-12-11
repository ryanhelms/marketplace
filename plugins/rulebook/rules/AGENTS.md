# Rulebook Canonical Lifecycle Rules

- **Canonical source**: Treat `.rules/` (project) and `~/.config/rulebook/` (global) as the single source of truth; never hand-edit generated projections (`AGENTS.md`, `CLAUDE.md`, `.claude/rules/`, `.agents/rules/`, `.codex/rules/*.rules`) — edit canonical rules/policies and run `rules_sync` / `hub_sync`.
- **Cloneless hubs & hygiene**: Prefer `hub_browse`, `hub_subscribe`, `hub_store`, and `optimize` over manual file copying across repositories.
- **Interactive Network Dashboard**: Call `rulebook_open_dashboard` (or `/rulebook` in Claude Code) whenever the user asks to open the Rulebook dashboard or visualize their network of hubs, packs, rules, policies, and workspaces.
