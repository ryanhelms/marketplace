---
provider: claude
topic: modular-rules
title: "Claude Code: Modular .claude/rules/, Frontmatter, Globs & Brace Budget"
summary: "Recursive scanning of .claude/rules/**/*.md, paths: frontmatter rules, glob semantics, unknown key handling, and the 1,000-pattern / 4 MiB brace-expansion budget."
tags:
  - claude
  - modular-rules
  - paths
  - globs
  - frontmatter
  - brace-expansion
verified: "2026-12-10"
sources:
  - "https://code.claude.com/docs/en/memory.md"
  - "https://code.claude.com/docs/en/changelog.md"
---

# Claude Code: Modular `.claude/rules/`, Frontmatter & Globs

## Discovery

- **Recursive scanning**: Claude Code discovers all `.md` files recursively under `.claude/rules/` (project + ancestors + lazy subdirs) and `~/.claude/rules/` (user).
- **File extension**: Only `.md` files are discovered.
- **Absent frontmatter / absent `paths:`**: The rule is **unscoped** and loads unconditionally at session start (same priority as `.claude/CLAUDE.md`).

## YAML Frontmatter Semantics

- **`paths` is the ONLY frontmatter key Claude Code reads** from a rule file.
- **Unknown keys are ignored without error** (e.g., `trigger`, `description`, `globs`).
  - **Critical hazard**: Because Claude ignores `trigger`, `description`, and `globs`, an Antigravity rule file with `trigger: model_decision` or `trigger: manual` (and no `paths:`) will be loaded **unconditionally always-on** if placed in `.claude/rules/`.
- **Malformed YAML**: Ignored, causing the rule to load unconditionally as if it had no `paths:`. Run `claude --debug` to inspect parse errors.
- **Frontmatter stripping**: Valid YAML frontmatter is stripped before injection into context.
- **Accepted `paths` formats**:
  ```yaml
  ---
  paths:
    - "src/api/**/*.ts"
    - "src/**/*.{ts,tsx}"
  ---
  ```
  (A comma-separated string `paths: "src/**/*.ts, lib/**/*.ts"` is also accepted, though a quoted YAML array is cleaner and less error-prone.)

## Glob Matching Rules

- **Base directory**:
  - Project rules: the directory containing the rule's `.claude/` folder.
  - User rules (`~/.claude/rules/`): the session's primary working directory.
- **Pattern semantics**:
  - `**/*.ts` — `.ts` files anywhere under base dir.
  - `src/**/*` — all files under `<base>/src/`.
  - `*.md` — `.md` files **anywhere** under base dir (not just root).
  - `/*.md` — `.md` files **directly** in base dir only.
  - `src/components/*.tsx` — direct children of `src/components/`.
- **Brackets & quoting**:
  - `[` begins a character class; an unclosed bracket like `photos [2024/**` matches **nothing** (other valid patterns in the same `paths` list still work).
  - Match a literal `[` by escaping inside single quotes: `'photos \[2024/**'`.
  - Always quote YAML values starting with `*` or `{` to prevent YAML alias / flow-mapping syntax errors.
- **Brace expansion & DoS budget (v2.1.217+)**:
  - Brace expansion (`src/**/*.{ts,tsx}`, `{a,b}/{c,d}/*.ts`) is supported.
  - All brace patterns in a rule's `paths` list share **one combined budget of 1,000 expanded patterns and 4 MiB** (patterns without braces do not consume budget).
  - Any pattern exceeding the budget is used **unexpanded** (literal `{...}` matches no files).

## On-Demand Triggering

Path-scoped rules activate dynamically in both interactive and `-p` headless sessions when Claude touches a matching file via `Read`, `Write`, `Edit`, or single-file Bash read commands (`cat`, `head`, `tail`, `sed -n`, `grep`), and fire the `InstructionsLoaded` hook with `load_reason: "path_glob_match"`.
