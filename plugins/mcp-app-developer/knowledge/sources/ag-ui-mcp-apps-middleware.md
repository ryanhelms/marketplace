---
type: Reference
title: "@ag-ui/mcp-apps-middleware 0.1.2"
description: "The AG-UI middleware that connects an agent to MCP servers with UI resources."
resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
tags: [source, ag-ui, middleware, npm]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:12:03Z"
stale_after: "2027-01-26T23:12:03Z"
---

# @ag-ui/mcp-apps-middleware 0.1.2

Version 0.1.2 of `@ag-ui/mcp-apps-middleware`, published on 2026-10-08 (npm `latest` on 2026-10-28). Read from the published package.

- **Dependencies:** `@modelcontextprotocol/sdk ^1.15.0`. Peers: `@ag-ui/client >=1.0.0` and `rxjs` 7.8.1.
- **Authoritative for:** `MCPAppsMiddleware`, its configuration, the activity it emits and how it handles proxied MCP requests.
- **Fit with CopilotKit 1.71.2:** its `@ag-ui/client >=1.0.0` peer does not match the `0.0.59` that CopilotKit 1.71.2 locks, and it imports `PROTOCOL_VERSION`, which `@ag-ui/client` 0.0.59 does not export.
