---
name: northstar-init
description: Initialize Northstar on any GitHub repository with zero-click day-0 canonical branch storage (refs/heads/northstar-roadmap), standardized GitHub labels, optional REST Wiki enablement, browser-assisted first-page creation, and automatic GitHub Wiki reconciliation.
---

# Bootstrap a Repository for Northstar (`northstar-init`)

Use this procedure to onboard any repository into Northstar with **zero-click day-0 automation** and automatic GitHub Wiki projection.

## Steps

1. **Inspect Readiness:** Call `northstar_status` (or `node scripts/northstar.mts status`) in the repository workspace. Verify:
   - `gh` is authenticated and resolves `owner/name` with an existing default branch.
   - `storage.wikiState` (`ready`, `uninitialized`, `disabled`, or `error`) and `hasDiscussionsEnabled`.
   - Discovered harnesses, `agent-messaging@1` transport, and `agent-invocation@0.1` availability via Harness SPI (with CLI fallback).
2. **Gather Initial Trajectory (if none exists on `northstar-roadmap` or legacy Wiki):**
   - Read `README.md`, `AGENTS.md`, and `docs/` to propose a sharp **Ultimate Vision**, 2–4 observable **North Star Objectives** (`NS-1..NS-N`), and explicit **Non-Goals**.
   - Confirm or accept user-supplied North Stars before seeding `Trajectory.md`.
3. **Run `northstar_init` (Zero-Click Day-0 Bootstrap):**
   - Creates the canonical orphan branch `refs/heads/northstar-roadmap` carrying `.northstar/store.json` + all 6 canonical pages (`_Sidebar.md`, `Trajectory.md`, `Roadmap.md`, `Roadmap-Registry.md`, `Roadmap-Ideas.md`, `Roadmap-Log.md`) via zero-working-tree Git plumbing — leaving `main` completely untouched and OKF 0.2 clean.
   - If a readable legacy Northstar Wiki already exists, imports its valid `Trajectory.md` and `Roadmap-Registry.md` byte-for-byte on first adoption.
   - Pass `enable_wiki: true` (CLI `--enable-wiki`) if `hasWikiEnabled` is `false` and the token has repository admin rights.
   - Bootstraps all 15 standardized GitHub labels idempotently (`roadmap:step`, `origin:swarm`, `needs:human-decision`, `tier:*`, `horizon:*`, `status:blocked`, `status:parked`).
   - Automatically projects onto `/wiki/*` if the Wiki is already initialized.
4. **Automate First-Page Wiki Creation (when `storage.nextAction === "create-first-page"`):**
   - **Canonical storage is already live on `refs/heads/northstar-roadmap`** (all CLI, MCP, Issue links, and CI swarms work immediately on day 0).
   - **Interactive harness shortcut (Antigravity `browser` subagent / Chrome):** If the harness provides a browser tool and the user approves, open `https://github.com/<owner>/<repo>/wiki`, confirm the target repository, click **Create the first page**, and save a neutral `Home` page using the user's own signed-in browser session. **Never enter stored credentials and immediately stop/pause for the user on any login, 2FA, or CAPTCHA prompt.**
   - Immediately run `northstar_reconcile` (CLI `node scripts/northstar.mts reconcile`) to project all 6 canonical pages from `refs/heads/northstar-roadmap` into `/wiki/*` (preserving `Home.md` byte-for-byte and embedding the `Northstar-Source` trailer).
   - **No browser tool / CLI only:** Print `gh browse --wiki --repo <owner>/<repo>` (or pass `--open-wiki` on `init`) and explain that once `Home` is saved, either `northstar reconcile` or the `gollum` webhook reconciles `/wiki/*` automatically.
5. **Optional Surfaces & Branch Protection Check:**
   - Recommend adding a lightweight GitHub ruleset on `northstar-roadmap` blocking deletion and force-pushes (without requiring pull requests).
   - If GitHub Discussions are not yet enabled, inform the user they can toggle **Settings → General → Features → Discussions** (Northstar auto-detects Discussions for `moonshot`/`maybe-later` brainstorms and tri-agent debates).
   - If the user has a GitHub Projects v2 Roadmap board, note its project number to pass as `project_number` during `northstar_sync`.
