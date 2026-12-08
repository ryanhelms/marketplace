---
type: Specification
title: Host-to-view notifications and requests
description: The messages a host sends to a view — tool input (partial and complete), tool result, cancellation, host context changes and the teardown request — with their obligations and timing.
tags: [mcp-apps, spec, json-rpc, tool-input, tool-result, teardown]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:13:39Z"
stale_after: "2027-01-26T23:13:39Z"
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
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
---

# Host-to-view notifications and requests

**The host pushes data to the view; the view does not fetch its first result.** After the handshake the host sends the tool's arguments, then its result or a cancellation.[^mcp-apps-spec-2026-01-26] Later it sends context changes and, at the end, a teardown request.

## Summary

| Method | Kind | Obligation | View event or handler (1.7.5) | Host sender (1.7.5) |
|---|---|---|---|---|
| `ui/notifications/tool-input-partial` | notification | MAY, 0 or more times, before `tool-input` | `toolinputpartial` | `sendToolInputPartial()` |
| `ui/notifications/tool-input` | notification | MUST, at most once, after initialize, before `tool-result` | `toolinput` | `sendToolInput()` |
| `ui/notifications/tool-result` | notification | MUST when the tool completes, if the view is displayed during execution | `toolresult` | `sendToolResult()` |
| `ui/notifications/tool-cancelled` | notification | MUST if the tool was cancelled, for any reason | `toolcancelled` | `sendToolCancelled()` |
| `ui/notifications/host-context-changed` | notification | MAY, on any context change | `hostcontextchanged` | `setHostContext()` / `sendHostContextChange()` |
| `ui/resource-teardown` | **request** | MUST before tearing the view down | `onteardown` | `teardownResource()` |

Obligations come from the specification; event, handler and sender names from 1.7.5.[^mcp-apps-spec-2026-01-26][^ext-apps-1-7-5] A view listens for the five notifications with `app.addEventListener("toolinput", handler)` and so on. The matching `ontoolinput`-style setters still work in 1.7.5 but are marked deprecated in favour of `addEventListener`, which lets several listeners coexist and be removed. Teardown is a request, answered by `onteardown`.[^ext-apps-repo]

## `ui/notifications/tool-input`

Params `{ arguments: Record<string, unknown> }`: the arguments of the `tools/call` that created the view.[^mcp-apps-spec-2026-01-26] The host MUST send it after the view's initialize request completes. It is sent at most once, and it is required before `tool-result`.[^mcp-apps-spec-2026-01-26]

## `ui/notifications/tool-input-partial`

Params `{ arguments }`, recovered from the model's incomplete, streaming JSON by closing unclosed brackets and braces.[^mcp-apps-spec-2026-01-26]

- **Host:** MAY send it while the model streams the arguments. MUST stop once `tool-input` is sent.[^mcp-apps-spec-2026-01-26]
- **View:** MAY ignore it. MAY render a loading or streaming state. MUST NOT rely on it for critical operations. SHOULD cope with fields that are missing or change between notifications.[^mcp-apps-spec-2026-01-26]

The 1.7.5 Patterns guide uses it only for preview UI.[^ext-apps-patterns-1-7-5] See [Streaming input](/techniques/streaming-input.md).

## `ui/notifications/tool-result`

Params are a standard MCP `CallToolResult`, such as `content`, `structuredContent` and `_meta`.[^mcp-apps-spec-2026-01-26] The host MUST send it when the tool finishes, if the view is displayed during execution.[^mcp-apps-spec-2026-01-26] Read the view's data from `structuredContent`; the specification says it is not added to model context.[^mcp-apps-spec-2026-01-26]

## `ui/notifications/tool-cancelled`

Params `{ reason }`. The host MUST send it if the tool was cancelled for any reason: user action, sampling error, classifier intervention, or anything else.[^mcp-apps-spec-2026-01-26] Without it, a view waits for a result that never comes.

## `ui/notifications/host-context-changed`

Params are a **partial** `HostContext`: only the fields that changed. The view SHOULD merge them into its current context.[^mcp-apps-spec-2026-01-26] Typical triggers are a theme toggle, a display mode change, a device orientation change, or a window or panel resize.[^mcp-apps-spec-2026-01-26] Fields are listed in [Host context and theming](/spec/host-context-and-theming.md).

