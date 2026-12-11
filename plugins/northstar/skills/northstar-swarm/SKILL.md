---
name: northstar-swarm
description: Run the 4-round tri-agent (Antigravity + Claude Code + Codex) continuously evolving roadmap and brainstorming swarm against a repository's Trajectory, codebase reality, and GitHub surfaces in full-auto hybrid mode.
---

# Tri-Agent Continuously Evolving Roadmap Swarm (`northstar-swarm`)

Orchestrate **Antigravity (Gemini)**, **Claude (Claude Code)**, and **Codex** to audit shipped work, validate dependencies, brainstorm high-leverage possibilities, debate disagreements, and publish an updated visual Roadmap across GitHub Wiki, Issues, Discussions, Milestones, and Projects v2.

## Default Configuration

- **`AUTONOMY_MODE`**: `full-auto` (pushes `.wiki.git`, ensures standard labels, syncs Milestones, idempotent Issues for `north-star`/`critical`/`very-important`, posts `moonshot`/`maybe-later`/debate Discussions, and syncs Projects v2 when configured). Override with `wiki-auto` or `review` when requested.
- **`PEER_MODE`**: `hybrid` — automatically prefers live Claude Code / Codex sessions connected on `agent-bus` (strictly transport-only room messages) and seamlessly falls back to verified headless read-only CLI sessions (`claude -p --session-id` / `--resume` and `codex exec -s read-only` / `resume --last`) so Round 2 cross-critique preserves session context.

## 4-Round Execution Protocol

### Round 0 — Recon & Two-Way Reconciliation (`recon` worker)
1. Call `northstar_harvest` to collect:
   - `Trajectory.md` (human-owned North Stars, Non-Goals, Triggers) and `Roadmap-Registry.md`.
   - `git log` commits since `last_analyzed_sha`, merged/open PRs, and Releases.
   - GitHub Issues & Discussions with automatic two-way human-pin reconciliation (`tier:*` / `horizon:*` / `status:*` label edits and `🚀`/`👎` Discussion reactions become `human_pin: true`).
   - Milestones and GitHub Projects v2 list.
2. If `PEER_MODE != cli-only` and `agent-bus` MCP tools are available, check `identity_list` for active Claude Code and Codex peers in this repository.

### Round 1 — Independent Parallel Generation (Zero Groupthink)
Call `northstar_swarm_statement` to generate the tailored Round 1 prompts, then run all three perspectives in parallel with the identical Reality Dossier:

1. **Claude (`claude-strategist`) — Trajectory Architect & Product Visionary:**
   - Live `agent-bus` peer OR headless read-only CLI:
     ```bash
     claude -p --session-id "$SESSION_UUID" \
       --allowedTools "Read,Grep,Glob,Bash(git log *),Bash(git status *)" \
       --output-format json "$CLAUDE_R1_PROMPT"
     ```
   - Focus: North Star progress, emergent capabilities unlocked by recent PRs, `revisit_trigger` checks on `maybe-later` / `moonshot` steps, and Trajectory Drift detection.
2. **Codex (`codex-auditor`) — Engineering Reality & Dependency Critic:**
   - Live `agent-bus` peer OR headless read-only CLI (`--ignore-user-config` prevents user hooks from stalling unattended swarms):
     ```bash
     codex exec --ignore-user-config -s read-only -c model_reasoning_effort='"medium"' -o /tmp/northstar-codex-r1.md "$CODEX_R1_PROMPT"
     ```
   - Focus: Verify `exit_criteria` in actual code/commits before marking any step `shipped`, uncover hidden prerequisites, pressure-test effort/risk estimates, and reject Non-Goal violations.
3. **Antigravity (`antigravity-explorer`) — Possibilities & Ecosystem Explorer:**
   - Focus: Divergent `moonshot` and `maybe-later` bets (each with an explicit `revisit_trigger`), synergy links across steps, GitHub/ecosystem opportunities, and 1–2 respectful "Challenge the Trajectory" questions.

### Round 2 — Adversarial Cross-Critique Debate
Share a compact digest of Round 1 outputs across all three agents by resuming the exact same sessions (or continuing in the `agent-bus` room):
- Claude: `claude -p --resume "$SESSION_UUID" --allowedTools "Read,Grep,Glob" --output-format json "$ROUND2_PROMPT"`
- Codex: `codex exec resume --ignore-user-config -c model_reasoning_effort='"low"' <SESSION_ID> -o /tmp/northstar-codex-r2.md "$ROUND2_PROMPT"`
- Antigravity: reviews Claude + Codex proposals and maps synergies.

Each agent votes `ENDORSE | REFINE | DEFER_MAYBE_LATER | REJECT_NON_GOAL | ESCALATE_TO_HUMAN` with concise reasoning and dependency fixes. Never flatten genuine 2-vs-1 disagreements — mark them `split-needs-human`.

### Round 3 — Deterministic Merge, Validation & Rendering
1. Call `northstar_merge` to merge accepted proposals and consensus verdicts into `Roadmap-Registry.md` while preserving every `human_pin: true` field.
2. Call `northstar_validate` to assert zero schema errors, zero dependency cycles, and zero secret/personal-path leaks.
3. Call `northstar_render` to inspect generated Mermaid DAGs, Quadrant Matrix, North Star Scorecard, and `Roadmap-Ideas.md`.

### Round 4 — Safe Multi-Surface GitHub Sync
1. Call `northstar_sync` (`autonomy_mode: "full-auto"` by default, passing `delta`, `drift_notes`, `trajectory_proposals`, `questions`, `project_number`, and `transport`).
2. Confirm all newly created Issue and Discussion numbers were back-linked into `Roadmap-Registry.md` and `Roadmap.md` (clickable DAG nodes!).
3. Report a crisp executive briefing to the user: Wiki URLs, newly verified shipped items, newly created/updated Issues & Discussions, resurfaced `maybe-later` triggers, and any `split-needs-human` decisions.
