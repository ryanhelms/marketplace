---
name: forge-site
description: Add, auto-configure, provision encrypted vault secrets for, validate, or preview a self-contained, versioned React+Vite Cloudflare Workers Static Assets website (site/ or standalone) built on @ryanhelms/tokens and @ryanhelms/ui.
---

# Manage a Plugin Cloudflare Website (`forge-site`)

Use `forge_add_site`, `forge_configure_deploy`, `forge_setup_github`, and `forge_validate_deploy` to attach and maintain a self-contained Cloudflare static website.

## Autonomous Setup, Secret Provisioning & Validation Contract

1. **Adding a site (`forge_add_site`):** Stamps the self-contained React + Vite template into `site/`, auto-populates `site/plugin.site.json` from `.claude-plugin/plugin.json` and discovered skills/commands/MCP servers, wires root `.gitignore` and `package.json` scripts (`setup:github`, `validate:deploy`, `site:test`), writes local self-contained `.github/workflows/deploy-site.yml`, `sync-ryanhelms-deps.yml`, and `.github/dependabot.yml`, subscribes `.rules/` to `ryanhelms/plugin-rulebook-hub`, and runs `forge_configure_deploy` automatically so no templated values remain.
2. **Updating templated values automatically before first deploy:** Whenever entering a repository cloned from `ryanhelms/plugin-site-template` (or where `forge_validate_deploy` reports `needsConfiguration: true`), call `forge_configure_deploy` immediately to replace every templated placeholder across `deploy.config.json`, `wrangler.jsonc`, `plugin.site.json`, `package.json`, `index.html`, `.github/dependabot.yml`, and local `.github/workflows/*.yml` with repo-specific values.
3. **Provisioning & validating GitHub Actions/Dependabot secrets silently:** Call `forge_validate_deploy(check_secrets: true)`.
   - If `missingActionsSecrets` or `missingDependabotSecrets` is non-empty, call `forge_setup_github` automatically to provision missing secrets from the private AES-256-GCM encrypted `ryanhelms/plugin-deploy-vault` (dispatches `provision-repo.yml` with zero local keys needed, or decrypts in memory when `FORGE_VAULT_KEY` is set) and re-validate.
   - When `ok: true` (`needsUserAction: false`), proceed without interrupting the user. Only pause and notify the user if `ryanhelms/plugin-deploy-vault` is uninitialized or a config/secret error cannot be auto-resolved.
4. Verify locally before pushing:
   - `NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install`
   - `npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run build`
   - Confirm `site/dist/version.json` matches `.claude-plugin/plugin.json`'s `version`.
