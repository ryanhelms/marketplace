---
type: Specification
title: Capability negotiation
description: MCP Apps is negotiated twice — client and server agree on the io.modelcontextprotocol/ui extension in MCP initialize, and view and host exchange appCapabilities and hostCapabilities in ui/initialize.
tags: [mcp-apps, spec, capabilities, extensions, initialize]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:53:28Z"
stale_after: "2027-01-26T22:53:28Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: mcp-apps-spec-draft
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/07cda2513b0b691ac261ac69c856062c9afb2824/specification/draft/apps.mdx
    title: "MCP Apps specification, draft (read at 07cda25)"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: mcp-sdk-1-30-0
    resource: https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
    title: "@modelcontextprotocol/sdk 1.30.0"
  - id: mcp-spec-tools
    resource: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
    title: "MCP specification 2025-11-25: Tools"
  - id: mcp-spec-2026-07-28
    resource: https://modelcontextprotocol.io/specification/2026-07-28/server/tools
    title: "MCP specification 2026-07-28: Tools"
---

# Capability negotiation

**Negotiation happens at two levels, and they are independent.** The MCP client (the host) tells the server it can render views. Later, each view and the host tell each other what they support.[^mcp-apps-spec-2026-01-26]

## Level 1: host and server (MCP `initialize`)

The client advertises the extension under `capabilities.extensions`, keyed by `io.modelcontextprotocol/ui`:[^mcp-apps-spec-2026-01-26]

```json
{
  "method": "initialize",
  "params": {
    "capabilities": {
      "extensions": {
        "io.modelcontextprotocol/ui": { "mimeTypes": ["text/html;profile=mcp-app"] }
      }
    }
  }
}
```

- `mimeTypes` is REQUIRED. It lists the content types the host supports.[^mcp-apps-spec-2026-01-26] The 1.7.5 type `McpUiClientCapabilities` makes it optional, so a server should treat a missing list as no support.[^ext-apps-1-7-5]
- The specification names possible future settings, `features` and `sandboxPolicies`. They are not defined yet.[^mcp-apps-spec-2026-01-26]

### Server behaviour

- Servers SHOULD check client capabilities before registering UI-enabled tools.[^mcp-apps-spec-2026-01-26]
- Servers SHOULD provide text-only fallback behaviour for all UI-enabled tools.[^mcp-apps-spec-2026-01-26]
- Tools MUST return a meaningful `content` array even when a UI is available.[^mcp-apps-spec-2026-01-26]
- Servers MAY register different tool variants based on host capabilities.[^mcp-apps-spec-2026-01-26]

In 1.7.5, `getUiCapability(clientCapabilities)` from `@modelcontextprotocol/ext-apps/server` returns the extension's settings or `undefined`, and `EXTENSION_ID` is `"io.modelcontextprotocol/ui"`. Its example checks the capability inside `server.server.oninitialized`.[^ext-apps-1-7-5] Its doc comment says the base SDK's `ClientCapabilities` lacks an `extensions` field, pending SEP-1724. That note is out of date: `ClientCapabilitiesSchema` in `@modelcontextprotocol/sdk` 1.30.0 already has an optional `extensions` record.[^mcp-sdk-1-30-0]

### Registering variants and the next core revision

The MCP Apps text allows a server to register different tool variants for different hosts.[^mcp-apps-spec-2026-01-26] The core revision 2025-11-25 does not forbid that.[^mcp-spec-tools] The newer core revision 2026-07-28 does: the `tools/list` set MUST NOT vary per connection, although it MAY vary by the authorization presented on the request.[^mcp-spec-2026-07-28] A per-host variant varies the set by connection.

The choice that works under both: register **one** tool with `_meta.ui`, and always return a useful `content` array. A host without MCP Apps support uses the tool as a standard tool and shows the text.[^mcp-apps-spec-2026-01-26] See [Text fallback](/patterns/text-fallback.md).

## Level 2: view and host (`ui/initialize`)

### Request: what the view sends

The specification says the view MUST include its capabilities in the `appCapabilities` field.[^mcp-apps-spec-2026-01-26] In 1.7.5 the params are `appInfo`, `appCapabilities` and `protocolVersion`, and the schema requires all three.[^ext-apps-1-7-5][^ext-apps-repo]

| `appCapabilities` field | Meaning |
|---|---|
| `experimental` | Experimental features, structure to be decided |
| `tools` (`listChanged?`) | The view exposes MCP-style tools the host can call; `listChanged` means it sends `tools/list_changed` |
| `availableDisplayModes` | Modes the view supports ([Display modes](/spec/display-modes.md)) |

