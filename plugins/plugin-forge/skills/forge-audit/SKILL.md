---
name: forge-audit
description: Audit a marketplace plugin repository for cross-harness manifest parity, vendor.json hygiene, rulebook projection drift, @ryanhelms/tokens and @ryanhelms/ui website setup, wrangler.jsonc safety, and strict Claude Code validation.
---

# Audit a Plugin Repository (`forge-audit`)

Use `forge_audit` before opening a PR or cutting a release.

## Checks Performed

- **Manifest parity:** Verifies `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `package.json`, `site/package.json`, and `site/plugin.site.json` share one SemVer version.
- **Marketplace vendoring:** Confirms `vendor.json` includes `.claude-plugin` and excludes `bin/` and `site/`, and `README.md` documents `/plugin install <name> --marketplace ryanhelms/marketplace`.
- **Rulebook alignment:** Verifies `.rules/config.json` subscribes to `plugin-rulebook-hub` and runs `.rules/sync.mjs --check`.
- **Cloudflare website safety:** Verifies `site/.npmrc`, `@ryanhelms/tokens` + `@ryanhelms/ui` dependencies, `site/plugin.site.json`, `site/scripts/resolve-version.mjs`, and ensures `site/wrangler.jsonc` contains no hardcoded `account_id`.
- **CI & validation:** Checks workflow wiring (`release-plugin.yml` / `vendor.yml` / `deploy-site.yml` / `sync-ryanhelms-deps.yml`) and optionally executes `claude plugin validate --strict .`.
