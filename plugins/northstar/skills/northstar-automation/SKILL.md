---
name: northstar-automation
description: Schedule recurring autonomous Northstar tri-agent roadmap runs via Antigravity Automations (/automation cron sidecars) or coordinate multi-repo portfolio roadmap aggregation across repositories sharing the standard /wiki/Trajectory contract.
---

# Recurring Autonomous Runs & Portfolio Mode (`northstar-automation`)

## 1. Scheduled Antigravity Automation (`/automation`)

To run the Northstar tri-agent roadmap swarm automatically on a recurring cadence (for example, every Monday morning or weekly after releases):

1. Follow the Antigravity `automation` skill to create a scheduled sidecar under `~/.gemini/config/sidecars/northstar-<repo-slug>/sidecar.json` with `"builtin": "schedule"`, `"restart_policy": "always"`, and a `CRON_TZ=<IANA-Zone>` schedule (e.g., `CRON_TZ=America/New_York 0 8 * * 1`).
2. Use a self-contained prompt that targets the repository path and invokes the `northstar-swarm` procedure in `full-auto` (or `wiki-auto`) mode:
   > `"Run the Northstar tri-agent roadmap swarm on <repo-path> using the northstar-swarm skill in full-auto hybrid mode. Harvest commits/PRs/issues/discussions since the last run, execute Round 1 independent analysis and Round 2 cross-critique across Claude, Codex, and Antigravity, validate the DAG and public hygiene, and sync updated Wiki diagrams, Issues, Discussions, and Projects v2."`
3. Scope `agent_permissions` tightly to verified binaries (`gh`, `git`, `claude`, `codex`, `node`) and the `northstar` MCP server tools (`mcp(northstar/northstar_harvest)`, `mcp(northstar/northstar_validate)`, `mcp(northstar/northstar_merge)`, `mcp(northstar/northstar_render)`, `mcp(northstar/northstar_sync)`, `mcp(northstar/northstar_swarm_statement)`), plus `workspace_uris` for the target repo.
4. Always run a one-time test pass and let the user enable the automation in the Antigravity Automations dashboard (`sidecar://dashboard`).

## 2. Multi-Repo Portfolio Aggregation

Because every Northstar repository stores its North Stars and steps at the exact same GitHub Wiki paths (`/wiki/Trajectory` and `/wiki/Roadmap-Registry`), you can run a cross-repo portfolio audit across multiple repositories:

1. Call `northstar_status` or `northstar_harvest` for each target repo (`repo: "owner/repo-a"`, `"owner/repo-b"`, ...).
2. Compare North Star health scorecards, shared blockers, and cross-repo synergies (`tags`, `depends_on`, `revisit_trigger`s).
3. Produce a portfolio executive digest highlighting where shipping in one repository unlocks `revisit_trigger`s in sibling repositories.
