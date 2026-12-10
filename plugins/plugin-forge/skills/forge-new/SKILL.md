---
name: forge-new
description: Scaffold a new multi-harness marketplace plugin repository (Claude Code, Codex, Antigravity) with vendor.json, CI/release workflows, a versioned React+Vite Cloudflare static website on @ryanhelms/tokens and @ryanhelms/ui, and synced plugin-rulebook-hub rules.
---

# Create a New Marketplace Plugin (`forge-new`)

Use `forge_init_plugin` when creating a new plugin destined for `ryanhelms/marketplace`.

## Workflow

1. Confirm the lowercase kebab-case `name`, target directory (e.g. `~/GitHub/ryanhelms/<name>`), concise description, whether to include a companion Cloudflare static website (`with_site: true` by default), and optional `<name>.helms.ai` `custom_domain`.
2. Call `forge_init_plugin` — scaffolds:
   - `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `vendor.json`, `package.json`, `README.md`, `LICENSE`, starter skill & test.
   - `site/` React + Vite + TypeScript Cloudflare Workers Static Assets website using `@ryanhelms/tokens` and `@ryanhelms/ui`, resolving live plugin version automatically into the UI and `/version.json`.
   - `.rules/` preinstalled and subscribed to `ryanhelms/plugin-rulebook-hub` (`packs: ["plugin-full"]`) with embedded `.rules/sync.mjs`.
   - `.github/workflows/ci.yml`, `release.yml` (calls `ryanhelms/marketplace/.github/workflows/release-plugin.yml@main`), `sync-ryanhelms-deps.yml`, and `.github/dependabot.yml`.
3. Install website dependencies with `NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install`, run `forge_audit(run_validate: true)`, and guide the user on setting repository secrets (`APP_PRIVATE_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `PACKAGES_READ_TOKEN`).