The specification's no-SDK sketch sends `"initialize"` with `capabilities` and `clientInfo`, which contradicts its own `ui/initialize` and `appCapabilities` text.[^mcp-apps-spec-2026-01-26] A 1.7.5 `AppBridge` does not answer that shape as a `ui/initialize`. Follow the SDK shape.

### Result: what the host returns

`McpUiInitializeResult` has `protocolVersion`, `hostInfo`, `hostCapabilities` and `hostContext`.[^mcp-apps-spec-2026-01-26] The specification says the host SHOULD include `hostContext`. The 1.7.5 schema requires it, and `App.connect()` fails without it, so always send at least `{}`.[^ext-apps-repo] The host context is covered in [Host context and theming](/spec/host-context-and-theming.md).

| `hostCapabilities` field | In 2026-01-26? | Meaning |
|---|---|---|
| `experimental` | yes | Experimental features |
| `openLinks` | yes | Host supports opening external URLs |
| `serverTools` (`listChanged?`) | yes | Host can proxy tool calls to the server |
| `serverResources` (`listChanged?`) | yes | Host can proxy resource reads to the server |
| `logging` | yes | Host accepts log messages |
| `sandbox.permissions`, `sandbox.csp` | yes | Permissions the host granted, CSP domains it approved |
| `downloadFile` | no; 1.7.5 and the draft | Host supports `ui/download-file` |
| `updateModelContext` | no; 1.7.5 and the draft | Content types the host accepts in `ui/update-model-context` |
| `message` | no; 1.7.5 and the draft | Content types the host accepts in `ui/message` |
| `sampling` (`tools?`) | no; 1.7.5 and the draft | Host supports `sampling/createMessage` from the view |

`updateModelContext` and `message` take an `McpUiSupportedContentBlockModalities` object with optional keys `text`, `image`, `audio`, `resource`, `resourceLink` and `structuredContent`.[^ext-apps-1-7-5][^mcp-apps-spec-draft]

### Protocol version

1.7.5 sends `LATEST_PROTOCOL_VERSION`, `"2026-01-26"`. `AppBridge` answers with the requested version if it is in `SUPPORTED_PROTOCOL_VERSIONS`, which holds only that one version. Otherwise it answers with its latest version rather than an error.[^ext-apps-1-7-5][^ext-apps-repo]

## What this means for a view

Read `getHostCapabilities()` after `connect()` and hide what the host cannot do. For example, hide "Open in Procore" if `openLinks` is absent.[^ext-apps-1-7-5]

## What this means for a host

Advertise only what you implement. An advertised capability with no handler behind it is worse than none: the view shows a button that fails.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Client<>Server Capability Negotiation" (Client (Host) Capabilities, Server Behavior), "App Capabilities in `ui/initialize`", "Host Context in `McpUiInitializeResult`", "Host Capabilities", "Transport Layer" (the no-SDK sketch). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-apps-spec-draft]: MCP Apps specification, draft — "Host Capabilities". https://github.com/modelcontextprotocol/ext-apps/blob/07cda2513b0b691ac261ac69c856062c9afb2824/specification/draft/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/server/index.d.ts` (`getUiCapability`, `EXTENSION_ID`), `dist/src/spec.types.d.ts` (`McpUiClientCapabilities`, `McpUiInitializeRequest`, `McpUiHostCapabilities`, `McpUiSupportedContentBlockModalities`, `LATEST_PROTOCOL_VERSION`), `dist/src/app-bridge.d.ts` (`SUPPORTED_PROTOCOL_VERSIONS`), `dist/src/app.d.ts` (`getHostCapabilities`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/generated/schema.ts` (`McpUiInitializeRequestSchema`, `McpUiInitializeResultSchema`), `src/app.ts` (`App.connect`), `src/app-bridge.ts` (`AppBridge._oninitialize`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^mcp-sdk-1-30-0]: `@modelcontextprotocol/sdk` 1.30.0 — `dist/esm/types.d.ts` (`ClientCapabilitiesSchema.extensions`). https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
[^mcp-spec-tools]: MCP specification 2025-11-25, Tools — "Capabilities" (no rule on per-connection variation). https://modelcontextprotocol.io/specification/2025-11-25/server/tools
[^mcp-spec-2026-07-28]: MCP specification 2026-07-28, Tools — "Capabilities". https://modelcontextprotocol.io/specification/2026-07-28/server/tools
