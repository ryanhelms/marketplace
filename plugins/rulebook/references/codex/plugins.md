---
provider: codex
topic: plugins
title: "OpenAI Codex: Plugin Packaging, Manifests, MCP & Marketplaces"
summary: "Covers Codex plugin manifests (portable plugin.json vs .codex-plugin/plugin.json), supported components (skills, MCP, apps, local hooks), lack of plugin rules, .mcp.json placeholder caveat, and marketplace catalogs."
tags:
  - codex
  - plugins
  - manifest
  - marketplace
  - mcp
  - hooks
verified: "2026-12-10"
sources:
  - "https://developers.openai.com/plugins/build/plugins.md"
  - "https://developers.openai.com/plugins/deploy/submission.md"
  - "https://developers.openai.com/plugins/guides/submit-claude-plugin.md"
  - "https://learn.chatgpt.com/docs/plugins.md"
---

# OpenAI Codex: Plugin Packaging, MCP & Marketplaces

## Manifest Formats

1. **Portable Agent Plugins format (recommended for new standalone packages)**:
   - Root `plugin.json` with `"$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"`, auto-discovered `skills/`, `mcp.json`, and Codex/OpenAI settings under `extensions["com.openai"]`.
   - Note: If `extensions["com.openai"]` is an object in root `plugin.json`, it completely replaces `.codex-plugin/plugin.json` (not merged).
2. **Codex compatibility format (ideal for multi-harness plugins alongside `.claude-plugin/` and `.antigravity-plugin/`)**:
   - `.codex-plugin/plugin.json` declaring `name`, `version`, `description`, `author`, `skills: "./skills/"`, `mcpServers: "./.mcp.json"`, and `interface` (`displayName`, `shortDescription`, `developerName`, `defaultPrompt`).
   - All manifest paths must start with `./` and stay inside the plugin root.
   - Codex also recognizes fallback `.claude-plugin/plugin.json` and legacy `.claude-plugin/marketplace.json`.

## Supported vs. Unsupported Components

- **Supported**: `skills/` (`SKILL.md` + optional `onboardingSkill`), `mcpServers` (`.mcp.json` / `mcp.json`), `apps` (`.app.json`), `interface`, and local-only `hooks/` (`hooks/hooks.json`, unsupported in public directory / ChatGPT Work cloud, requires user trust via `/hooks`).
- **Not supported**: **No `rules/`, `AGENTS.md`, or `.rules` execpolicy component in plugins.** Deliver agent instructions via `skills/` (or local trusted `SessionStart` hooks).
- **Critical `.mcp.json` placeholder caveat**: In `.mcp.json`, Codex passes `${CLAUDE_PLUGIN_ROOT}` literally in `args` rather than expanding it. Multi-harness `.mcp.json` launchers should resolve the plugin root at runtime (checking env vars `RULEBOOK_PLUGIN_ROOT`, `CLAUDE_PLUGIN_ROOT`, `CODEX_PLUGIN_ROOT`, `PLUGIN_ROOT`, plus `~/.codex/plugins/cache/` and `~/.claude/plugins/cache/`) while leaving `cwd` bound to the workspace.

## Marketplaces & Surfaces

- **Catalog locations**: `$REPO_ROOT/.agents/plugins/marketplace.json`, legacy `$REPO_ROOT/.claude-plugin/marketplace.json`, and `~/.agents/plugins/marketplace.json`.
- **CLI**: `codex plugin marketplace add|list|upgrade|remove` and `/plugins`.
- **Install cache**: `~/.codex/plugins/cache/$MARKETPLACE/$PLUGIN/$VERSION/`.
- **Surface caveat**: Supported in ChatGPT web/desktop/mobile, Codex desktop app, and Codex CLI; **not supported in the Codex IDE extension**.
