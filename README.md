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

## Updating a plugin
Local/manual, no CI:
1. In the plugin repo: `LAB_MCP=/path/to/lab-infrastructure/mcp scripts/build.sh`, commit, push.
2. Here: `scripts/vendor.sh` (re-copies the built plugins in), then commit and push.

## Layout
```
.claude-plugin/marketplace.json   # index
plugins/unifi/                     # vendored built plugin
plugins/firewalla/                 # vendored built plugin
```

Built from `ryanhelms/lab-infrastructure` (`mcp/src/{unifi,firewalla}`).
