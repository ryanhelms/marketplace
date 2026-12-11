---
name: northstar
description: Autonomous tri-agent (Antigravity, Claude Code, Codex) roadmap and trajectory system backed by GitHub Wikis, Issues, Discussions, Milestones, and Projects v2. Use to inspect Northstar status, understand the canonical GitHub Wiki contract, or route to init, swarm, steering, and automation workflows.
---

# Northstar — Autonomous Tri-Agent Roadmap & Trajectory System

Northstar turns every repository's GitHub Wiki, Issues, Discussions, Milestones, and Projects v2 into a continuously evolving, Mermaid-visualized engineering compass driven by three distinct agent perspectives: **Antigravity (Gemini)**, **Claude (Claude Code)**, and **Codex**.

## Three-Layer Ownership Architecture

1. **Trajectory (`/wiki/Trajectory`) — Human-Owned North Star:** Defines Ultimate Vision, Prime Objectives (`NS-1..NS-N`), Non-Goals, Target Horizons, and Decision Triggers. Swarms read this as their supreme compass and **never silently overwrite it**.
2. **Living Roadmap (`/wiki/Roadmap` + `/wiki/Roadmap-Registry` + `/wiki/Roadmap-Ideas` + `/wiki/Roadmap-Log`) — Swarm-Synthesized SSOT:** Machine-parseable YAML registry (`Roadmap-Registry.md`) compiled deterministically into Mermaid dependency DAGs, Impact vs. Effort quadrants, North Star scorecards, step metadata cards, and a trigger-gated Idea Bank.
3. **GitHub Native Execution & Steering — Two-Way Sync:**
   - **GitHub Issues + Labels + Milestones:** Track promoted steps (`north-star`, `critical`, `very-important`) matched idempotently via `<!-- roadmap-id: rm-NNN -->`. Manual human label edits become `human_pin: true`.
   - **GitHub Discussions:** Host speculative `maybe-later` / `moonshot` brainstorms and tri-agent debate splits; human emoji reactions (`🚀` promote, `🤔` keep deferred, `👎` reject) steer future runs automatically.
   - **GitHub Projects v2:** Syncs tracked roadmap Issues into native GitHub Board, Table, and Roadmap timeline views.

## Standard Wiki Layout (Identical Across Every Repository)

| File in `<repo>.wiki.git` | Wiki URL | Role |
| :--- | :--- | :--- |
| `_Sidebar.md` | *(sidebar)* | Standardized Northstar navigation block (preserves custom links) |
| `Trajectory.md` | `/wiki/Trajectory` | Human-owned end goals, North Stars, Non-Goals, Decision Triggers |
| `Roadmap.md` | `/wiki/Roadmap` | Generated visual roadmap (Scorecard, Delta, Mermaid DAG, Quadrant, Metadata) |
| `Roadmap-Registry.md` | `/wiki/Roadmap-Registry` | Canonical YAML SSOT for every `rm-NNN` step |
| `Roadmap-Ideas.md` | `/wiki/Roadmap-Ideas` | Brainstorm incubator (`maybe-later`, `moonshot`, `idea`) & debate notes |
| `Roadmap-Log.md` | `/wiki/Roadmap-Log` | Immutable chronological swarm run ledger |

## Composable Step Taxonomy

- **Importance Tiers (`tier:*`):** `north-star` · `critical` · `very-important` · `nice-to-have` · `maybe-later` · `moonshot`
- **Lifecycle Status:** `idea` · `proposed` · `ready` · `in-progress` · `blocked` · `shipped` · `parked` · `superseded`
- **Horizons (`horizon:*`):** `now` · `next` · `later` · `someday`
- **Default Autonomy Mode:** `full-auto` (auto-pushes `.wiki.git`, syncs standard labels, Milestones, idempotent Issues, Discussions, and Projects v2; `wiki-auto` and `review` modes are also supported).

## Workflow Routing

- **First-time repo setup:** Read `northstar-init`.
- **Run a tri-agent roadmap evolution & brainstorm swarm:** Read `northstar-swarm`.
- **Steer priorities, promote ideas, or resolve tri-agent splits:** Read `northstar-steer`.
- **Event-driven GitHub Webhook Processor & Router:** Read `northstar-webhooks`.
- **Schedule recurring autonomous runs:** Read `northstar-automation`.

## MCP Tools & CLI Reference

All tools are available via the `northstar` MCP server or `node scripts/northstar.mts <cmd>`:

- `northstar_status` / `status` — Inspect repo, Wiki/Discussions readiness, discovered harnesses (`harness-discovery@1`), messaging transport (`agent-messaging@1`), invocation targets (`agent-invocation@0.1`), and current North Star scorecard.
- `northstar_init` / `init` — Bootstrap labels and canonical GitHub Wiki pages.
- `northstar_harvest` / `harvest` — Build the full Reality Dossier (Wiki + git commits + PRs + Releases + Issues/human pins + Milestones + Discussions + Projects v2).
- `northstar_validate` / `validate` — Verify schema, unique `rm-NNN` IDs, acyclic DAG, critical path, and `dlp-sanitizer@0.1` / built-in public secret/path hygiene.
- `northstar_render` / `render` — Deterministically render all wiki pages and Mermaid diagrams from a registry.
- `northstar_merge` — Merge tri-agent Round 1/Round 2 proposals & votes while honoring `human_pin: true`.
- `northstar_step_upsert` — Directly pin, add, or update a single roadmap step.
- `northstar_sync` / `sync` — Publish validated changes across GitHub Wiki, Labels, Milestones, Issues, Discussions, and Projects v2.
- `northstar_swarm_statement` / `swarm-statement` — Generate a customized Antigravity `/swarm` statement and per-agent Round 1/Round 2 prompts.
- `northstar_webhook_route` / `webhook-route` — Route incoming GitHub Webhooks through the EIP Content-Based Router (HMAC-SHA256, deduplication, anti-loop filter, multi-target dispatches).
