# marketplace

Private Claude Code plugin marketplace for the `lab` lab. It vendors the lab's MCP
servers as installable plugins (built bundles committed in, not submodules).

## Plugins
- **unifi** — UniFi Dream Machine Pro (UDM) MCP: full Network Integration API coverage plus legacy
  DHCP/port-forward tools. Source: `ryanhelms/unifi-plugin`.
- **firewalla** — Firewalla MSP MCP: boxes, devices, rules, flows, alarms, target lists, stats.
  Source: `ryanhelms/firewalla-plugin`.

Reads are open; writes and deletes are gated behind `confirm=true`.

## Use
```
/plugin marketplace add ryanhelms/marketplace
/plugin install unifi@ryanhelms
/plugin install firewalla@ryanhelms
```

## Credentials
Neither plugin embeds a secret. Each server reads its key (`UNIFI_API_KEY` /
`FIREWALLA_MSP_TOKEN`) from the environment, and its `.mcp.json` sources
`~/.config/lab/lab-mcp.env` first. Populate that once with the lab CLI:
```
infra-cli export --mcp --file ~/.config/lab/lab-mcp.env
```
The UniFi plugin must run on a host that can reach the UDM (LAN-only); the Firewalla plugin uses a
cloud API and runs anywhere.

## Deploying a plugin
Local/manual, no CI. Plugin repos are siblings of this one (`../<plugin>-plugin`; override with `PLUGINS_DIR`).
1. In the plugin repo: `scripts/build.sh` (builds from `../lab-infrastructure/mcp`), then commit
   with a Conventional Commit.
2. Here: `scripts/deploy.sh <plugin>`.

`deploy.sh` does the rest:
- releases the plugin if it has unreleased commits (its `scripts/bump.mjs` writes the plugin's own
  `CHANGELOG.md` from every commit and tags `vX.Y.Z`);
- re-vendors it, including its `CHANGELOG.md`, and records the release in `plugins/<plugin>/.vendored-from`;
- commits as `fix`, `feat` or `feat!` to match the plugin's patch, minor or major change;
- releases the marketplace with every plugin release since the last deploy merged into this
  `CHANGELOG.md` under `### <plugin> [x.y.z]` (`scripts/plugin-notes.mjs`).

It refuses to run if either repo has uncommitted changes, or if the plugin has only non-releasing
commits (chore, docs, ...). Vendoring strips any `version` from `plugin.json`, so consumers follow
commits. Consumers then run `claude plugin update <plugin>@ryanhelms` and restart.

`scripts/vendor.sh [plugin...]` re-vendors without committing.

## Layout
```
.claude-plugin/marketplace.json   # index
CHANGELOG.md                       # release notes, written by scripts/bump.mjs
scripts/deploy.sh                  # vendor one released plugin, then release the marketplace
scripts/bump.mjs                   # semver release from Conventional Commits
scripts/plugin-notes.mjs           # extract plugin changelog releases for the merge
plugins/unifi/                     # vendored built plugin
plugins/firewalla/                 # vendored built plugin
```

Built from `ryanhelms/lab-infrastructure` (`mcp/src/{unifi,firewalla}`).

## Commits and releases
Commit subjects follow [Conventional Commits](https://www.conventionalcommits.org), enforced by
`scripts/git-hooks/commit-msg` (enable once per clone: `git config core.hooksPath scripts/git-hooks`).
`feat` releases a minor version, `fix`/`perf`/`revert` a patch, and `feat!:` or a
`BREAKING CHANGE:` footer a major. `chore`, `docs`, `refactor`, `test`, `build`, `ci` and `style`
do not release. To release, run `scripts/bump.mjs` (`--dry-run` to preview): it picks the version,
writes `CHANGELOG.md`, commits, tags `vX.Y.Z` and pushes.
