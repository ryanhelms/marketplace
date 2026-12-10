---
name: forge-new
description: Scaffold a new multi-harness marketplace plugin repository (Claude Code, Codex, Antigravity) with self-contained local GitHub deploy workflows, a versioned React+Vite Cloudflare static website on @ryanhelms/tokens and @ryanhelms/ui, repo-specific deploy.config.json, and synced plugin-rulebook-hub rules.
---

# Create a New Marketplace Plugin (`forge-new`)

Use `forge_init_plugin` when creating a new plugin destined for `ryanhelms/marketplace`.

## Autonomous Configuration Contract

1. Confirm only the essentials not already provided: lowercase kebab-case `name`, target directory (e.g. `~/GitHub/ryanhelms/<name>`), concise description, and optional `<name>.helms.ai` `custom_domain`.
2. Call `forge_init_plugin` — automatically scaffolds AND configures all repo-specific deployment files with zero remaining placeholders:
   - `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `vendor.json`, `package.json`, `README.md`, `LICENSE`, starter skill & test.
   - `site/` React + Vite + TypeScript Cloudflare Workers Static Assets website using `@ryanhelms/tokens` and `@ryanhelms/ui`, with `site/deploy.config.json`, `site/wrangler.jsonc`, `site/plugin.site.json`, and local `site/scripts/{configure-deploy,validate-deploy-config,resolve-version,sync-ryanhelms-deps}.mjs`.
   - Self-contained local `.github/workflows/deploy-site.yml`, `sync-ryanhelms-deps.yml`, `ci.yml`, `vendor.yml`, and `.github/dependabot.yml`.
   - `.rules/` preinstalled and subscribed to `ryanhelms/plugin-rulebook-hub` (`packs: ["plugin-full"]`) with embedded `.rules/sync.mjs`.
3. Immediately run `forge_validate_deploy` and `forge_audit(run_validate: true)`. If `needsConfiguration` is ever `true`, automatically invoke `forge_configure_deploy` before finishing — never leave templated placeholders behind.
4. Only ask the user for action if something is missing or out of place (such as setting `APP_PRIVATE_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, or `PACKAGES_READ_TOKEN` on the new GitHub repository).
