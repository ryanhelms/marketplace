---
provider: claude
topic: imports-and-symlinks
title: "Claude Code: @path Imports, Symlinks, claudeMdExcludes & --add-dir"
summary: "How @path imports work (4-hop depth, approval prompts, Cowork), symlink limitations (external paths: dropped, Write refusal, Windows), claudeMdExcludes, and --add-dir rules."
tags:
  - claude
  - imports
  - symlinks
  - excludes
  - add-dir
  - security
verified: "2026-12-10"
sources:
  - "https://code.claude.com/docs/en/memory.md"
  - "https://code.claude.com/docs/en/settings-reference.md"
  - "https://code.claude.com/docs/en/errors.md"
---

# Claude Code: `@path` Imports, Symlinks, Excludes & `--add-dir`

## `@path` Imports

- **Syntax**: `@path/to/file` in `CLAUDE.md`, `CLAUDE.local.md`, or `AGENTS.md`. Skipped inside inline code spans and fenced code blocks.
- **Path resolution**: Relative paths resolve relative to the **file containing the import**, not `cwd`. `~/...` and absolute paths are supported.
- **Spaces & quotes**: Escape spaces with backslashes (`@Design\ Docs/api.md`). Quoted paths are **never** imported.
- **Recursion depth**: Maximum **4 hops**. Binary files are skipped.
- **Eager context cost**: Imported files load eagerly alongside the parent file (splitting into `@` imports organizes content but does not reduce startup context).
- **External import approval**: Any project-level import resolving outside `cwd` triggers a once-per-project approval dialog (declining disables external imports for that project). User-scope files skip the dialog except in desktop **Cowork** sessions (which skip external user-scope imports unconditionally).

## Symlink Behavior & Hazards

- **Inside working directory**: `.claude/rules/` file and directory symlinks pointing inside the project load normally (scoped and unscoped).
- **Outside working directory (CRITICAL)**:
  - External symlinks (including a symlinked `.claude` folder) require the per-project external-imports approval dialog.
  - **Even after approval, ONLY unscoped rules without a `paths:` field load** — path-scoped rules symlinked from outside the project are silently skipped.
  - Desktop **Cowork** sessions unconditionally skip symlinked/hard-linked `~/.claude/CLAUDE.md` and external `~/.claude/rules/` symlinks.
- **`Edit`/`Write` refusal**: Claude Code refuses to write through a symlink (`CLAUDE.md -> AGENTS.md`) and directs edits to the symlink target.
- **Windows portability**: Git without `core.symlinks=true` checks out symlinks as plain one-line text files.
- **Security hardening**: Network/kernel paths (UNC `\\server\share`, `\??\`, `/net`, `/Network`, `/.vol`) are never followed (`\\wsl$` exempt). Circular symlinks are skipped with `Instruction file not loaded`.

## `claudeMdExcludes`, `--add-dir` & Discovery Controls

- **`claudeMdExcludes`**: Array of globs/paths matched against **absolute paths** (prefix relative-style globs with `**/`). Merges additively across user, project, local, and managed settings; covers `CLAUDE.md`, `CLAUDE.local.md`, `.claude/rules/**`, and `AGENTS.md` (matches both symlink path and resolved target since v2.1.239). Cannot exclude managed policy `CLAUDE.md`.
- **`--add-dir` / `/add-dir`**: Loads memory files **only** when `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1`. Even then, it loads only `CLAUDE.md`, `.claude/CLAUDE.md`, `CLAUDE.local.md`, and **unscoped** `.claude/rules/*.md` — never `paths:` rules and never `AGENTS.md`.
- **`permissions.additionalDirectories`**: Grants file access only; **never** loads rules or skills.
- **Disable flags**: `--setting-sources user,project,local`, `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, `--bare` / `CLAUDE_CODE_SIMPLE=1`, `--safe-mode`.
