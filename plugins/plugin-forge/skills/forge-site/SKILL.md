---
name: forge-site
description: Add, customize, preview, or configure a versioned React+Vite Cloudflare Workers Static Assets website (site/) built on @ryanhelms/tokens and @ryanhelms/ui for a marketplace plugin repository.
---

# Manage a Plugin Cloudflare Website (`forge-site`)

Use `forge_add_site` to attach a versioned React + Vite static website (`site/`) to any existing plugin repository.

## Workflow

1. Call `forge_add_site` with `repo_dir` and optional `custom_domain` (e.g. `<plugin>.helms.ai`). It reads `.claude-plugin/plugin.json`, discovers skills/commands/MCP servers automatically, populates `site/plugin.site.json`, writes `site/wrangler.jsonc` (without hardcoding `account_id`), wires `.github/workflows/release.yml` + `sync-ryanhelms-deps.yml`, and subscribes `.rules/` to `ryanhelms/plugin-rulebook-hub`.
2. Edit `site/plugin.site.json` to refine headline, capabilities, quickstart commands, and release notes. Keep all styling on `@ryanhelms/tokens` and `@ryanhelms/ui` components.
3. Verify locally:
   - `NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install`
   - `npm --prefix site run typecheck && npm --prefix site test && npm --prefix site run build`
   - Confirm `site/dist/version.json` matches `.claude-plugin/plugin.json`'s `version`.
4. Ensure `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and (if needed) `PACKAGES_READ_TOKEN` are configured in GitHub repository secrets so pushing to `main` deploys automatically.
