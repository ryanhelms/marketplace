---
type: Specification
title: Lifecycle (discovery, handshake, interaction, teardown)
description: A view goes through discovery, a ui/initialize handshake, tool input and result delivery, an interactive phase, and a ui/resource-teardown request, in that order.
tags: [mcp-apps, spec, lifecycle, handshake, sandbox-proxy]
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
---

# Lifecycle

**Order matters.** The view sends `ui/initialize`, the host answers, the view sends `ui/notifications/initialized`, and only then may the host send the view anything else.[^mcp-apps-spec-2026-01-26] Many "blank iframe" faults are a break in this order. See [Blank iframe](/playbooks/blank-iframe.md).

## 1. Connection and discovery

The host learns about views through the server's normal lists: `resources/list` (which MAY omit UI-only resources) and `tools/list` (tools carrying `_meta.ui`).[^mcp-apps-spec-2026-01-26] The host MAY prefetch and cache the HTML.[^mcp-apps-spec-2026-01-26]

## 2. Initialization

The host sends `tools/call` to the server and, in parallel, renders the view:[^mcp-apps-spec-2026-01-26]

| Host kind | How the HTML is loaded |
|---|---|
| Desktop or native | The host renders the view in an iframe directly. |
| Web page | The host renders a sandbox proxy iframe on a different origin. The proxy sends `ui/notifications/sandbox-proxy-ready`. The host replies with `ui/notifications/sandbox-resource-ready`, carrying the HTML and optionally `sandbox`, `csp` and `permissions`. The proxy renders the inner iframe. |

Then the handshake runs, the same for both kinds:[^mcp-apps-spec-2026-01-26]

| Step | Direction | Message | Kind |
|---|---|---|---|
| 1 | View → Host | `ui/initialize` | request |
| 2 | Host → View | `McpUiInitializeResult` (`protocolVersion`, `hostInfo`, `hostCapabilities`, `hostContext`) | response |
| 3 | View → Host | `ui/notifications/initialized` | notification |
| 4 | Host → View | `ui/notifications/tool-input-partial` | 0 or more notifications, optional |
| 5 | Host → View | `ui/notifications/tool-input` | notification, MUST, at most once |
| 6 | Host → View | `ui/notifications/tool-result` **or** `ui/notifications/tool-cancelled` | notification |

The host MUST send `tool-input` after the view's initialize request completes. It is sent at most once, and it is required before `tool-result`.[^mcp-apps-spec-2026-01-26] Message details are in [Host-to-view notifications](/spec/host-to-view-notifications.md) and [View-to-host requests](/spec/view-to-host-requests.md).

## The sandbox proxy (web hosts only)

A host that is a web page MUST put a sandbox proxy between itself and the view. Its rules:[^mcp-apps-spec-2026-01-26]

1. Host and sandbox MUST have different origins.
2. The sandbox MUST have the `allow-scripts` and `allow-same-origin` permissions.
3. The sandbox MUST send `ui/notifications/sandbox-proxy-ready` when it can accept the HTML.
4. The host MUST then send the raw HTML in `ui/notifications/sandbox-resource-ready`.
5. The sandbox MUST load the HTML with a CSP built from `ui.csp` ([CSP and permissions](/spec/csp-and-permissions.md)). It MAY set the inner iframe's `allow` attribute from `permissions`.
6. The sandbox MUST forward every message whose method does not start with `ui/notifications/sandbox-`, in both directions, including `ui/initialize` and `ui/notifications/initialized`.
7. The sandbox SHOULD NOT create its own requests to the host or the view, because that would need new request IDs.
8. The host MAY forward to the server any view message whose method does not start with `ui/`. It MAY block some, or ask the user first.

The host MUST NOT send any request or notification to the view before it receives `initialized`.[^mcp-apps-spec-2026-01-26]

## 3. Interactive phase

After initialization, either side may start messages, in any order:[^mcp-apps-spec-2026-01-26]

- The view calls `tools/call`; the host forwards it to the server and returns the result.
- The view sends `ui/message`, `ui/update-model-context`, `resources/read`, or `notifications/message` (a log).
- The view sends `ui/notifications/size-changed` when its content size changes.
- The host sends `ui/notifications/host-context-changed` when, for example, the theme, display mode or size changes.

## 4. Teardown

Before it removes the view, for any reason, the host MUST send `ui/resource-teardown`. It is a **request**, so the view answers. The host SHOULD wait for the answer, to prevent data loss.[^mcp-apps-spec-2026-01-26] Teardown may happen at any point after the view initializes.[^mcp-apps-spec-2026-01-26]

In 1.7.5 a view can also ask to be closed with `ui/notifications/request-teardown` (`App.requestTeardown()`). The host decides; if it agrees, it sends the normal `ui/resource-teardown`.[^ext-apps-1-7-5] The 2026-01-26 text does not define this notification; the draft does.[^mcp-apps-spec-draft]

## How the 1.7.5 SDK guards the order

- `App.connect()` runs steps 1 to 3 for you. Then it starts auto-resize, but only if `options.autoResize` is true. The default options are `{ autoResize: true }`, so passing any options object without `autoResize` turns it off.[^ext-apps-repo]
- Calling a host-bound method such as `callServerTool` or `sendMessage` before `connect()` finishes logs a warning; with `strict: true` it throws. The doc comment says early calls can leave the iframe "permanently hidden" on strict hosts, and links `anthropics/claude-ai-mcp` issues #61 and #149.[^ext-apps-1-7-5]
- `tool-input`, `tool-input-partial`, `tool-result` and `tool-cancelled` are treated as one-shot events. Registering the first handler for one after the handshake logs a warning, or throws with `strict: true`, because the host may already have sent it.[^ext-apps-1-7-5]
- On the host side, `AppBridge` logs a warning when the view sends a request before `initialized`. It does not refuse the request.[^ext-apps-1-7-5]

## What this means for a view

Register every handler, then call `connect()`, then make requests. See [App class](/sdk/app-class.md).

## What this means for a host

Wait for `oninitialized` before you send tool input. Send `tool-cancelled` if the call fails or the user stops it, so the view does not wait forever. Await `teardownResource()` before you remove the iframe. See [App bridge](/sdk/app-bridge.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Sandbox proxy", "Lifecycle" (sections 1 to 4 and their diagrams), "Resource Discovery" (Behavior), "Notifications (Host → View)". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-apps-spec-draft]: MCP Apps specification, draft — "Notifications (View → Host)" (`ui/notifications/request-teardown`), "Lifecycle" §4 Teardown. https://github.com/modelcontextprotocol/ext-apps/blob/07cda2513b0b691ac261ac69c856062c9afb2824/specification/draft/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app.d.ts` (`AppOptions.strict`, `_assertInitialized`, `_assertHandlerTiming`, `requestTeardown`), `dist/src/app-bridge.d.ts` (`replaceRequestHandler` warning before `initialized`), `dist/src/spec.types.d.ts` (`McpUiRequestTeardownNotification`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/app.ts` (`App` constructor default options, `App.connect`). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/app.ts
