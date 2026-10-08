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
1. In the plugin repo: `scripts/build.sh`, then commit and push.
2. Here: `scripts/deploy.sh <plugin> ["changelog message"]`.

`deploy.sh` re-vendors that one plugin, adds a dated `CHANGELOG.md` entry naming the plugin
commit (the message defaults to that commit's subject), then commits and pushes the marketplace.
It refuses to run if either repo has uncommitted changes, and does nothing if the plugin is
unchanged. Vendoring strips any `version` from `plugin.json`, so consumers follow commits.
Consumers then run `claude plugin update <plugin>@ryanhelms` and restart.

`scripts/vendor.sh [plugin...]` re-vendors without committing.

## Layout
```
.claude-plugin/marketplace.json   # index
CHANGELOG.md                       # deploy log, written by scripts/deploy.sh
scripts/deploy.sh                  # vendor one plugin + changelog + commit + push
plugins/unifi/                     # vendored built plugin
plugins/firewalla/                 # vendored built plugin
```

Built from `ryanhelms/lab-infrastructure` (`mcp/src/{unifi,firewalla}`).
