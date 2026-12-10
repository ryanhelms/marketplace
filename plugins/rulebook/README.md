# rulebook

A zero-dependency cross-harness rules manager and provider reference MCP server for **Claude Code**, **OpenAI Codex**, and **Google Antigravity**.

Author repository rules once in `.rules/` (project scope) or `~/.config/rulebook/rules/` (global scope), optionally share rules and composable packs across repos through a **centralized rulebook hub repository**, keep every harness projection deterministic and drift-free, and ground rule authoring in bundled per-provider official rules and plugin reference documentation.

## Why `.rules/` + Compiled Projections?

| Harness | Project Root / Global Root | Modular Folder | Key Constraints |
| :--- | :--- | :--- | :--- |
| **Claude Code** | `CLAUDE.md` (`@AGENTS.md`) / `~/.claude/CLAUDE.md` | `.claude/rules/**/*.md` / `~/.claude/rules/rulebook/` | Ignores `trigger`/`globs` (missing `paths:` = always-on); 1,000-pattern brace budget; `CLAUDE.local.md` suppresses bare `AGENTS.md` |
| **OpenAI Codex** | `AGENTS.md` / `~/.codex/AGENTS.md` | **None** (`.codex/rules/*.rules` is Starlark execpolicy only) | 32 KiB combined `project_doc_max_bytes` cap; raw verbatim injection (no frontmatter stripping, no `@` includes) |
| **Google Antigravity** | `AGENTS.md` / `~/.gemini/config/AGENTS.md` | `.agents/rules/*.md` / `~/.gemini/config/rules/rulebook--*.md` | Mandatory `trigger:` (`always_on` \| `model_decision` \| `glob` \| `manual`); `globs:` comma-string with no braces and `**/` prefix; 24 KB per-file cap; 20k-token aggregate always-on cap |

Because no harness auto-scans `.rules/` or `~/.config/rulebook/rules/`, rulebook projects each canonical mode cleanly with **zero double-loading**:

- `mode: always` -> `AGENTS.md` (and `CLAUDE.md` `@AGENTS.md` shim for project scope; safe `managed-section` blocks for global root files).
- `mode: glob` -> `.claude/rules/<relPath>` (`paths:` YAML list) + flat `.agents/rules/<slug>.md` (`trigger: glob`, braces expanded, `**/` prefixed) + compact Codex index row in `AGENTS.md`.
- `mode: on-demand` -> flat `.agents/rules/<slug>.md` (`trigger: model_decision`) + `.claude/skills/rule-<slug>/SKILL.md` (`user-invocable: false`) + compact Codex index row in `AGENTS.md`.
- `mode: manual` -> flat `.agents/rules/<slug>.md` (`trigger: manual`) + `.claude/skills/rule-<slug>/SKILL.md` (`disable-model-invocation: true`) + compact Codex index row in `AGENTS.md`.

## Optional Centralized Hub Repositories

Rulebook works standalone per project without any hub. For teams or multi-repo personal setups, initialize a centralized hub in any user-selected git repo:

- Scaffolds `rulebook-hub.json`, `rules/{global,stacks,workflows}/`, composable `packs/*.json` (supporting `extends`), and an auto-maintained `README.md` catalog, registered in `~/.config/rulebook/config.json`.
- `hub_store` writes or promotes project rules into the hub and **auto-commits locally by default** (never auto-pushes).
- `hub_subscribe` + `hub_sync` materialize subscribed packs/rules into `.rules/hub/<hub>/` (or `~/.config/rulebook/rules/hub/<hub>/`) with SHA-256 locking in `hub-lock.json` — keeping committed `.rules/config.json` portable (no machine-specific absolute paths) and supporting clean local overrides via `overrides: "hub/<hub>/<rel>"`.

## Install

### Claude Code

```bash
/plugin install rulebook --marketplace ryanhelms/marketplace
```

Or via the CLI:

```bash
claude plugin marketplace add ryanhelms/marketplace
claude plugin install rulebook@ryanhelms
```

### OpenAI Codex

```bash
codex plugin marketplace add https://github.com/ryanhelms/marketplace
# Then enable rulebook@ryanhelms via /plugins
```

### Google Antigravity

Clone this repository (or copy `plugins/rulebook` from `ryanhelms/marketplace`) into `~/.gemini/config/plugins/rulebook`, or register it via `.agents/plugins.json`. Native `.antigravity-plugin/plugin.json` and `mcp_config.json` are included at the plugin root.

## Skills

- **`rulebook-init`** — Initialize canonical rules at project (`.rules/`) or global (`~/.config/rulebook/`) scope, with optional migration, hub subscription, and standalone `.rules/sync.mjs` (`--embed-sync`).
- **`rulebook-manage`** — Create, update, override hub rules, re-scope, or delete canonical rules grounded in provider docs and auto-sync projections.
- **`rulebook-sync`** — Compile projections (project or global), check drift (`--check`), pull hub updates, prune stale files, and inspect budgets.
- **`rulebook-audit`** — Static lint/budget/hub-freshness/hazard audit + semantic contradiction/bloat review.
- **`rulebook-migrate`** — Preview and import existing `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.claude/rules/`, `.agents/rules/`, and `.cursor/rules/` into `.rules/` (leaving `.codex/rules/*.rules` untouched).
- **`rulebook-hub`** — Initialize a centralized rulebook hub in a user-selected repo, register/browse hubs & packs, store/promote rules (with auto-commit), subscribe projects or global scope, and pull updates.

## MCP Server (`rulebook`)

Zero external dependencies, launched over stdio (`node scripts/rulebook.mjs mcp`):

- **Resources (`16`)**: `rulebook://docs/index` and `rulebook://docs/{claude,codex,antigravity}/<topic>` backed by `references/`.
- **Reference tools**: `docs_list`, `docs_read`, `docs_search`, `docs_matrix`.
- **Rule & status tools** (project + global scopes): `rules_status`, `rules_init`, `rules_list`, `rules_read`, `rules_upsert`, `rules_remove`, `rules_sync`, `rules_audit`, `rules_migrate`.
- **Centralized hub tools**: `hub_init`, `hub_register`, `hub_browse`, `hub_store`, `hub_subscribe`, `hub_sync`.

## CLI Usage

```bash
node scripts/rulebook.mjs status
node scripts/rulebook.mjs init --embed-sync
node scripts/rulebook.mjs init --global
node scripts/rulebook.mjs hub init ~/GitHub/my-org/rulebook-hub --name personal
node scripts/rulebook.mjs hub subscribe --hub personal --packs base
node scripts/rulebook.mjs sync --check
node scripts/rulebook.mjs audit
```

## Development

```bash
npm test
claude plugin validate --strict .
```

Releases are vendored automatically into [ryanhelms/marketplace](https://github.com/ryanhelms/marketplace) via `.github/workflows/vendor.yml` whenever the version in `.claude-plugin/plugin.json` changes.

## License

[MIT](LICENSE)
