---
provider: antigravity
topic: plugins
title: "Google Antigravity: Plugin Packaging, Multi-Tool Manifests, Rules, Hooks & MCP"
summary: "Native Antigravity plugin packaging (.antigravity-plugin/plugin.json vs plugin.json), schemas/v1/plugin.json fields, native vs extension-staging rules, plugin rules/, hooks.json, and mcp_config.json."
tags:
  - antigravity
  - plugins
  - manifest
  - multi-tool
  - mcp-config
  - hooks
  - marketplace
verified: "2026-12-10"
sources:
  - "https://antigravity.google/docs/plugins.md"
  - "https://antigravity.google/docs/build-plugins.md"
  - "https://antigravity.google/docs/customization-discovery.md"
  - "https://antigravity.google/schemas/v1/plugin.json"
  - "https://antigravity.google/docs/hooks.md"
  - "https://antigravity.google/docs/mcp.md"
---

# Google Antigravity: Plugin Packaging & Multi-Tool Coexistence

## Manifest Placement & Precedence

1. **`.antigravity-plugin/plugin.json`** (recommended for multi-provider repos alongside `.claude-plugin/plugin.json` and `.codex-plugin/plugin.json`): takes precedence over root `plugin.json` at runtime and promotes to root `plugin.json` in Marketplace bundles.
2. **`<plugin-root>/plugin.json`** (standalone Antigravity plugins; JSONC comments/trailing commas allowed).
3. **`.gemini-plugin/plugin.json`** (also recognized).

Always keep `skills/`, `agents/`, `rules/`, `scripts/`, `mcp_config.json`, and `hooks.json` at `<plugin-root>` — never inside `.antigravity-plugin/` (only `README.md` is also allowed inside `.antigravity-plugin/`).

## `plugin.json` Schema (`https://antigravity.google/schemas/v1/plugin.json`)

- `additionalProperties: false`: unknown top-level keys are silently discarded at runtime and flagged as warnings by `agy plugin validate`. Wrong types on known keys prevent the plugin from loading.
- **Supported keys**: `$schema`, `name` (globally unique; lowercase kebab-case for Marketplace; install dir name is the `customization://<dir>` key), `displayName`, `description`, `version`, `logo`, `suggestedPrompts` (up to 3), `skills` (extra relative dirs), `disabled`, `author`, `homepage`, `repository`, `license`, `keywords`, `category`, `extensions`.

## Critical Native vs. Import Staging Rule

- Antigravity does **not** directly discover `.claude-plugin/plugin.json` at runtime; `agy plugin import claude` converts pure Claude plugins (staging `.mcp.json` -> `mcp_config.json` and `hooks/hooks.json` -> root `hooks.json`).
- **CRITICAL**: When a repo ships **any native Antigravity manifest** (`.antigravity-plugin/plugin.json`, `plugin.json`, or `.gemini-plugin/plugin.json`), extension staging does **NOT** run.
- Therefore, multi-provider plugins shipping `.antigravity-plugin/plugin.json` **must** also ship native root files where needed:
  - `mcp_config.json` (root `mcpServers`, supports `${PLUGIN_ROOT}`, `${PLUGIN_DATA}`, and prompted `variables`; does not expand arbitrary OS env vars; `.mcp.json` is safely ignored at runtime).
  - `hooks.json` at plugin root (named hook groups at top level, NOT Claude's `"hooks"` wrapper; `PreToolUse`/`PostToolUse` use `[{"matcher": "...", "hooks": [...]}]` on Antigravity tool names; runs with `cwd = <plugin-root>`; fail open unless returning exit `0` + `{"decision": "deny", "reason": "..."}`).
  - `rules/` (optional `rules/AGENTS.md` plain Markdown or `rules/<name>.md` with YAML frontmatter; root `AGENTS.md` / `GEMINI.md` is safely ignored so contributor docs never leak into user sessions).
  - `skills/<name>/SKILL.md` (`name` must match folder name; `description` 1–1,024 chars; namespaced `<plugin>:<skill>`).

## Symlinks & Validation

- `agy plugin install` / `import` refuses plugins containing internal symlinks targeting outside the plugin root.
- Multi-tool files (`.claude-plugin/`, `.codex-plugin/`, `.mcp.json`) emit warnings (never errors) in `agy plugin validate` and do not block installation.

## Local Development & Zero-Install Debugging (`plugins.json`)

- **Workspace auto-load inside the plugin repo**: Add `.agents/plugins.json` with `{"entries": [{"path": "."}]}` (excluded from marketplace vendoring). Opening the repository in Antigravity loads the repo root live as a workspace plugin (`skills/` + `mcp_config.json` with `${PLUGIN_ROOT}` = repo root) with zero install step.
- **Global live-load across all workspaces**: Add `{"entries": [{"path": "/absolute/path/to/plugin-repo"}]}` to `~/.gemini/config/plugins.json` (Antigravity does **not** expand `~` in discovery manifests).
- **Precedence & shadowing**: Workspace `.agents/plugins.json` beats global plugins; however, an installed copy in `~/.gemini/config/plugins/<name>/` takes precedence over global `~/.gemini/config/plugins.json` and silently shadows a same-named plugin. Remove or disable the installed copy when developing globally.
- **Reload & validation**: Antigravity rereads skills and rules before each turn (`/skills reload` in CLI). Use `agy plugin validate --json <dir>` (filtering known multi-tool files `.mcp.json`, `mcp.json`, `AGENTS.md`, and shadowed root `plugin.json`) in CI.
