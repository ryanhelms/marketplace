---
name: northstar-steer
description: Steer a Northstar roadmap without editing YAML manually — pin step tiers/horizons, promote maybe-later or moonshot ideas, resolve tri-agent split-needs-human debates, update Trajectory.md, or verify shipped exit criteria.
---

# Human Steering & Roadmap Triage (`northstar-steer`)

Use this skill when the user wants to reprioritize steps, promote brainstorms, resolve tri-agent splits, or refine a repository's Trajectory.

## Zero-Friction Steering Channels

All four steering paths stay synchronized via `Roadmap-Registry.md`:

1. **Direct Chat Steering (`northstar_step_upsert`):**
   - Immediately add or update a step's `tier` (`north-star`, `critical`, `very-important`, `nice-to-have`, `maybe-later`, `moonshot`), `horizon` (`now`, `next`, `later`, `someday`), `status`, `depends_on`, or `revisit_trigger`.
   - Sets `human_pin: true` automatically so future autonomous swarms honor the decision.
   - Pass `sync: true` to push updated Wiki diagrams and GitHub Issues/Labels immediately.
2. **GitHub Issue Labels (Asynchronous Steering):**
   - Editing `tier:*`, `horizon:*`, `status:blocked`, or `status:parked` on any linked roadmap Issue is automatically detected during `northstar_harvest` and recorded as `human_pin: true`.
3. **GitHub Discussion Reactions (Brainstorm Triage):**
   - `🚀` on a Northstar Discussion promotes the `maybe-later` / `moonshot` idea to `very-important` (`proposed`) with `human_pin: true`.
   - `👎` parks the idea so swarms will not re-suggest it.
4. **Editing `/wiki/Trajectory`:**
   - The human can directly edit `Trajectory.md` on GitHub Wiki (or explicitly ask the agent to update it) to add/retire North Stars (`NS-*`), tighten Non-Goals, or adjust brainstorming appetite (`conservative` | `balanced` | `ambitious`).

## Resolving Tri-Agent Debates (`split-needs-human`)

When `northstar_harvest` or `northstar_validate` lists steps in `analysis.splits`:
1. Present Claude's, Codex's, and Antigravity's positions concisely side by side.
2. Ask the user for their call (Promote / Refine / Defer to `maybe-later` with trigger / Reject as Non-Goal).
3. Record the decision via `northstar_step_upsert(human_pin: true, sync: true)` and close or summarize any linked `needs:human-decision` Discussion/Issue.
