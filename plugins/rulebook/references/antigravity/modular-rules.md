---
provider: antigravity
topic: modular-rules
title: "Google Antigravity: Modular .agents/rules/, Frontmatter, Triggers & Glob Syntax"
summary: "Flat 1-level scanning of .agents/rules/*.md, mandatory snake_case trigger frontmatter, silent discard hazards, and strict comma-separated glob syntax (no braces, **/ prefix)."
tags:
  - antigravity
  - modular-rules
  - trigger
  - globs
  - frontmatter
  - always-on
  - model-decision
verified: "2026-12-10"
sources:
  - "https://antigravity.google/docs/rules.md"
  - "https://antigravity.google/docs/build-plugins.md"
  - "https://antigravity.google/docs/migration/cursor.md"
  - "https://antigravity.google/docs/changelog.md"
---

# Google Antigravity: Modular `.agents/rules/`, Triggers & Globs

## Flat Directory Scanning

- Antigravity scans **only immediate `.md` children** directly inside `.agents/rules/` (1 level deep).
- Nested subdirectories like `.agents/rules/frontend/react.md` are **silently ignored** unless registered in `.agents/rules.json`.
- **Rulebook convention**: Rulebook automatically flattens nested `.rules/frontend/react.md` into `.agents/rules/frontend--react.md` so every rule loads natively without maintaining `.agents/rules.json`.

## Mandatory YAML Frontmatter Schema

Standalone `AGENTS.md` / `GEMINI.md` files use plain Markdown with no frontmatter. Every modular `.md` file inside `rules/` **must** start with YAML frontmatter declaring a valid `trigger`:

```yaml
---
trigger: glob                 # Required: always_on | model_decision | glob | manual
description: "..."            # Required for model_decision; recommended for all rules
globs: "**/src/api/**/*.ts, **/src/api/**/*.tsx"   # Required for glob (singular `glob:` also accepted)
---
```

### Activation Modes (`trigger`)

1. **`always_on`**: Injected on every turn (subject to 24 KB per-file cap and 20,000-token aggregate budget). Prefer putting repo-wide always-on rules in `AGENTS.md` rather than `.agents/rules/` to avoid double-loading with Codex/Claude.
2. **`model_decision`**: Progressive disclosure — injects only file path and `description` upfront; agent reads the full file when relevant.
3. **`glob`**: Activates automatically when interacting with files matching `globs`.
4. **`manual`**: Never auto-loaded; attached only via explicit `@`-mention in App/IDE (unsupported in `agy` CLI).

## Critical Hazards

- **Silent discard**: Omitting frontmatter or specifying an unrecognized/camelCase trigger (e.g. `alwaysOn`, `modelDecision`) causes Antigravity to **silently discard the rule** (`agy plugin validate` errors on invalid frontmatter/trigger, skipping only `rules/README.md`).
- **Unknown frontmatter keys (e.g. Claude's `paths:`)**: Antigravity does **not** document tolerance for unknown keys in `rules/*.md`, and `paths:` is NOT an alias for `globs:`. Never mix Claude `paths:` and Antigravity `trigger:`/`globs:` in one file; compile separate native files from `.rules/`.
- **Strict `globs:` syntax**:
  - **Must be a single comma-separated string** — NEVER a YAML array.
  - **Quote patterns starting with `*`** (and quote `description:` values containing `:`) for valid YAML.
  - **No `{a,b}` brace expansion** — expand `**/*.{ts,tsx}` into `**/*.ts, **/*.tsx`.
  - **Matched against absolute paths and bare file names** — prefix workspace-relative directory paths with `**/` (`src/api/**/*.ts` -> `**/src/api/**/*.ts`), while bare filename globs like `*.py` work directly.
- **UTF-8 BOM**: Strip BOM from rule files to prevent parser issues across platforms.
