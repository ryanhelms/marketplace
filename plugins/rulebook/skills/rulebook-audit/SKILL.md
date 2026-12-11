---
name: rulebook-audit
description: Audit project or global repository rules across Claude Code, OpenAI Codex, and Google Antigravity for frontmatter errors, glob/brace hazards, budgets, projection drift, hub freshness, contradictions, and bloat.
---

# Audit Cross-Harness Rules (`rulebook-audit`)

Run a deterministic static audit plus a semantic quality review for **project** or **global** scope, grounded in bundled provider reference documentation.

## Pass 1: Deterministic Static Audit

1. Call `rules_status`, `rules_audit(scope: "project")`, and `rules_explain(scope: "project")` (and `scope: "global"` if global rulebook is installed).
2. For any finding carrying a `docUri`, call `docs_read(uri: finding.docUri)` when extra remediation detail is needed.
3. Report all errors and warnings by severity (including legacy v2 config needing `rules_migrate_config`, multi-hub freshness, policy lock violations `locked_rule_excluded` / `locked_rule_override_attempt` / `locked_rule_tampered`, inheritance cycles or transitive ref conflicts, local edits to pulled hub files, or absolute machine paths leaked into committed `.rules/config.json`) along with the per-hub (`budgetByOrigin`) and total budget table:
   - `AGENTS.md` bytes vs Antigravity's **24,000 B** per-file cap
   - Combined `AGENTS.md` bytes vs Codex's **32,768 B** `project_doc_max_bytes` cap
   - `AGENTS.md` line count vs Claude Code's **200-line** adherence target
   - Estimated always-on tokens (global + project) vs Antigravity's **20,000-token** aggregate budget

## Pass 2: Semantic Quality Audit

1. Call `rules_list(scope)` and read canonical rules via `rules_read(scope, name)`.
2. Flag:
   - Contradictions across global, hub, and local project rules.
   - Oversized `always` rules that should move to `mode: glob` or `mode: on-demand`.
   - Multi-step procedures that belong in a Skill, or hard shell blocks that belong in Hooks / `.codex/rules/*.rules`.
   - Repo-derivable filler and dead file/command references.
   - Reusable project rules that are good candidates to promote to a centralized hub via `hub_store`.

## Remediation

Present concise, prioritized fixes. Apply approved edits via `rules_upsert` / `rules_remove` (or `hub_store` / `hub_sync`) and re-run `rules_audit` to verify a clean pass.
