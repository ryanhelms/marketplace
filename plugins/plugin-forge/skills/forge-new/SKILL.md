---
name: forge-new
description: Scaffold a new multi-harness marketplace plugin repository (Claude Code, Codex, Antigravity) with self-contained local GitHub deploy workflows, tracked .githooks/pre-commit docs-sync hook, a versioned React+Vite Cloudflare static website on @ryanhelms/tokens, @ryanhelms/ui, and @ryanhelms/docs, repo-specific deploy.config.json, encrypted plugin-deploy-vault secret provisioning, and synced plugin-site-rulebook-hub rules.
---

# Create a New Marketplace Plugin (`forge-new`)

Use `forge_init_plugin` when creating a new plugin destined for `ryanhelms/marketplace`.

## Autonomous Configuration & Secret Provisioning Contract

1. Confirm only the essentials not already provided: lowercase kebab-case `name`, target directory (e.g. `~/GitHub/ryanhelms/<name>`), concise description, and optional `<name>.helms.ai` `custom_domain`.
2. Call `forge_init_plugin` — automatically scaffolds AND configures all repo-specific deployment files with zero remaining placeholders:
   - `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `vendor.json`, `package.json`, `README.md`, `LICENSE`, starter skill & test.
   - `docs/` canonical OKF 0.2 documentation bundle (`index.md`, `log.md`, `getting-started/`), with protected plugin runtime assets (`skills/`, `commands/`, `references/`, `knowledge/`) mounted read-only via `site/deploy.config.json` `docs.mounts`.
   - `site/` React + Vite + TypeScript Cloudflare Workers Static Assets website using `@ryanhelms/tokens`, `@ryanhelms/ui` (`PluginSiteTemplate`), and `@ryanhelms/docs` (`/docs`, `/docs/graph`, `⌘K` BM25 search, `/llms.txt`), with `site/deploy.config.json`, `site/wrangler.jsonc`, `site/plugin.site.json`, and local `site/scripts/{check-rules,check-docs-precommit,install-hooks,configure-deploy,validate-deploy-config,setup-github-deploy,vault-crypto,resolve-version,sync-ryanhelms-deps}.mjs`.
   - Tracked `.githooks/pre-commit` hook enforcing staged code-to-docs parity, OKF 0.2 hygiene, version parity, and rulebook projection freshness (activated via `npm run hooks:install`).
   - Self-contained local `.github/workflows/deploy-site.yml`, `sync-ryanhelms-deps.yml`, `ci.yml`, `vendor.yml`, and `.github/dependabot.yml`.
   - `.rules/` preinstalled and subscribed to `ryanhelms/plugin-site-rulebook-hub` (`packs: ["plugin-full"]`) with embedded `.rules/sync.mjs`.
3. Immediately run `forge_validate_deploy` and `forge_audit(run_validate: true)`. If `needsConfiguration` is ever `true`, automatically invoke `forge_configure_deploy` before finishing — never leave templated placeholders behind.
4. Once the GitHub repository remote exists, run `forge_validate_deploy(check_secrets: true)`. If any GitHub Actions secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `PACKAGES_READ_TOKEN`), Dependabot secrets (`PACKAGES_READ_TOKEN`), or `APP_PRIVATE_KEY` are missing, automatically invoke `forge_setup_github` to provision them from the private encrypted `ryanhelms/plugin-deploy-vault` — only interrupt the user if the vault itself is not yet initialized or provisioning fails.
