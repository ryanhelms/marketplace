---
name: forge-release
description: Autonomously configure local deployment settings, provision missing secrets from ryanhelms/plugin-deploy-vault, validate silently on every deploy, bump plugin and website versions in lockstep, run strict validation, and ship to ryanhelms/marketplace and Cloudflare on push to main.
---

# Release and Deploy a Plugin (`forge-release`)

Use `forge_validate_deploy`, `forge_configure_deploy`, `forge_setup_github`, `forge_bump_version`, `forge_audit`, and `forge_deploy_plan` for hands-off, repeatable deployments.

## Autonomous Pre-Deploy Gate (Do Not Prompt Unless Broken)

1. **Validate local deployment config + GitHub secrets + package access:** Call `forge_validate_deploy(check_secrets: true)`.
   - If `needsConfiguration: true` (first deployment or templated placeholders remain), **automatically call `forge_configure_deploy`** to update `deploy.config.json`, `wrangler.jsonc`, `plugin.site.json`, `package.json`, `index.html`, `.github/dependabot.yml`, and local `.github/workflows/*.yml` to the exact repo-specific values, then re-run `forge_validate_deploy(check_secrets: true)`.
   - If `missingActionsSecrets` or `missingDependabotSecrets` is non-empty (e.g. `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, or `PACKAGES_READ_TOKEN`), **automatically call `forge_setup_github`** to provision them from the encrypted `ryanhelms/plugin-deploy-vault` and re-validate.
   - If `ok: true` (`needsUserAction: false`), **proceed silently without asking the user to re-verify deployment settings**.
   - Only stop and report exact errors + fix steps to the user if validation or vault provisioning still fails (for example, `ryanhelms/plugin-deploy-vault` has not been initialized yet, or there is a drifted config/rulebook conflict).
2. **Audit, OKF docs & dependency check:** Run `forge_audit(run_validate: true)`, `forge_check_docs`, and `forge_sync_deps(dry_run: true)`.
3. **Lockstep version bump:** Call `forge_bump_version` with `bump` (`patch`, `minor`, `major`, or `X.Y.Z`) and an optional `release_note` to update all plugin and site manifests together.
4. **Build & verify:** Run `npm test`, `node .rules/sync.mjs --check`, `npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run check:rules && npm --prefix site run validate:deploy && npm --prefix site run build`, and re-run `forge_validate_deploy(check_secrets: true)`.
5. **Ship:** Commit using Conventional Commits through the active `.githooks/pre-commit` hook (never bypass with `--no-verify`; update affected `docs/` and `docs/log.md` in the same commit) and merge/push to `main`. The repo's local `.github/workflows/deploy-site.yml` validates config, verifies Cloudflare secrets, and deploys version-tagged static assets (`--tag v<version>-<short-sha>`), while `.github/workflows/vendor.yml` opens the versioned PR in `ryanhelms/marketplace`.
