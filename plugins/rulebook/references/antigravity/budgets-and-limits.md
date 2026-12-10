---
provider: antigravity
topic: budgets-and-limits
title: "Google Antigravity: 24 KB Per-File Cap & 20,000-Token Aggregate Rules Budget"
summary: "Hard 24,000-byte per-rule truncation cap (post-inline expansion), dedicated 20,000-token aggregate always-on/global rules budget, automatic demotion to pointers, and built-in plugin exemptions."
tags:
  - antigravity
  - budgets
  - limits
  - truncation
  - tokens
  - demotion
verified: "2026-12-10"
sources:
  - "https://antigravity.google/docs/rules.md"
  - "https://antigravity.google/docs/learn/context-and-tokens.md"
---

# Google Antigravity: Size Caps & Token Budgets

## Two Hard Rule Limits

| Limit | Threshold | Exact Behavior |
| :--- | :--- | :--- |
| **Per-rule-file cap** | **24 KB (`24,000` bytes)** | Measured **after** expanding `@[label](path)` inline includes. Files over 24,000 bytes are truncated on **line boundaries**. (`agy plugin validate` warns when a rule exceeds this cap.) |
| **Aggregate rules budget** | **20,000 tokens** (`defaultRulesBudget`) | Shared by all active **global** and **`always_on`** rules. Dedicated budget **separate** from the 20,000-token customization budget for skills, workflows, subagents, and MCP tools. |

## Over-Budget Demotion Behavior

- When active global + `always_on` rules exceed 20,000 tokens, Antigravity automatically **demotes the largest rule files** from full inline text to lightweight on-demand pointers:
  `- <path>: <description>`
- Because Antigravity uses `description` as the fallback pointer summary on demotion, adding a crisp `description:` to every canonical rule (even `glob` and `always` rules) ensures graceful degradation.
- Rules shipped by **built-in plugins** are exempt from the 20,000-token budget and always inline in full.

## Implications for Cross-Provider Rule Authoring

- Antigravity's **24,000-byte per-file cap** is stricter than Codex's 32,768-byte combined `AGENTS.md` cap — therefore keeping `AGENTS.md` (and every individual modular rule) **under 24,000 bytes** protects BOTH Antigravity and Codex from silent truncation.
- Move domain-specific or file-specific instructions out of `mode: always` into `mode: glob` or `mode: on-demand` (`trigger: model_decision`) so always-on context stays well under 20,000 tokens.
