---
provider: codex
topic: modular-and-skills
title: "OpenAI Codex: Why No Modular Rules Folder Exists, Skills & Alternatives"
summary: "Codex has no modular Markdown rules directory; explains how to modularize guidance using AGENTS.md indexes, nested AGENTS.md, .agents/skills/, custom subagents, and lifecycle hooks."
tags:
  - codex
  - modular-rules
  - skills
  - hooks
  - subagents
  - progressive-disclosure
verified: "2026-12-10"
sources:
  - "https://learn.chatgpt.com/docs/build-skills.md"
  - "https://learn.chatgpt.com/docs/customization/overview.md"
  - "https://learn.chatgpt.com/docs/hooks.md"
  - "https://learn.chatgpt.com/docs/agent-configuration/subagents.md"
---

# OpenAI Codex: Modular Instructions, Skills & Alternatives

## No Modular Markdown Rules Folder

Codex has **no** modular Markdown rules folder equivalent to `.claude/rules/*.md` or `.agents/rules/*.md`:

- `.codex/rules/*.md` is **ignored** (`.codex/rules/` only loads `*.rules` Starlark execpolicy files).
- `.agents/rules/*.md` is **ignored** by Codex.
- Codex does **not** support YAML frontmatter, path/glob-scoped instruction rules, or `@file` includes inside `AGENTS.md`.

## Ways to Modularize Instructions in Codex

1. **Compact `## Modular Rules Index` in `AGENTS.md` (Rulebook default)**:
   - Lists `.rules/<file>.md` paths alongside their file globs or topic descriptions (~100 bytes per rule).
   - Works identically across Codex CLI, Codex Desktop, Codex IDE extension, and GitHub/GitLab Code Review without colliding with Antigravity's `.agents/skills/` discovery.
2. **Nested `AGENTS.md` / `AGENTS.override.md` in subdirectories**:
   - Loaded automatically along root -> CWD when starting Codex inside a subdirectory, and matched per changed file during PR review.
   - Shares the single 32 KiB `project_doc_max_bytes` combined budget with root `AGENTS.md`.
3. **Agent Skills (`.agents/skills/<name>/SKILL.md`)**:
   - Scanned in `.agents/skills` from `$CWD` up to `$REPO_ROOT`, `$HOME/.agents/skills` (user), `/etc/codex/skills` (admin), and enabled plugin `skills/` directories (deprecated fallbacks: `.codex/skills`, `~/.codex/skills`).
   - Progressive disclosure: injects only `name`, `description`, and path initially (capped at 2% of context window or 8,000 chars; `skills.max_context_tokens` max 10,000).
   - Explicit invocation via `$skill-name` / `/skills` (CLI/IDE) or `@skill-name` (ChatGPT); disable implicit activation via `agents/openai.yaml` (`policy.allow_implicit_invocation: false`).
   - **Cross-provider caution**: Both Codex and Antigravity scan `.agents/skills/`. Avoid projecting `on-demand` / `manual` rules into both `.agents/rules/` and `.agents/skills/` simultaneously, or Antigravity will load them twice.
4. **Custom subagents (`.codex/agents/<name>.toml`)**: Per-role `developer_instructions` and `[[skills.config]]`.
5. **Lifecycle hooks (`hooks.json`)**: `SessionStart` / `UserPromptSubmit` emitting `additionalContext` (requires hash-pinned user trust via `/hooks`).
6. **Deprecated mechanisms to avoid**: `~/.codex/prompts/*.md` (deprecated in favor of skills), `$CODEX_HOME/skills` (deprecated in favor of `~/.agents/skills`), `[profiles.<name>]` in `config.toml` (removed in Codex 0.134.0+).
