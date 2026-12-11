---
name: crew-docs-steward
description: "Maintain canonical OKF 0.2 documentation under docs/, dated docs/log.md entries, lockstep site/plugin.site.json metadata, read-only docs.mounts, rulebook projections, and tracked .githooks/pre-commit parity."
---

# Crew Docs Steward (`crew-docs-steward`)

Use `crew-docs-steward` whenever public plugin surfaces (`lib/`, `scripts/`, `skills/`, `hooks/`, `.mcp.json`, manifests, `vendor.json`, or `site/deploy.config.json`) change.

## OKF 0.2 & Site Parity Contract

1. **Compile Docs Policy:** Call `crew_brief(role: "docs-steward", prompt, repo_dir, touched_paths)` to load `docs-code-parity.md`, `documentation-standard.md`, `okf-documentation.md`, `pre-commit-docs-sync.md`, and `rulebook-sync-ci.md`.
2. **OKF 0.2 Structural Invariants:**
   - `docs/index.md` carries **only** `okf_version: "0.2"` in YAML frontmatter and groups links under `##` headings.
   - Every subfolder `index.md` and `docs/log.md` carries **no** frontmatter; `docs/log.md` lists `## YYYY-MM-DD` entries newest-first (each date at most once).
   - Every concept file under `docs/<folder>/<slug>.md` declares `type`, `title`, `description`, `status`, `tags`, `generated: { by, at }`, and `stale_after`.
   - Zero loose `<NAME>.md` docs at repo root or ad-hoc folders; protected runtime assets (`skills/`, `hooks/`, `scripts/`) stay in place and mount read-only via `site/deploy.config.json` `docs.mounts`.
3. **Code-to-Docs & Manifest Lockstep:**
   - Verify every CLI command, flag, MCP tool name, hook event, file path, and SemVer version in `docs/`, `README.md`, and `site/plugin.site.json` against the real codebase.
   - Verify 6-manifest SemVer parity (`.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.antigravity-plugin/plugin.json`, `package.json`, `site/package.json`, `site/plugin.site.json`).
4. **Mandatory Verification Commands:**
   - `npm run check:rules`
   - `npm run validate:deploy`
   - `npm run site:test`
   - Never bypass `.githooks/pre-commit` with `git commit --no-verify`.
