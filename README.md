# marketplace

Private Claude Code plugin marketplace for the `lab` lab. It vendors the lab's MCP
servers as installable plugins (built bundles committed in, not submodules).

## Plugins
- **unifi** — UniFi Dream Machine Pro (UDM) MCP: full Network Integration API coverage plus legacy
  DHCP/port-forward tools. Source: `ryanhelms/unifi-plugin`.
- **firewalla** — Firewalla MSP MCP: boxes, devices, rules, flows, alarms, target lists, stats.
  Source: `ryanhelms/firewalla-plugin`.
- **infra-cli** — skill wrapping the lab `infra-cli` binary (in the skill's `references/`): read lab
  Infisical secrets on any machine and write the env file the two MCPs load. Source:
  `ryanhelms/infra-cli-plugin`; binary from `lab-infrastructure/infra-cli`.
- **agent-bus** — a local message bus for agents (envelope, adapters, rooms, router, ticket-record queue,
  watcher). It is maintained in this repository under `plugins/agent-bus`.
- **harness-router** — local Go LLM routing gateway for coding harnesses. It includes protocol
  adapters, a live observability dashboard, and a setup/calibration skill. Its source and release
  tools live in [plugins/harness-router](plugins/harness-router/README.md).

The MCP plugins' reads are open; writes and deletes are gated behind `confirm=true`.

## Use
The repo is private, so Git on the machine must be signed in to GitHub as `ryanhelms`. On a
machine that also has a work account, switch first (GitHub CLI):
```
gh auth login --hostname github.com          # once per machine, choose the ryanhelms account
gh auth switch --hostname github.com --user ryanhelms
gh auth setup-git                            # make git use gh's login for github.com
```
Otherwise the clone fails with "Repository not found". Then:
```
claude plugin marketplace add ryanhelms/marketplace    # or: claude plugin marketplace update ryanhelms
claude plugin install infra-cli@ryanhelms
claude plugin install unifi@ryanhelms
claude plugin install firewalla@ryanhelms
claude plugin install harness-router@ryanhelms
```
Restart Claude Code afterwards.

## Credentials
Neither plugin embeds a secret. Each server reads its key (`UNIFI_API_KEY` /
`FIREWALLA_MSP_TOKEN`) from the environment, and its `.mcp.json` sources
`~/.config/lab/lab-mcp.env` first. Populate that once with the lab CLI (`lab-infrastructure/infra-cli`):
```
infra-cli export --mcp --file ~/.config/lab/lab-mcp.env
```
The UniFi plugin must run on a host that can reach the UDM (LAN-only); the Firewalla plugin uses a
cloud API and runs anywhere.

## Deploying a plugin

For the in-tree harness-router plugin, use its [release and vendoring guide](plugins/harness-router/references/vendoring.md). The following workflow applies to the sibling lab plugin repositories.
Clone the lab repos side by side (`marketplace`, each `<plugin>-plugin`, `lab-infrastructure`) and
commit the source change in `lab-infrastructure` with a Conventional Commit. That is all: its
`post-commit` hook runs `scripts/deploy.sh --affected HEAD`, which deploys every plugin whose
sources the commit touched (skip once with `LAB_AUTODEPLOY=0`). To deploy one plugin by hand:
```
scripts/deploy.sh <plugin>
```
A plugin's sources are listed by its `scripts/build.sh --sources`: MCP plugins (`.mcp.json`) bundle
`mcp/src/<plugin>`; any plugin can copy files with a `build.map` (`<lab-infrastructure path> <plugin
path>` per line), which is how the infra-cli binary lands in the skill's `references/`.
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
Every repo in the lab workspace (`lab`, `lab-infrastructure`, `marketplace` and each
`<plugin>-plugin`) uses the same release kit, synced from `marketplace/kit` by
`marketplace/scripts/sync-kit.sh`. Edit the kit there, never a copy.

- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org), enforced by
  `.githooks/commit-msg` (`core.hooksPath=.githooks`; `scripts/bump.mjs` sets it if a clone lacks it).
- **Versions** follow [Semantic Versioning](https://semver.org): `feat` is minor, `fix`/`perf`/`revert`
  is patch, `feat!:` or a `BREAKING CHANGE:` footer is major. Other types do not release on their
  own but are listed in the next release.
- **Release**: `scripts/bump.mjs` (`--dry-run` to preview). [git-cliff](https://git-cliff.org)
  (`cliff.toml`, run through `npx`, nothing to install) picks the version and renders every commit
  since the last `vX.Y.Z` tag as a new `CHANGELOG.md` section, led by any hand-written `[Unreleased]`
  notes. The script then sets the version file (`VERSION`, `package.json` or `marketplace.json`)
  and every publishable `package.json` in the repo (such as `lab-infrastructure/infra-cli`),
  commits, tags and pushes.
- **Plugins**: `scripts/build.sh` rebuilds from `../lab-infrastructure` (an MCP bundle and/or the
  files in `build.map`) and commits with the highest type among the source commits. A commit in
  `lab-infrastructure` that touches a plugin's sources deploys it automatically (`post-commit` hook
  → `marketplace/scripts/deploy.sh --affected HEAD`): build, plugin release, vendor, and a marketplace
  release whose changelog includes the plugin's. `LAB_AUTODEPLOY=0` skips it once.
