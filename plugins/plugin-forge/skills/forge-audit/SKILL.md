---
name: forge-audit
description: Audit a marketplace plugin repository for cross-harness manifest parity, vendor.json hygiene, rulebook projection drift, local deployment config validity, @ryanhelms/tokens and @ryanhelms/ui website setup, and strict Claude Code validation.
---

# Audit a Plugin Repository (`forge-audit`)

Use `forge_audit` and `forge_validate_deploy` before opening a PR or cutting a release.

## Checks Performed

- **Manifest parity:** Verifies `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `package.json`, `site/package.json`, and `site/plugin.site.json` share one SemVer version.
- **Local deployment configuration:** Validates `deploy.config.json` (`configured: true`, zero templated placeholders), `wrangler.jsonc` (matching worker name & custom domain, zero hardcoded `account_id`), `plugin.site.json`, `.npmrc`, and self-contained local `.github/workflows/deploy-site.yml` + `sync-ryanhelms-deps.yml`.
- **Marketplace vendoring:** Confirms `vendor.json` includes `.claude-plugin` and excludes `bin/` and `site/`, and `README.md` documents `/plugin install <name> --marketplace ryanhelms/marketplace`.
- **Rulebook alignment:** Verifies `.rules/config.json` subscribes to `plugin-rulebook-hub` and runs `.rules/sync.mjs --check`.
- **Strict plugin validation:** Stages `vendor.json` output and runs `claude plugin validate --strict` when `run_validate: true`.

If `needsConfiguration: true`, run `forge_configure_deploy` automatically and re-audit before interrupting the user.
