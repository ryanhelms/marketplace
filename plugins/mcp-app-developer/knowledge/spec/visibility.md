---
type: Specification
title: Tool visibility (model, app)
description: _meta.ui.visibility says whether the model, the view, or both may call a tool, and the host must enforce it on tools/list and on every tools/call from a view.
tags: [mcp-apps, spec, visibility, app-only-tools, security]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:53:28Z"
stale_after: "2027-01-26T22:53:28Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
---

# Tool visibility

**`visibility` decides who may call a tool: the model, the view, or both.** The default is both. The host enforces it; the server only declares it.[^mcp-apps-spec-2026-01-26]

| `_meta.ui.visibility` | Model sees and calls it | View may call it | Typical use |
|---|---|---|---|
| omitted, or `["model", "app"]` | yes | yes | The tool that opens the view and can also refresh it |
| `["model"]` | yes | no | A tool the view must never trigger |
| `["app"]` | no | yes | Refresh, paging, filters |

## Rules

- `visibility` defaults to `["model", "app"]` if omitted.[^mcp-apps-spec-2026-01-26]
- `"model"`: the tool is visible to and callable by the agent.[^mcp-apps-spec-2026-01-26]
- `"app"`: the tool is callable by the view **from the same server connection only**.[^mcp-apps-spec-2026-01-26]
- **`tools/list`:** the host MUST NOT include a tool in the agent's tool list when its visibility lacks `"model"`.[^mcp-apps-spec-2026-01-26]
- **`tools/call`:** the host MUST reject a view's `tools/call` for a tool whose visibility lacks `"app"`.[^mcp-apps-spec-2026-01-26]
- Cross-server tool calls are always blocked for app-only tools.[^mcp-apps-spec-2026-01-26]

App-only tools let a view do interactive work without exposing implementation details to the model. The specification names refresh buttons and form submissions as examples.[^mcp-apps-spec-2026-01-26] The 1.7.5 Patterns guide adds updating server-side state and polling.[^ext-apps-patterns-1-7-5]

```json
{
  "name": "rfi_aging_page",
  "description": "Next page of the RFI aging list",
  "inputSchema": { "type": "object", "properties": { "cursor": { "type": "string" } } },
  "_meta": { "ui": { "resourceUri": "ui://procore/rfi-aging/v1", "visibility": ["app"] } }
}
```

## Why an array

The specification prefers one array to OpenAI's two fields (`widgetAccessible` plus `visibility`), which it calls redundant. It also rejects a boolean `private` flag, because a boolean cannot express a model-only tool.[^mcp-apps-spec-2026-01-26]

## The host must enforce this itself in 1.7.5

The SDK gives you helpers, not enforcement:

- `isToolVisibilityAppOnly(tool)` is true only when visibility is exactly `["app"]`.[^ext-apps-1-7-5]
- `isToolVisibilityModelOnly(tool)` is true only when visibility is exactly `["model"]`.[^ext-apps-1-7-5]
- An `AppBridge` constructed with an MCP client sets up forwarding in `connect()`. If the server declares tools, `connect()` assigns an `oncalltool` that sends every view `tools/call` straight to the server, with no visibility check. That assignment replaces any `oncalltool` set before `connect()`.[^ext-apps-repo]

So a host that keeps the default forwarder lets a view call a `["model"]` tool, which the specification forbids. To avoid this, construct `AppBridge` with a `null` client and wire each handler yourself to code that checks visibility before it forwards the call, so a refused call never reaches the server. See [App bridge](/sdk/app-bridge.md).

## What this means for a server

- Mark every tool the view needs but the model does not as `["app"]`. It keeps the model's tool list short. See [App-only tools](/techniques/app-only-tools.md).
- Visibility is not authorization. Check the caller's rights on every call, whatever the visibility says.
- Do not count on telling a view's call from the model's. The host forwards both as ordinary `tools/call` requests, and the 2026-01-26 text defines no marker for where a call came from.[^mcp-apps-spec-2026-01-26] An `["app"]` tool is protected only as well as the host enforces it.

## What this means for a host

- Offer the model only tools whose visibility includes `"model"`.
- On every call a view makes, check that the tool belongs to the view's own server and lists `"app"`.
- Look tools up from the server's current `tools/list`, not from anything the view sends.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Resource Discovery" (`McpUiToolMeta`, Visibility), "Data Passing" (Interactive Updates), "Design Decisions" §5. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app-bridge.d.ts` (`isToolVisibilityAppOnly`, `isToolVisibilityModelOnly`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/app-bridge.ts` (`AppBridge.connect`, which assigns `oncalltool`, `onlistresources`, `onlistresourcetemplates`, `onreadresource` and `onlistprompts` when a client is given). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/app-bridge.ts
[^ext-apps-patterns-1-7-5]: ext-apps Patterns guide at v1.7.5 — "Tools that are private to Apps", "Polling for live data". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
