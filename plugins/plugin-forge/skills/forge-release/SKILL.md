---
name: forge-release
description: Bump a plugin and its companion Cloudflare website version in lockstep, run pre-release validation and audit checks, and ship updates to ryanhelms/marketplace and Cloudflare on push to main.
---

# Release and Deploy a Plugin (`forge-release`)

Use `forge_bump_version`, `forge_audit`, and `forge_deploy_plan` together for predictable, zero-drift releases.

## Workflow

1. Run `forge_audit(run_validate: true)` and `forge_sync_deps(dry_run: true)` to catch version drift, rulebook drift, outdated `@ryanhelms/*` packages, or strict validation failures before bumping.
2. Call `forge_bump_version` with `bump` (`patch`, `minor`, `major`, or `X.Y.Z`) and an optional `release_note`. This updates `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `package.json`, `site/package.json`, and `site/plugin.site.json` in lockstep.
3. Run tests (`npm test`, `npm --prefix site run build`, `node .rules/sync.mjs --check`).
4. Call `forge_deploy_plan` to confirm git branch, clean working tree, and required secrets. Commit with Conventional Commits and merge/push to `main` — CI automatically opens a vendor PR in `ryanhelms/marketplace` and deploys the version-tagged Cloudflare static site (`--tag v<version>-<short-sha>`).
