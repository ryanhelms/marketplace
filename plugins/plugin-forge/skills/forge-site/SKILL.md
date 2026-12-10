---
name: forge-site
description: Add, auto-configure, validate, or preview a self-contained, versioned React+Vite Cloudflare Workers Static Assets website (site/ or standalone) built on @ryanhelms/tokens and @ryanhelms/ui.
---

# Manage a Plugin Cloudflare Website (`forge-site`)

Use `forge_add_site`, `forge_configure_deploy`, and `forge_validate_deploy` to attach and maintain a self-contained Cloudflare static website.

## Autonomous Setup & Validation Contract

1. **Adding a site (`forge_add_site`):** Stamps the self-contained React + Vite template into `site/`, auto-populates `site/plugin.site.json` from `.claude-plugin/plugin.json` and discovered skills/commands/MCP servers, writes local self-contained `.github/workflows/deploy-site.yml` and `.github/workflows/sync-ryanhelms-deps.yml`, subscribes `.rules/` to `ryanhelms/plugin-rulebook-hub`, and runs `forge_configure_deploy` automatically so no templated values remain.
2. **Updating templated values automatically before first deploy:** Whenever entering a repository cloned from `ryanhelms/plugin-site-template` (or where `forge_validate_deploy` reports `needsConfiguration: true`), call `forge_configure_deploy` immediately to replace every templated placeholder across `deploy.config.json`, `wrangler.jsonc`, `plugin.site.json`, `package.json`, `index.html`, and local `.github/workflows/*.yml` with repo-specific values.
3. **Validating silently on every subsequent run:** Call `forge_validate_deploy(check_secrets: true)`. When `ok: true` (`needsUserAction: false`), proceed without interrupting the user. Only pause and notify the user if a config mismatch, placeholder, rulebook drift, hardcoded `account_id`, or missing GitHub secret is found.
4. Verify locally before pushing:
   - `NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install`
   - `npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run build`
   - Confirm `site/dist/version.json` matches `.claude-plugin/plugin.json`'s `version`.
