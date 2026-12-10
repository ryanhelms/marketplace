# marketplace

A public Claude Code plugin marketplace.

## Plugins

- **agent-bus**: transport-only multi-agent communication bus powered by a single-binary Go runtime and embedded NATS JetStream + TLS (or external team broker), with rooms, versioned protocols, and multi-harness onboarding (Claude Code, Codex, Antigravity). Source: [ryanhelms/agent-bus](https://github.com/ryanhelms/agent-bus). Tested in its own CI and vendored here as a thin launcher that downloads and verifies its signed binary.
- **harness-coordinator**: a live board and coordinator for local agent sessions (Claude Code, Codex, Aider and others), with terminal mirroring, notifications, signed cross-session hands and agent-bus briefs. Source: [ryanhelms/harness-coordinator](https://github.com/ryanhelms/harness-coordinator). Tested in its own CI and vendored here.
- **harness-router**: a local Go LLM routing gateway for coding harnesses, with protocol adapters, a live observability dashboard and a setup and calibration skill. Source: [ryanhelms/harness-router](https://github.com/ryanhelms/harness-router). Vendored here as a thin wrapper that downloads its checksum-pinned binary from the matching release.
- **mcp-app-developer**: build MCP Apps, with ten skills, an OKF 0.2 knowledge bundle (89 concepts) on the MCP Apps extension, ext-apps, AG-UI and CopilotKit, and an MCP server with MCP App views. Built in CI from a private authoring repo and vendored here.
- **modsmith**: build Claude Code mods, with source-tiered API/community knowledge, live search of claudemod.com and GitHub, attributed code reuse, and MCP App views. Source: [ryanhelms/modsmith](https://github.com/ryanhelms/modsmith). Built in CI and vendored here.
- **plugin-forge**: end-to-end plugin development and deployment toolkit — scaffolds multi-harness plugins (Claude Code, Codex, Antigravity), adds versioned React + Vite Cloudflare static websites built on `@ryanhelms/tokens` and `@ryanhelms/ui`, syncs shared rules from [ryanhelms/plugin-rulebook-hub](https://github.com/ryanhelms/plugin-rulebook-hub), bumps versions in lockstep, audits readiness, and wires automated marketplace + Cloudflare deploys on push to `main`. Source: [ryanhelms/plugin-forge](https://github.com/ryanhelms/plugin-forge). Tested in its own CI and vendored here.
- **rulebook**: canonical cross-harness rules manager for Claude Code, OpenAI Codex, and Google Antigravity, with project and global installations, optional centralized hub repositories, six management skills, bundled per-provider rules and plugin reference docs, and a zero-dependency stdio MCP server. Source: [ryanhelms/rulebook](https://github.com/ryanhelms/rulebook). Tested in its own CI and vendored here.

## Install

```bash
claude plugin marketplace add ryanhelms/marketplace
```

```bash
claude plugin install modsmith@ryanhelms
```

Use the same form for any plugin above. Restart Claude Code afterwards. Vendored plugins carry no version in `plugin.json`, so `claude plugin update <plugin>@ryanhelms` follows new commits.

## Vendoring a plugin built in CI

A plugin repo builds and tests the plugin in its own CI, and this repo's shared workflow copies the result here. Build output is never committed in the plugin's repo; it lands only in `plugins/<name>/` here.

1. Add `vendor.json` next to the plugin's `.claude-plugin/`:

   ```json
   {
     "build": "npm run build",
     "test": "npm test",
     "output": [".claude-plugin", ".mcp.json", "dist", "skills", "README.md"]
   }
   ```

2. Call the workflow on push to `main`:

   ```yaml
   jobs:
     vendor:
       uses: ryanhelms/marketplace/.github/workflows/vendor.yml@main
       with:
         plugin-path: .
       secrets:
         app-private-key: ${{ secrets.APP_PRIVATE_KEY }}
   ```

3. Set the `APP_PRIVATE_KEY` secret in the plugin repo to the private key of the `marketplace-vendoring` GitHub App. The app is installed on this repo only, with contents and pull-requests write. Each run mints a one-hour token scoped to this repo, so no personal access token is needed. A caller that still passes `marketplace-token` (a token with the same two permissions) keeps working.

When the version in the plugin's `plugin.json` differs from the one in `plugins/<name>/.vendored-from`, the workflow builds, tests, strict-validates and opens a pull request titled `feat: deploy <name> <version>` (or `fix:` for a patch). It strips `version` from the vendored `plugin.json` and writes `.vendored-from` with the source version and commit. [scripts/vendor.mjs](scripts/vendor.mjs) does the work.

## Shared plugin website deployment & `@ryanhelms/*` sync

- **Unified plugin release (`.github/workflows/release-plugin.yml`)**: Calls both `vendor.yml` (marketplace PR) and `deploy-site.yml` (Cloudflare Workers Static Assets deployment) on push to `main`.
- **Static site deploy (`.github/workflows/deploy-site.yml`)**: Reads the plugin's canonical version from `.claude-plugin/plugin.json`, checks canonical `rulebook` projections (`.rules/sync.mjs --check`), builds the React + Vite website (`site/`) with `VITE_PLUGIN_VERSION`, verifies `dist/version.json`, and deploys to Cloudflare Workers Static Assets with `--tag v<version>-<short-sha>` (supporting optional `<plugin>.helms.ai` custom domains or `*.workers.dev`).
- **Auto-sync `@ryanhelms/*` packages (`.github/workflows/sync-ryanhelms-deps.yml`)**: Scans root and `site/` `package.json` files for `@ryanhelms/*` packages (`@ryanhelms/tokens`, `@ryanhelms/ui`, `@ryanhelms/okf`, `@ryanhelms/mcp-kit`, etc.), bumps to the latest GitHub Packages version, verifies tests/builds, and commits directly or opens a PR when triggered by `repository_dispatch: ryanhelms-package-published` or schedule.

## Commits and releases

- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org), enforced by `.githooks/commit-msg` (`core.hooksPath=.githooks`; `scripts/bump.mjs` sets it if a clone lacks it). Pull request titles follow the same form, because merges are squashed.
- **Versions** follow [Semantic Versioning](https://semver.org): `feat` is minor, `fix`, `perf` and `revert` are patch, and `feat!:` or a `BREAKING CHANGE:` footer is major. Other types don't release on their own but are listed in the next release.
- **Releases**: after a merge to `main`, `release.yml` runs `scripts/bump.mjs`. [git-cliff](https://git-cliff.org) (`cliff.toml`) picks the next version from the commits since the last `vX.Y.Z` tag and renders the `CHANGELOG.md` section, led by any hand-written `[Unreleased]` notes. The script sets `metadata.version` in `marketplace.json`, commits, tags and pushes. Run `node scripts/bump.mjs --dry-run` to preview.
- **Guard**: `guard.yml` runs gitleaks on every pull request, and keeps private plugins and private hosts out of this public repo.

## Layout

```
.claude-plugin/marketplace.json             the index
plugins/<name>/                             a plugin; vendored ones carry .vendored-from
scripts/vendor.mjs                          vendors one CI-built plugin (used by vendor.yml)
scripts/bump.mjs                            releases the marketplace
scripts/sync-ryanhelms-deps.mjs             updates @ryanhelms/* deps to latest GitHub Packages
.github/workflows/vendor.yml                reusable marketplace vendoring workflow
.github/workflows/deploy-site.yml           reusable Cloudflare Workers Static Assets deploy workflow
.github/workflows/release-plugin.yml        unified vendor + site deploy reusable workflow
.github/workflows/sync-ryanhelms-deps.yml   reusable @ryanhelms/* package auto-sync workflow
.github/workflows/release.yml               releases the marketplace after each merge
.github/workflows/guard.yml                 gitleaks and the public-only checks
```
