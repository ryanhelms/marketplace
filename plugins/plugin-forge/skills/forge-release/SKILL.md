---
name: forge-release
description: Autonomously configure or validate local deployment settings, bump plugin and website versions in lockstep, run strict validation, and ship to ryanhelms/marketplace and Cloudflare on push to main.
---

# Release and Deploy a Plugin (`forge-release`)

Use `forge_validate_deploy`, `forge_configure_deploy`, `forge_bump_version`, `forge_audit`, and `forge_deploy_plan` for hands-off, repeatable deployments.

## Autonomous Pre-Deploy Gate (Do Not Prompt Unless Broken)

1. **First check local deployment config:** Call `forge_validate_deploy(check_secrets: true)`.
   - If `needsConfiguration: true` (first deployment or templated placeholders remain), **automatically call `forge_configure_deploy`** to update `deploy.config.json`, `wrangler.jsonc`, `plugin.site.json`, `package.json`, `index.html`, and local `.github/workflows/*.yml` to the exact repo-specific values, then re-run `forge_validate_deploy(check_secrets: true)`.
   - If `ok: true` (`needsUserAction: false`), **proceed silently without asking the user to re-verify deployment settings**.
   - If `ok: false` (e.g., drifted `wrangler.jsonc`, mismatched domain/worker name, out-of-sync rulebook, or missing `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`), stop and report the exact errors and fix steps to the user.
2. **Audit & dependency check:** Run `forge_audit(run_validate: true)` and `forge_sync_deps(dry_run: true)`.
3. **Lockstep version bump:** Call `forge_bump_version` with `bump` (`patch`, `minor`, `major`, or `X.Y.Z`) and an optional `release_note` to update all plugin and site manifests together.
4. **Build & verify:** Run `npm test`, `node .rules/sync.mjs --check`, `npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run build`, and re-run `forge_validate_deploy`.
5. **Ship:** Commit using Conventional Commits and merge/push to `main`. The repo's local `.github/workflows/deploy-site.yml` validates config and deploys version-tagged Cloudflare static assets (`--tag v<version>-<short-sha>`), while `.github/workflows/vendor.yml` opens the versioned PR in `ryanhelms/marketplace`.
