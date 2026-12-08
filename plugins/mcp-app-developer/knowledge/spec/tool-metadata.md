---
type: Specification
title: Tool metadata (_meta.ui)
description: A tool links to its view through _meta.ui.resourceUri and controls who may call it through _meta.ui.visibility.
tags: [mcp-apps, spec, tools, _meta, resourceUri]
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
  - id: mcp-spec-tools
    resource: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
    title: "MCP specification 2025-11-25: Tools"
---

# Tool metadata (`_meta.ui`)

**A tool gets a view by naming a `ui://` resource in `_meta.ui.resourceUri`.** The same `_meta.ui` object carries `visibility`, which says whether the model, the view, or both may call the tool.[^mcp-apps-spec-2026-01-26]

## The fields

| Field | Type | Default | Meaning |
|---|---|---|---|
| `_meta.ui.resourceUri` | `string` | none | URI of the UI resource that renders this tool's results. The resource's URI must start with `ui://`. |
| `_meta.ui.visibility` | `Array<"model" \| "app">` | `["model", "app"]` | Who may see and call the tool. See [Visibility](/spec/visibility.md). |
| `_meta["ui/resourceUri"]` | `string` | none | **Deprecated** flat form. The 2026-01-26 text says it "will be removed before GA". |

All three come from the specification's `McpUiToolMeta` and `Tool` interfaces.[^mcp-apps-spec-2026-01-26]

```json
{
  "name": "rfi_aging",
  "description": "Show open RFIs by age for a project",
  "inputSchema": {
    "type": "object",
    "properties": { "projectId": { "type": "string" } },
    "required": ["projectId"]
  },
  "_meta": {
    "ui": {
      "resourceUri": "ui://procore/rfi-aging/v1",
      "visibility": ["model", "app"]
    }
  }
}
```

## Rules

- If `ui.resourceUri` is present and the host supports MCP Apps, the host renders the tool's results with that resource.[^mcp-apps-spec-2026-01-26]
- If the host does not support MCP Apps, the tool behaves as a standard tool, with a text-only fallback.[^mcp-apps-spec-2026-01-26]
- The resource MUST exist on the server.[^mcp-apps-spec-2026-01-26]
- The host MUST fetch it with `resources/read`. It MAY prefetch and cache it.[^mcp-apps-spec-2026-01-26]
- The server MAY leave UI-only resources out of `resources/list` and `notifications/resources/list_changed`, because hosts find them through tool metadata.[^mcp-apps-spec-2026-01-26]
- A tool MUST return a meaningful `content` array even when a UI is available.[^mcp-apps-spec-2026-01-26]

## What goes in the tool result

The view receives the full `CallToolResult`. The specification recommends one job per field:[^mcp-apps-spec-2026-01-26]

| Field | Who it is for |
|---|---|
| `content` | The model and text-only hosts. |
| `structuredContent` | The view. The specification says it is "not added to model context". |
| `_meta` | Extra metadata such as timestamps or version info, also not meant for the model. |

The core MCP specification adds that a tool returning structured content SHOULD also return the serialized JSON in a text block, for backwards compatibility.[^mcp-spec-tools] Weigh that against your token budget: the view does not need the duplicate, but an older client might.

## What this means for a server

- Use `registerAppTool` from `@modelcontextprotocol/ext-apps/server`. In 1.7.5 it fills in whichever of `_meta.ui.resourceUri` and the legacy `_meta["ui/resourceUri"]` is missing, so older hosts still find the view.[^ext-apps-1-7-5] See [Server helpers](/sdk/server-helpers.md).
- Do not put `csp` or `permissions` on the tool. 1.7.5 types them as `never` on `McpUiToolMeta` and says hosts ignore them there. They belong on the [UI resource](/spec/ui-resource.md).[^ext-apps-1-7-5]
- Change the URI when the view changes in a way a cached copy would break. For example, put a major version in the URI: `ui://<server>/<app>/v<major>`. See [Versioned resource URIs](/techniques/versioned-resource-uris.md).

## What this means for a host

- Read both the nested and the flat key. In 1.7.5, `getToolUiResourceUri(tool)` from `@modelcontextprotocol/ext-apps/app-bridge` does that. It prefers the nested key, and throws if the value does not start with `ui://`.[^ext-apps-1-7-5]
- Apply the [visibility](/spec/visibility.md) rules before you list tools to the model or forward a call from a view.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Resource Discovery" (`McpUiToolMeta`, `Tool`, deprecation notice, Behavior), "UI Resource Format" (Content Requirements), "Data Passing" (Best Practices), "Server Behavior" (Graceful Degradation). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/server/index.d.ts` (`registerAppTool`), `dist/src/spec.types.d.ts` (`McpUiToolMeta.csp`, `McpUiToolMeta.permissions`), `dist/src/app-bridge.d.ts` (`getToolUiResourceUri`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^mcp-spec-tools]: MCP specification 2025-11-25, Tools — "Structured Content". https://modelcontextprotocol.io/specification/2025-11-25/server/tools
