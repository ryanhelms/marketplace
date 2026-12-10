---
provider: antigravity
topic: manifests-and-includes
title: "Google Antigravity: .agents/rules.json Manifests & @[label](path) Includes"
summary: "Schema and path resolution rules for .agents/rules.json (exact names only, no wildcards, no tilde expansion) plus @[label](path) inline frontmatter-stripping includes vs @filename references."
tags:
  - antigravity
  - rules-json
  - manifests
  - includes
  - frontmatter-stripping
  - sharing
verified: "2026-12-10"
sources:
  - "https://antigravity.google/docs/rules.md"
  - "https://antigravity.google/docs/customization-discovery.md"
---

# Google Antigravity: `.agents/rules.json` Manifests & File Includes

## `.agents/rules.json` Discovery Manifest

Manifests (`rules.json`, `skills.json`, `agents.json`, `plugins.json`) can live in any `.agents/` folder between workspace folder and repo root, in `~/.gemini/config/`, or at `<plugin-root>/rules.json`. They **add to** default discovery (except top-level `exclude`).

```json
{
  "inherits": [
    {
      "path": "../shared-config/.agents/rules.json",
      "include_only": ["api-rules.md"],
      "exclude": ["legacy.md"]
    }
  ],
  "entries": [
    {
      "path": "../shared-rules",
      "exclude": ["deprecated_rules.md"]
    },
    {
      "path": ".agents/rules",
      "include_only": ["frontend/react.md"]
    }
  ],
  "exclude": ["unwanted-rule.md"]
}
```

### Exact Manifest Semantics (Live Docs Authoritative)

- **1-level directory scans**: Each directory in `entries` is scanned **one level deep**; load nested files via `include_only: ["frontend/react.md"]` or by pointing `path` directly at `.agents/rules/frontend`.
- **Exact names only (NO wildcards or regex)**: `include_only` and `exclude` match exact item names (file name with or without `.md`, or nested relative path). Patterns like `load-*` or `experimental-.*` do **not** match.
- **Top-level `exclude`**: Hides matching items across every discovered location, including `~/.gemini/config/` (except CLI-only skill folders).
- **Path resolution**:
  - Project `.agents/rules.json`: relative `path` resolves from the directory containing `.agents/`, falling back to repo root.
  - Inherited external manifest: resolves from the directory containing its `.agents/`.
  - Personal `~/.gemini/config/rules.json`: `entries` resolve from `~/.gemini/config/`; use **absolute paths** in `inherits`.
  - **No `~/` expansion in JSON manifests**: Always write absolute paths instead of `~/` inside `rules.json`.

## File Includes Inside Any Rule File

Supported inside `AGENTS.md`, `GEMINI.md`, and `.agents/rules/*.md`:

1. **`@[label](path)` — Inline Content Include**:
   - Splices the target file's content into the rule **before** prompt evaluation and **before** the 24 KB per-file cap.
   - Relative paths resolve from the **directory containing the rule file**; `~/` **does** expand here.
   - **Strips YAML frontmatter**: If the included file contains YAML frontmatter, Antigravity strips it and splices only the Markdown body.
2. **`@filename` — Canonical Path Pointer (No Inlining)**:
   - Does **not** inline content; resolves and rewrites the path to a canonical workspace path (`@/workspace/path`) for on-demand reads.
