# plugin-forge

End-to-end plugin development, self-contained Cloudflare website templating, OKF 0.2 documentation tooling, shared rulebook sync, and autonomous pre-deploy validation toolkit for **`ryanhelms/marketplace`** (Claude Code, OpenAI Codex, and Google Antigravity).

**Documentation:** [plugin-forge.helms.ai/docs](https://plugin-forge.helms.ai/docs) · [Knowledge Graph](https://plugin-forge.helms.ai/docs/graph) · [`/llms.txt`](https://plugin-forge.helms.ai/llms.txt)

## Install

### Claude Code

```bash
/plugin install plugin-forge --marketplace ryanhelms/marketplace
```

Or via the CLI:

```bash
claude plugin marketplace add ryanhelms/marketplace
claude plugin install plugin-forge@ryanhelms
```

### OpenAI Codex

```bash
codex plugin marketplace add https://github.com/ryanhelms/marketplace
```

Then enable `plugin-forge@ryanhelms` via `/plugins`.

### Google Antigravity

Copy `plugins/plugin-forge` from `ryanhelms/marketplace` into `~/.gemini/config/plugins/plugin-forge`. Native `.antigravity-plugin/plugin.json` and `mcp_config.json` are included.

## What it wraps into one workflow

1. **Multi-harness scaffolding (`forge_init_plugin`):** Generates Claude Code, Codex, and Antigravity manifests, `vendor.json`, canonical OKF 0.2 `docs/`, tracked `.githooks/pre-commit` docs-sync hook, CI, local `vendor.yml`, and self-contained local site workflows.
2. **Self-contained Cloudflare plugin websites (`forge_add_site`):** Stamps `site/` from the React + Vite + `@ryanhelms/tokens` + `@ryanhelms/ui` + `@ryanhelms/docs` template (`ryanhelms/plugin-site-template`), with all GitHub deployment workflows (`deploy-site.yml`, `sync-ryanhelms-deps.yml`), `deploy.config.json`, pre-commit scripts, and validation scripts living directly inside the repo.
3. **Canonical OKF 0.2 documentation & pre-commit parity (`forge_init_docs`, `forge_check_docs`):** Initializes canonical OKF 0.2 `docs/` bundles, mounts protected runtime plugin assets (`skills/`, `commands/`, `references/`, `knowledge/`) read-only, enforces loose-doc hygiene, and guards commits via `.githooks/pre-commit` (`site/scripts/check-docs-precommit.mjs`).
4. **Autonomous pre-first-deploy configuration (`forge_configure_deploy`):** Automatically converts every templated placeholder across `deploy.config.json`, `wrangler.jsonc`, `plugin.site.json`, `package.json`, `index.html`, and local `.github/workflows/*.yml` to exact repo-specific values before first deployment.
5. **Silent every-deploy validation & encrypted vault provisioning (`forge_validate_deploy`, `forge_setup_github`):** Validates cross-file config alignment, OKF 0.2 docs, zero placeholders, no hardcoded `account_id`, rulebook sync, GitHub Actions secrets, Dependabot secrets, and `@ryanhelms/*` package access before every deployment. Automatically provisions missing secrets from the private AES-256-GCM encrypted [`ryanhelms/plugin-deploy-vault`](https://github.com/ryanhelms/plugin-deploy-vault) (no local secret files required — survives local machine loss) and proceeds silently once green.
6. **Shared Rulebook v3 multi-hub & `@ryanhelms/*` package sync (`forge_sync_rules`, `forge_sync_deps`):** Subscribes `.rules/` (config v3 `hubs[]`) to [`ryanhelms/plugin-site-rulebook-hub`](https://github.com/ryanhelms/plugin-site-rulebook-hub), supports migrating legacy v1/v2 repos (`--migrate`), and tracks latest `@ryanhelms/tokens`, `@ryanhelms/ui`, `@ryanhelms/docs`, `@ryanhelms/okf`, and `@ryanhelms/mcp-kit` packages.
7. **Lockstep versioning & pre-release audit (`forge_bump_version`, `forge_audit`, `forge_deploy_plan`):** Keeps all plugin + site manifests version-aligned and runs staged `claude plugin validate --strict`.

## Skills

| Skill | Purpose |
| :--- | :--- |
| `forge-new` | Scaffold a new multi-harness plugin with self-contained Cloudflare site + synced rulebook hub |
| `forge-site` | Add, auto-configure, validate, or preview a self-contained React+Vite Cloudflare website |
| `forge-release` | Auto-configure/validate deploy config, bump versions in lockstep, and ship to marketplace + Cloudflare |
| `forge-rules` | Sync shared Rulebook v3 hubs (`plugin-site-rulebook-hub` + layered/inherited hubs), migrate legacy configs, and update `@ryanhelms/*` dependencies |
| `forge-audit` | Run full cross-harness, local deploy config, vendoring, and strict Claude validation checks |

## MCP Tools & CLI

Run via MCP (`plugin-forge` stdio server) or CLI (`node scripts/plugin-forge.mjs <cmd>`):

- `forge_init_plugin` / `init`
- `forge_add_site` / `add-site`
- `forge_configure_deploy` / `configure-deploy`
- `forge_validate_deploy` / `validate-deploy`
- `forge_setup_github` / `setup-github`
- `forge_bump_version` / `bump`
- `forge_audit` / `audit`
- `forge_sync_rules` / `sync-rules`
- `forge_sync_deps` / `sync-deps`
- `forge_init_docs` / `init-docs`
- `forge_check_docs` / `check-docs`
- `forge_deploy_plan` / `deploy-plan`

## Development

```bash
npm test
npm run validate
npm run check:rules
npm run validate:deploy
npm run hooks:install
NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install && npm run site:test
```
