---
provider: codex
topic: budgets-and-limits
title: "OpenAI Codex: 32 KiB Byte Budget, Verbatim Injection & Symlinks"
summary: "Details Codex's 32 KiB combined project_doc_max_bytes cap, raw byte truncation, lack of frontmatter stripping or @includes, and symlink behavior across AGENTS.md, skills, and execpolicy."
tags:
  - codex
  - budgets
  - truncation
  - frontmatter
  - symlinks
  - project-doc-max-bytes
verified: "2026-12-10"
sources:
  - "https://learn.chatgpt.com/docs/agent-configuration/agents-md.md"
  - "https://learn.chatgpt.com/docs/config-file/config-reference.md"
---

# OpenAI Codex: Byte Budget, Verbatim Injection & Symlinks

## Combined `project_doc_max_bytes` Limit (Default 32 KiB)

- **Default**: `32,768` bytes (**32 KiB**).
- **Combined project scope**: Applies to the **sum of all discovered project `AGENTS.md` files** (root -> CWD). Does not truncate global `~/.codex/AGENTS.md` or thread instructions (though a warning is emitted if the combined total exceeds the threshold).
- **Truncation mechanics**:
  - Codex reads project files top-down from project root to CWD, decrementing `remaining`.
  - When a file exceeds `remaining`, Codex truncates its **raw byte buffer** (`String::from_utf8_lossy`) and emits a warning.
  - Once `remaining == 0`, **all remaining deeper files are skipped completely** — so an oversized root `AGENTS.md` silently drops subdirectory `AGENTS.md` files.
  - Setting `project_doc_max_bytes = 0` disables project `AGENTS.md` loading entirely.
- **Separate managed cap**: Managed `additional_developer_instructions` (`requirements.toml`) and host thread instructions enforce a hard 10,000 estimated-token limit.

## Verbatim Injection (No Frontmatter Stripping, No `@` Includes)

- Codex reads `AGENTS.md` verbatim as raw UTF-8 text and injects it inside `<INSTRUCTIONS>...</INSTRUCTIONS>`.
- **YAML frontmatter is NOT stripped**: Leaving `---\nmode: ...\n---` in `AGENTS.md` wastes bytes against the 32 KiB cap and injects raw metadata into the prompt. Rulebook always strips canonical frontmatter when compiling `AGENTS.md`.
- **`@file` includes are NOT expanded**: References like `@docs/foo.md` or `@[label](path)` are treated as plain text (the model must explicitly read files via tools).

## Symlink Behavior Matrix

| Target | Symlinks Followed? | Notes |
| :--- | :--- | :--- |
| `AGENTS.md` / `AGENTS.override.md` / fallbacks | **Yes** | Broken symlinks or non-file targets are ignored. |
| `.agents/skills/<name>` | **Yes** | Symlinked skill directories are explicitly supported. |
| `.codex/rules/*.rules` | **No** | `DirEntry::file_type().is_file()` skips symlinks without dereferencing. |
