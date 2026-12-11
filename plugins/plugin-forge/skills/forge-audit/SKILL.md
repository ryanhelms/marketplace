---
name: forge-audit
description: Audit a marketplace plugin repository for cross-harness manifest parity, vendor.json hygiene, rulebook projection drift, local deployment config validity, GitHub Actions & Dependabot secrets, @ryanhelms/* package access, and strict Claude Code validation.
---

# Audit a Plugin Repository (`forge-audit`)

Use `forge_audit`, `forge_validate_deploy`, and `forge_setup_github` before opening a PR or cutting a release.

## Checks Performed

- **Manifest parity:** Verifies `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `package.json`, `site/package.json`, and `site/plugin.site.json` share one SemVer version.
- **Local deployment configuration:** Validates `deploy.config.json` (`configured: true`, `vault`, zero templated placeholders), `wrangler.jsonc` (matching worker name & custom domain, zero hardcoded `account_id`), `plugin.site.json`, `.npmrc`, `.github/dependabot.yml`, root `.gitignore`, and self-contained local `.github/workflows/deploy-site.yml` + `sync-ryanhelms-deps.yml`.
- **GitHub secrets & package visibility (`check_secrets: true`):** Verifies Actions secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `PACKAGES_READ_TOKEN`, optional `APP_PRIVATE_KEY`), Dependabot secrets (`PACKAGES_READ_TOKEN`), and visibility of depended-upon `@ryanhelms/*` GitHub Packages.
- **Marketplace vendoring:** Confirms `vendor.json` includes `.claude-plugin` and excludes `bin/` and `site/`, and `README.md` documents `/plugin install <name> --marketplace ryanhelms/marketplace`.
- **Rulebook alignment:** Verifies `.rules/config.json` uses Rulebook v3 (`hubs[]`) subscribed to `plugin-site-rulebook-hub` (flagging legacy v1/v2 configs for `config migrate`) and runs `.rules/sync.mjs --check`.
- **Pre-commit docs-sync hook:** Verifies tracked `.githooks/pre-commit` (`site/scripts/check-docs-precommit.mjs`) is active (`npm --prefix site run hooks:install`) to catch code-to-docs drift, OKF errors, version mismatches, and rulebook drift before commit.
- **OKF 0.2 documentation & hygiene (`forge_check_docs`):** Validates canonical `docs/` (and any mounted OKF `knowledge/` bundles) with 0 conformance errors and rejects loose `<NAME>.md` documentation files outside `docs/` while exempting `README.md`, `CHANGELOG.md`, `AGENTS.md`, `CLAUDE.md`, `LICENSE`, and `vendor.json` runtime assets.
- **Strict plugin validation:** Stages `vendor.json` output and runs `claude plugin validate --strict` when `run_validate: true`.

If `needsConfiguration: true`, run `forge_configure_deploy` automatically; if GitHub secrets are missing, run `forge_setup_github` automatically from `ryanhelms/plugin-deploy-vault` before interrupting the user.
