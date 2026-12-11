---
name: forge-site
description: Add, auto-configure, provision encrypted vault secrets for, validate, or preview a self-contained, versioned React+Vite Cloudflare Workers Static Assets website (site/ or standalone) built on @ryanhelms/tokens and @ryanhelms/ui.
---

# Manage a Plugin Cloudflare Website (`forge-site`)

Use `forge_add_site`, `forge_configure_deploy`, `forge_setup_github`, and `forge_validate_deploy` to attach and maintain a self-contained Cloudflare static website.

## Autonomous Setup, Secret Provisioning & Validation Contract

1. **Adding a site (`forge_add_site`):** Stamps the self-contained React + Vite template (`@ryanhelms/ui` `PluginSiteTemplate` + `@ryanhelms/docs` OKF 0.2 Knowledge Browser) into `site/`, installs tracked `.githooks/pre-commit` at the repo root (and activates `core.hooksPath` if inside Git), initializes canonical OKF 0.2 `docs/` if absent (`forge_init_docs`), auto-detects read-only mounts for `knowledge/`, `references/`, `skills/`, and `commands/` without moving any plugin files, auto-populates `site/plugin.site.json`, wires root `.gitignore` and `package.json` scripts, writes local `.github/workflows/deploy-site.yml`, `sync-ryanhelms-deps.yml`, and `.github/dependabot.yml`, subscribes `.rules/` to `ryanhelms/plugin-site-rulebook-hub`, and runs `forge_configure_deploy` automatically.
2. **Updating templated values automatically before first deploy:** Whenever entering a repository cloned from `ryanhelms/plugin-site-template` (or where `forge_validate_deploy` reports `needsConfiguration: true`), call `forge_configure_deploy` immediately to replace every templated placeholder across `deploy.config.json`, `wrangler.jsonc`, `plugin.site.json`, `package.json`, `index.html`, `.github/dependabot.yml`, and local `.github/workflows/*.yml` with repo-specific values.
3. **Provisioning & validating GitHub Actions/Dependabot secrets silently:** Call `forge_validate_deploy(check_secrets: true)`.
   - If `missingActionsSecrets` or `missingDependabotSecrets` is non-empty, call `forge_setup_github` automatically to provision missing secrets from the private AES-256-GCM encrypted `ryanhelms/plugin-deploy-vault` (dispatches `provision-repo.yml` with zero local keys needed, or decrypts in memory when `FORGE_VAULT_KEY` is set) and re-validate.
   - When `ok: true` (`needsUserAction: false`), proceed without interrupting the user. Only pause and notify the user if `ryanhelms/plugin-deploy-vault` is uninitialized or a config/secret error cannot be auto-resolved.
4. Verify locally before pushing:
   - `NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install`
   - `npm --prefix site run hooks:install`
   - `npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run check:rules && npm --prefix site run validate:deploy && npm --prefix site run build`
   - Confirm `site/dist/version.json` matches `.claude-plugin/plugin.json`'s `version`.
