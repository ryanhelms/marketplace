---
name: northstar-init
description: Initialize Northstar on any GitHub repository by bootstrapping standardized GitHub labels, creating the canonical /wiki/Trajectory, /wiki/Roadmap, /wiki/Roadmap-Registry, /wiki/Roadmap-Ideas, /wiki/Roadmap-Log, and _Sidebar.md pages, and checking Discussions and Projects v2 readiness.
---

# Bootstrap a Repository for Northstar (`northstar-init`)

Use this procedure to onboard any repository into the universal Northstar Wiki + GitHub tracking standard.

## Steps

1. **Inspect Readiness:** Call `northstar_status` (or `node scripts/northstar.mts status`) in the repository workspace. Verify:
   - `gh` is authenticated and resolves `owner/name`.
   - `hasWikiEnabled` and `hasDiscussionsEnabled` flags on the repo.
   - `claude`, `codex`, and optional `agent-bus` CLI availability.
2. **Gather Initial Trajectory (if `Trajectory.md` does not exist):**
   - Read `README.md`, `AGENTS.md`, and `docs/` to propose a sharp **Ultimate Vision**, 2–4 observable **North Star Objectives** (`NS-1..NS-N`), and explicit **Non-Goals**.
   - Confirm or accept user-supplied North Stars before seeding `Trajectory.md`.
3. **Run `northstar_init`:**
   - Creates all 15 standardized GitHub labels idempotently (`roadmap:step`, `origin:swarm`, `needs:human-decision`, `tier:*`, `horizon:*`, `status:blocked`, `status:parked`).
   - Clones `<repo>.wiki.git`, writes `_Sidebar.md` (preserving existing custom sidebar entries outside `<!-- northstar:begin -->`), `Trajectory.md` (never overwriting an existing one), `Roadmap-Registry.md`, `Roadmap.md`, `Roadmap-Ideas.md`, and `Roadmap-Log.md`, scans for secret/path leaks, commits, and pushes.
4. **Uninitialized Wiki Edge Case:**
   - GitHub prevents cloning `<repo>.wiki.git` until a repository's Wiki has at least one page created via the GitHub Web UI.
   - If `northstar_init` returns `wikiInitialized: false`, it stages all ready-to-push wiki files into a local staging directory and returns the exact URL (`https://github.com/<owner>/<repo>/wiki`) to click **"Create the first page"** once, after which re-running `northstar_init` pushes cleanly.
5. **Optional Surfaces Check:**
   - If GitHub Discussions are not yet enabled, inform the user they can toggle **Settings → General → Features → Discussions** (Northstar will automatically detect and start using Discussions for `moonshot`/`maybe-later` brainstorms and tri-agent debates).
   - If the user has a GitHub Projects v2 Roadmap board, note its project number to pass as `project_number` during `northstar_sync` or in the `/swarm` statement.
