---
type: Specification
title: MCP Apps overview
description: MCP Apps is an optional MCP extension that lets a server attach an interactive HTML view to a tool, rendered by the host in a sandboxed iframe and driven over JSON-RPC on postMessage.
tags: [mcp-apps, spec, overview, io.modelcontextprotocol/ui]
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
---

# MCP Apps overview

**MCP Apps lets an MCP server ship an interactive HTML view with a tool.** The host fetches the view as a `ui://` resource, renders it in a sandboxed iframe, and talks to it with JSON-RPC 2.0 over `postMessage`.[^mcp-apps-spec-2026-01-26] The extension is optional. A host that does not support it still calls the tool and uses its text result.[^mcp-apps-spec-2026-01-26]

## The four parts

| Part | What it is | Concept |
|---|---|---|
| UI resource | An HTML5 document served at a `ui://` URI with MIME type `text/html;profile=mcp-app` | [UI resource](/spec/ui-resource.md) |
| Tool link | `_meta.ui.resourceUri` on the tool definition points at the resource | [Tool metadata](/spec/tool-metadata.md) |
| Channel | JSON-RPC 2.0 over `postMessage`; the view acts as an MCP client of the host | [Lifecycle](/spec/lifecycle.md) |
| Sandbox | Mandatory iframe sandbox, a CSP built from declared domains, auditable messages | [Security model](/spec/security-model.md) |

The extension identifier is `io.modelcontextprotocol/ui`. The specification reserves that label and the `ui://` resource prefix.[^mcp-apps-spec-2026-01-26]

## Who does what

- **Server** registers the tool and the `ui://` resource. It returns a normal tool result. It never talks to the view directly.
- **Host** calls the tool, fetches the resource with `resources/read`, renders the iframe, and proxies the view's requests to the server.[^mcp-apps-spec-2026-01-26]
- **View** is the HTML running in the iframe. The specification calls it the View; the SDK calls the class `App`.[^ext-apps-1-7-5]
- **Sandbox proxy** is an intermediate iframe that a web-page host MUST put between itself and the view.[^mcp-apps-spec-2026-01-26]

## What a view can do

A view can call tools on its own server, read resources, send a message into the chat, update the model's context, open a link, ask for a different display mode, report its size, and log.[^mcp-apps-spec-2026-01-26] The host pushes the tool's input, its result or a cancellation, changes to theme and layout, and a teardown request.[^mcp-apps-spec-2026-01-26] See [View-to-host requests](/spec/view-to-host-requests.md) and [Host-to-view notifications](/spec/host-to-view-notifications.md).

## Versions this bundle describes

| Item | Version | Note |
|---|---|---|
| Specification | 2026-01-26, Stable | The normative text.[^mcp-apps-spec-2026-01-26] |
| Protocol version string | `"2026-01-26"` | `LATEST_PROTOCOL_VERSION` in the SDK.[^ext-apps-1-7-5] |
| SDK | `@modelcontextprotocol/ext-apps` 1.7.5 | Implements some methods the stable text lacks, and types some messages differently.[^ext-apps-1-7-5] |

Newer SDK releases (the 2.x line) are out of scope for this bundle.

## Where 1.7.5 and the 2026-01-26 text disagree

The installed SDK and the stable text describe some messages differently. A host that wants to work with views built either way has to accept both forms. Each row was checked against the stable text and against the 1.7.5 types and Zod schemas.[^mcp-apps-spec-2026-01-26][^ext-apps-repo]

| Message or field | 2026-01-26 text | 1.7.5 | What breaks | Concept |
|---|---|---|---|---|
| `ui/message` `params.content` | one object, `{ type: "text", text }` | an array, `ContentBlock[]` | The 1.7.5 `AppBridge` rejects the single object before `onmessage` runs. A 1.7.5 view always sends an array. | [View-to-host](/spec/view-to-host-requests.md) |
| `ui/open-link` and `ui/message` results | `{}`; a refusal is a JSON-RPC error | may also be `{ isError: true }` | A view must check both a thrown error and `isError`. | [View-to-host](/spec/view-to-host-requests.md) |
| `ui/notifications/size-changed` `width`, `height` | both required numbers | both optional | A host must cope with only one dimension. | [View-to-host](/spec/view-to-host-requests.md) |
| `tool-input`, `tool-input-partial` `arguments` | required | optional | A view must cope with no `arguments`. | [Host-to-view](/spec/host-to-view-notifications.md) |
| `tool-cancelled` `reason` | typed `reason: string`; the prose calls the reason optional | optional | A view must cope with no `reason`. | [Host-to-view](/spec/host-to-view-notifications.md) |
| `ui/resource-teardown` params | `{ reason: string }` | `{}`; no `reason` field | A 1.7.5 view never sees a reason. | [Host-to-view](/spec/host-to-view-notifications.md) |
| `ui/initialize` params | must include `appCapabilities`; the no-SDK sketch sends `initialize` with `capabilities` and `clientInfo` | `appInfo`, `appCapabilities` and `protocolVersion`, all required | A 1.7.5 `AppBridge` rejects the sketch's shape. | [Capability negotiation](/spec/capability-negotiation.md) |
| `hostContext` in the `ui/initialize` result | the host SHOULD include it | required | `App.connect()` fails if it is missing. Send at least `{}`. | [Capability negotiation](/spec/capability-negotiation.md) |
| `hostContext.availableDisplayModes` | `string[]` | only `"inline"`, `"fullscreen"`, `"pip"` | Any other string makes the 1.7.5 `App` reject the whole context. | [Host context](/spec/host-context-and-theming.md) |
| `mimeTypes` in the client's extension settings | REQUIRED | optional in `McpUiClientCapabilities` | A server should treat a missing list as no support. | [Capability negotiation](/spec/capability-negotiation.md) |

## Hosts that support MCP Apps

The SDK's README at v1.7.5 lists ChatGPT, Claude, VS Code, Goose, Postman, MCPJam and mcp-use as supported clients, and says host support varies.[^ext-apps-repo] So a view reads the host's capabilities rather than assuming them. See [Capability negotiation](/spec/capability-negotiation.md).

## What this means for servers and hosts

- **For a server:** add a view only where interaction beats text. Always return a useful `content` array, because the model and text-only hosts read it.[^mcp-apps-spec-2026-01-26]
- **For a host:** the host owns the sandbox, the CSP, the visibility checks and the proxying. The SDK's `AppBridge` does not enforce these rules for you. See [App bridge](/sdk/app-bridge.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification (SEP-1865), stable 2026-01-26 — Abstract, "Extension Identifier", "Overview", "Sandbox proxy", "Standard MCP Messages", "MCP Apps Specific Messages", "Server Behavior" (Graceful Degradation), "Reservations in MCP". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app.d.ts` (class `App`), `dist/src/spec.types.d.ts` (`LATEST_PROTOCOL_VERSION`, `McpUiMessageRequest`, `McpUiSizeChangedNotification`, `McpUiClientCapabilities`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `README.md` ("Supported Clients"), `src/spec.types.ts` (message and result interfaces), `src/generated/schema.ts` (`McpUiMessageRequestSchema`, `McpUiInitializeResultSchema`, `McpUiHostContextSchema`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
