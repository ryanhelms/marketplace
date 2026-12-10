---
provider: antigravity
topic: rules-discovery
title: "Google Antigravity: Rules Discovery Across Surfaces, Walking Order & Deduplication"
summary: "All Antigravity rule locations across App, CLI, IDE Extensions, and Remote Agents; strict upward CWD->repo-root walk (no subfolder loading), precedence, live reload, and canonical-path symlink deduplication."
tags:
  - antigravity
  - discovery
  - scopes
  - surfaces
  - deduplication
  - symlinks
  - remote-agents
verified: "2026-12-10"
sources:
  - "https://antigravity.google/docs/rules.md"
  - "https://antigravity.google/docs/customization-discovery.md"
  - "https://antigravity.google/docs/remote-agents.md"
  - "https://antigravity.google/docs/changelog.md"
---

# Google Antigravity: Rules Discovery, Walking Order & Deduplication

## Supported Rule Locations

| Scope | Standalone (Always-On, Plain Markdown) | Modular (YAML Frontmatter Required) | Manifest |
| :--- | :--- | :--- | :--- |
| **Workspace & Parents (up to repo root)** | `<dir>/AGENTS.md`, `<dir>/GEMINI.md`, `<dir>/.agents/AGENTS.md`, `<dir>/.agents/GEMINI.md` | `<dir>/.agents/rules/*.md` *(legacy roots `.agent/`, `_agents/`, `_agent/` also recognized)* | `<dir>/.agents/rules.json` |
| **Global / Personal** | `~/.gemini/AGENTS.md`, `~/.gemini/GEMINI.md`, `~/.gemini/config/AGENTS.md`, `~/.gemini/config/GEMINI.md` | `~/.gemini/config/rules/*.md` | `~/.gemini/config/rules.json` |
| **Plugins (while enabled)** | `<plugin-root>/rules/AGENTS.md`, `<plugin-root>/rules/GEMINI.md` *(plugin-root `AGENTS.md`/`GEMINI.md` is ignored)* | `<plugin-root>/rules/<name>.md` | `<plugin-root>/rules.json` |
| **Shared-repo personal dir** | `<repo>/.gemini/config.json` -> `{"personal_customization_dir": "people/{user}"}` loads `people/{user}/.agents/` | Same `.agents/rules/*.md` | Same `.agents/rules.json` |

## Surface Nuances

- **Antigravity App**: Scans every folder added to a project upward to repo root; supports `@` rule mentions (`@rules:` / `@<rule-name>`) for `manual` rules.
- **Antigravity CLI (`agy`)**: Scans CWD and `--add-dir` / `/add-dir` folders upward to repo root. **Limitation**: CLI does **not** support `@` rule mentions, so `trigger: manual` rules cannot be invoked via `@` in the CLI.
- **Antigravity IDE & IDE Extensions** (VS Code, Visual Studio, Eclipse, JetBrains, Android Studio, Zed, Xcode): Loads workspace rules + global `~/.gemini/` rules.
- **Remote Agents**: Automatically loads committed `AGENTS.md` / `GEMINI.md` and `.agents/skills` in attached GitHub repos plus remote `~/.gemini`. Local workstation-only rules and plugins are not carried over.
- **Python SDK**: Does not auto-discover `.agents/` or `~/.gemini/config/`; uses explicit programmatic `system_instructions` and `skills_paths`.

## Walking Order, Subfolder Limit & Deduplication

- **Upward walk only**: Starts at each opened workspace folder and walks upward to the repository root (`.git`). Stops at repo root.
- **No subfolder loading below workspace root**: Antigravity explicitly does **not** load rules from subdirectories below the opened workspace folder (for example, `src/routes/AGENTS.md` is ignored when opened at repo root). Use root `trigger: glob` rules (`globs: "**/src/routes/**"`) for monorepo package rules.
- **Cumulative & live reloaded**: All discovered rules combine additively and are reread before each turn without restarting.
- **Canonical-path deduplication**: Rules are deduplicated by resolved file path — symlinks between `~/.gemini/AGENTS.md`, `GEMINI.md`, or symlinked rule folders are injected only once.
