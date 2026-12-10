---
provider: claude
topic: budgets-and-auditing
title: "Claude Code: Size Limits, Truncation Caps & Built-In Auditing"
summary: "Recommended <200 line CLAUDE.md target, dynamic startup warnings, 4 MiB hard skip, 40k/200k/150k on-demand per-file truncation limits, and /doctor prompt-audit."
tags:
  - claude
  - budgets
  - limits
  - truncation
  - auditing
  - doctor
verified: "2026-12-10"
sources:
  - "https://code.claude.com/docs/en/memory.md"
  - "https://code.claude.com/docs/en/best-practices.md"
  - "https://code.claude.com/docs/en/context-window.md"
  - "https://code.claude.com/docs/en/changelog.md"
---

# Claude Code: Size Limits, Truncation & Built-In Auditing

## Size & Length Thresholds

| Threshold | Scope | Exact Behavior |
| :--- | :--- | :--- |
| **Recommended: `< 200` lines** | Per `CLAUDE.md` file | Longer files reduce instruction adherence and waste startup context every turn. |
| **Startup & `/status` length warnings** | Per file and combined startup total | Each `CLAUDE.md`, unscoped rule, and `@path` import counts separately. Threshold scales dynamically with the model's context window (v2.1.169+) and flags combined multi-file bloat (v2.1.281+). |
| **Hard skip: 4 MiB** | Any `CLAUDE.md` file | Skipped completely if larger than 4 MiB. |
| **On-demand truncation (v2.1.309+)** | Lazy-loaded subdir `CLAUDE.md` / `CLAUDE.local.md`, subdir `.claude/rules/`, and `paths:` rules | **40,000 chars** (200K context); **200,000 chars** (1M context on Opus 4.6 / Sonnet 4.6); **150,000 chars** (1M context on later models). Injects prefix + note to read remainder via `Read`. `Write` refuses to overwrite a truncated file without reading it completely first. |
| **Brace-expansion budget (v2.1.217+)** | Combined across one rule's `paths:` | **1,000 expanded patterns and 4 MiB**; over-budget patterns remain unexpanded and match nothing. |
| **Auto memory `MEMORY.md`** | Auto memory index only | First **200 lines or 25 KB**, whichever comes first (separate from `CLAUDE.md`). |

## Authoring & Auditing Best Practices

- Keep always-on instructions focused on concrete, verifiable facts Claude cannot trivially infer from the codebase (build/test commands, non-obvious invariants, strict boundaries).
- Move area-specific constraints to `mode: glob` rules (`.claude/rules/` with `paths:`) and multi-step procedures to skills.
- Strip repo-derivable filler (directory trees, dependency inventories, generic software-engineering platitudes).
- Built-in diagnostics in Claude Code:
  - `/context all` — inspect every loaded memory and rule file.
  - `/doctor` — suggests cuts to checked-in `CLAUDE.md` and migrations to skills/scoped rules.
  - `/doctor prompt-audit [path]` (v2.1.283+) — audits `CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, rules, skills, commands, subagents, and output styles for contradictions, dead references, and outdated patterns.
