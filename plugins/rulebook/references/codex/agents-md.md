---
provider: codex
topic: agents-md
title: "OpenAI Codex: AGENTS.md Discovery, Overrides, Root Markers & Trust Gate"
summary: "Exact AGENTS.md and AGENTS.override.md discovery order (global + project root down to CWD), project_doc_fallback_filenames restrictions, project_root_markers, and untrusted-project skipping."
tags:
  - codex
  - agents-md
  - override
  - discovery
  - trust
  - config-toml
verified: "2026-12-10"
sources:
  - "https://learn.chatgpt.com/docs/agent-configuration/agents-md.md"
  - "https://learn.chatgpt.com/docs/config-file/config-reference.md"
  - "https://learn.chatgpt.com/docs/third-party/github.md"
---

# OpenAI Codex: `AGENTS.md` Discovery, Overrides & Trust Gate

## Supported Paths & Resolution Order

1. **Global (`$CODEX_HOME`, default `~/.codex`)**:
   - Checks `$CODEX_HOME/AGENTS.override.md` first, then falls back to `$CODEX_HOME/AGENTS.md`.
   - `project_doc_fallback_filenames` does **not** apply to global `$CODEX_HOME`.
   - Empty global `AGENTS.override.md` falls through to `AGENTS.md`.
2. **Project scope (project root -> intermediate dirs -> CWD, inclusive)**:
   - Walks upward from CWD to find the nearest ancestor containing a marker from `project_root_markers` (default `[".git"]`). If no marker is found (or `project_root_markers = []`), checks only CWD.
   - Project-local `.codex/config.toml` cannot override `project_root_markers` for `AGENTS.md` discovery.
   - In each directory along **project root -> CWD**, checks in order and includes **at most one file per directory**:
     1. `AGENTS.override.md`
     2. `AGENTS.md`
     3. Each bare filename in `project_doc_fallback_filenames`
   - **Bare filenames only**: Entries containing `/`, `\`, `:`, `.` or `..` in `project_doc_fallback_filenames` are rejected with a warning. You cannot point fallbacks into subdirectories like `.rules/` or `docs/`.
   - **Empty override edge case in project scope**: An empty project `AGENTS.override.md` shadows and suppresses `AGENTS.md` in that directory rather than falling back to it.

## Merge Order & Precedence

- Concatenated top-down: Global `$CODEX_HOME/AGENTS.md` -> Host/thread instructions -> Project root `AGENTS.md` -> intermediate directories -> CWD `AGENTS.md`, wrapped in `<INSTRUCTIONS>...</INSTRUCTIONS>`.
- Later instructions take precedence, so files closer to CWD override repo root, which overrides global.
- Rebuilt at session start (restart Codex to reload changes).

## Untrusted Project Behavior

- If a project is marked `trust_level = "untrusted"` in `~/.codex/config.toml`, Codex skips **both** project `.codex/` layers (`config.toml`, `hooks.json`, `rules/`) **and** project `AGENTS.md` files (global `~/.codex/AGENTS.md` still loads).

## Code Review Integration

- GitHub PR / GitLab MR code review (`@codex review`) reads `## Code Review Rules` inside root and nested `AGENTS.md` files covering each changed file.
