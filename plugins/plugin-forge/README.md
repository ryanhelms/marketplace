# plugin-forge

End-to-end plugin development, website templating, shared rulebook sync, and deployment toolkit for **`ryanhelms/marketplace`** (Claude Code, OpenAI Codex, and Google Antigravity).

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

1. **Multi-harness scaffolding (`forge_init_plugin`):** Generates Claude Code, Codex, and Antigravity manifests, `vendor.json`, CI, and unified `release-plugin.yml` workflows.
2. **Versioned Cloudflare plugin websites (`forge_add_site`):** Stamps `site/` from the React + Vite + `@ryanhelms/tokens` + `@ryanhelms/ui` template (`ryanhelms/plugin-site-template`), auto-populating `site/plugin.site.json`, reading live plugin version into the UI and `/version.json`, and deploying to Cloudflare Workers Static Assets on push to `main`.
3. **Shared rulebook hub (`forge_sync_rules`):** Preinstalls `.rules/` subscribed to [`ryanhelms/plugin-rulebook-hub`](https://github.com/ryanhelms/plugin-rulebook-hub) (`plugin-full` / `plugin-core` / `plugin-website`) with embedded `.rules/sync.mjs`.
4. **Lockstep versioning & `@ryanhelms/*` dependency sync (`forge_bump_version`, `forge_sync_deps`):** Keeps all plugin + site manifests version-aligned and tracks latest `@ryanhelms/tokens`, `@ryanhelms/ui`, `@ryanhelms/okf`, and `@ryanhelms/mcp-kit` releases on GitHub Packages.
5. **Pre-release audit & deploy planning (`forge_audit`, `forge_deploy_plan`):** Validates manifests, `vendor.json`, rulebook drift, `wrangler.jsonc` hygiene, workflows, required secrets, and `claude plugin validate --strict`.

## Skills

| Skill | Purpose |
| :--- | :--- |
| `forge-new` | Scaffold a new multi-harness marketplace plugin with optional Cloudflare website and synced rulebook hub |
| `forge-site` | Add or configure a versioned React+Vite Cloudflare static website (`site/`) on a plugin repository |
| `forge-release` | Bump versions in lockstep, verify, and ship to `ryanhelms/marketplace` + Cloudflare on push to `main` |
| `forge-rules` | Sync shared `plugin-rulebook-hub` rules and `@ryanhelms/*` GitHub Packages dependencies |
| `forge-audit` | Run full cross-harness, vendoring, rulebook, and Cloudflare deployment readiness checks |

## MCP Tools & CLI

Run via MCP (`plugin-forge` stdio server) or CLI (`node scripts/plugin-forge.mjs <cmd>`):

- `forge_init_plugin` / `init`
- `forge_add_site` / `add-site`
- `forge_bump_version` / `bump`
- `forge_audit` / `audit`
- `forge_sync_rules` / `sync-rules`
- `forge_sync_deps` / `sync-deps`
- `forge_deploy_plan` / `deploy-plan`

## Required GitHub Repository Secrets (for automated release on push to `main`)

| Secret | Used by |
| :--- | :--- |
| `APP_PRIVATE_KEY` | `vendor.yml` — opens versioned vendor PRs in `ryanhelms/marketplace` via `marketplace-vendoring` GitHub App |
| `CLOUDFLARE_API_TOKEN` | `deploy-site.yml` — deploys version-tagged Cloudflare Workers Static Assets (`--tag v<version>-<short-sha>`) |
| `CLOUDFLARE_ACCOUNT_ID` | `deploy-site.yml` — Cloudflare Account ID (never committed into public `wrangler.jsonc`) |
| `PACKAGES_READ_TOKEN` | `deploy-site.yml` & `sync-ryanhelms-deps.yml` — reads private `@ryanhelms/tokens` & `@ryanhelms/ui` (optional if Actions package access is granted) |

## Development

```bash
npm test
npm run validate
npm run check:rules
NODE_AUTH_TOKEN=$(gh auth token) npm --prefix site install && npm run site:test
```