In 1.7.5, `App` merges each update into what `getHostContext()` returns. The merge is shallow: a changed `styles` object replaces the old one whole.[^ext-apps-repo] On the host side, `setHostContext(full)` compares each top-level field with the previous context and sends only those that changed; it sends nothing if none changed.[^ext-apps-1-7-5]

## `ui/resource-teardown`

A request, although the specification lists it under "Notifications (Host → View)". Params `{ reason }`; the view answers `{}` or an error.[^mcp-apps-spec-2026-01-26] The host MUST send it before tearing the view down for any reason, and SHOULD wait for the answer, to prevent data loss.[^mcp-apps-spec-2026-01-26] The 1.7.5 Patterns guide stops polling in `onteardown`.[^ext-apps-patterns-1-7-5]

## Reserved for the sandbox proxy

`ui/notifications/sandbox-proxy-ready` (proxy → host, empty params) and `ui/notifications/sandbox-resource-ready` (host → proxy; params `html`, and optionally `sandbox`, `csp` and `permissions`) are reserved for web hosts' double-iframe setup. The proxy does not pass them to the view.[^mcp-apps-spec-2026-01-26] See [Lifecycle](/spec/lifecycle.md).

## Host-to-view requests 1.7.5 adds

A 1.7.5 view can register tools of its own with `App.registerTool`, and the host can call them with `AppBridge.callTool()` and list them with `AppBridge.listTools()`. The view advertises `appCapabilities.tools` for this; `registerTool` called before `connect()` adds that capability by itself.[^ext-apps-1-7-5][^ext-apps-repo] The 2026-01-26 text names that capability but defines no host-to-view tool messages; the draft describes them under "App-Provided Tools".[^mcp-apps-spec-2026-01-26][^mcp-apps-spec-draft]

## Where 1.7.5 and the 2026-01-26 text disagree

| Item | 2026-01-26 text | 1.7.5 package |
|---|---|---|
| `tool-input` / `tool-input-partial` `arguments` | required | optional |
| `tool-cancelled` `reason` | typed `reason: string`; the prose says the reason can optionally be given | `reason?: string` |
| `ui/resource-teardown` params | `{ reason: string }` | `{}`, with no `reason` field |

A view should treat `reason` as optional and `arguments` as possibly absent. A 1.7.5 view never sees a teardown `reason`.[^mcp-apps-spec-2026-01-26][^ext-apps-1-7-5] The full list of differences is in the [overview](/spec/overview.md).

## What this means for a view

- Add the `toolinput`, `toolresult` and `toolcancelled` listeners **before** `connect()`. In 1.7.5 they are one-shot events, and a late listener may miss them.[^ext-apps-1-7-5]
- Render a skeleton until `tool-result` arrives, and a clear state on `tool-cancelled`.

## What this means for a host

- Keep the order: initialized, then input, then result or cancellation.
- Send `tool-cancelled` on every failure path, including a call that fails at the transport level.
- Await `teardownResource()` before removing the iframe.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Notifications (Host → View)", "Reserved Messages (Sandbox Proxy)", "App Capabilities in `ui/initialize`", "Data Passing". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-apps-spec-draft]: MCP Apps specification, draft — "App-Provided Tools". https://github.com/modelcontextprotocol/ext-apps/blob/07cda2513b0b691ac261ac69c856062c9afb2824/specification/draft/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app.d.ts` (`AppEventMap`, `on*` setters, `registerTool`), `dist/src/app-bridge.d.ts` (`send*`, `setHostContext`, `teardownResource`, `callTool`, `listTools`), `dist/src/spec.types.d.ts` (`McpUiToolInputNotification`, `McpUiToolCancelledNotification`, `McpUiResourceTeardownRequest`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/app.ts` (`App.onEventDispatch`, `App.registerTool`, `AppEventMap`, and the `@deprecated` notes on the `ontoolinput`, `ontoolinputpartial`, `ontoolresult`, `ontoolcancelled` and `onhostcontextchanged` setters). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/app.ts
[^ext-apps-patterns-1-7-5]: ext-apps Patterns guide at v1.7.5 — "Lowering perceived latency", "Polling for live data". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
