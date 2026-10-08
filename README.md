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
Clone the lab repos side by side (`marketplace`, `<plugin>-plugin`, `lab-infrastructure`), commit
the source change in `lab-infrastructure` with a Conventional Commit, then run here:
```
scripts/deploy.sh <plugin>
```
It syncs the release kit into the plugin repo, rebuilds the plugin (committing it as `feat`/`fix`/`feat!`
to match the source commits), releases the plugin, vendors it, and releases the marketplace. Each
changelog lists the changes below it: the plugin's lists the source commits, the marketplace's lists
the plugin's release notes. It refuses to run with uncommitted changes, and does nothing when the
plugin has only non-releasing commits. Vendoring strips any `version` from `plugin.json`, so
consumers follow commits: they run `claude plugin update <plugin>@ryanhelms` and restart.

`scripts/vendor.sh [plugin...]` re-vendors without committing. `scripts/sync-kit.sh [repo...]`
pushes `kit/` (release script, commit hook, git-cliff config, plugin build script, README section)
to every lab repo.

## Layout
```
.claude-plugin/marketplace.json   # index
kit/                               # release kit synced to every lab repo (edit here only)
plugins/<plugin>/                  # vendored built plugin (+ .vendored-from: release and commit)
scripts/deploy.sh                  # build, release and vendor one plugin, then release the marketplace
scripts/sync-kit.sh                # copy kit/ into every lab repo
scripts/vendor.sh                  # re-vendor without committing
```

Built from `ryanhelms/lab-infrastructure` (`mcp/src/{unifi,firewalla}`).

## Commits and releases
Commit subjects follow [Conventional Commits](https://www.conventionalcommits.org), enforced by
`scripts/git-hooks/commit-msg` (enable once per clone: `git config core.hooksPath scripts/git-hooks`).
`feat` releases a minor version, `fix`/`perf`/`revert` a patch, and `feat!:` or a
`BREAKING CHANGE:` footer a major. `chore`, `docs`, `refactor`, `test`, `build`, `ci` and `style`
do not release. To release, run `scripts/bump.mjs` (`--dry-run` to preview): it picks the version,
writes `CHANGELOG.md`, commits, tags `vX.Y.Z` and pushes.
