---
type: Specification
title: Display modes (inline, fullscreen, pip)
description: A view and a host each declare the display modes they support, the view asks with ui/request-display-mode, and the host answers with the mode it actually set.
tags: [mcp-apps, spec, display-mode, fullscreen, pip]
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
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
---

# Display modes

**There are three modes, and the host has the last word.** A view asks for a mode; the host replies with the mode it actually set, which may be different.[^mcp-apps-spec-2026-01-26]

| Mode | Meaning |
|---|---|
| `inline` | Default. Embedded in the host's content flow. |
| `fullscreen` | Takes over the full screen or window. |
| `pip` | Picture-in-picture: a floating overlay. |

## Who declares what

| Side | Field | Sent in |
|---|---|---|
| View | `appCapabilities.availableDisplayModes` | `ui/initialize` request |
| Host | `hostContext.availableDisplayModes` | `ui/initialize` result |
| Host | `hostContext.displayMode` | `ui/initialize` result and `ui/notifications/host-context-changed` |

All three fields are defined in the specification.[^mcp-apps-spec-2026-01-26]

## The request

```json
{ "jsonrpc": "2.0", "id": 3, "method": "ui/request-display-mode",
  "params": { "mode": "fullscreen" } }
```

```json
{ "jsonrpc": "2.0", "id": 3, "result": { "mode": "fullscreen" } }
```

The host reports display mode changes through `ui/notifications/host-context-changed`, in the `displayMode` field.[^mcp-apps-spec-2026-01-26]

## Requirements

**View:**[^mcp-apps-spec-2026-01-26]

- MUST declare every mode it supports in `appCapabilities.availableDisplayModes`.
- MUST check that the mode is in the host's `availableDisplayModes` before asking.
- MUST handle a response mode that differs from the one it asked for.

**Host:**[^mcp-apps-spec-2026-01-26]

- MUST NOT switch the view to a mode missing from the view's `availableDisplayModes`, if the view set it.
- MUST return the resulting mode in the response, whether it changed or not.
- SHOULD return the current mode if the requested one is unavailable.
- MAY decline requests for modes the view did not declare.

## In the 1.7.5 SDK

- **View:** pass the modes as capabilities, `new App(info, { availableDisplayModes: ["inline", "fullscreen"] })`. Then `await app.requestDisplayMode({ mode: "fullscreen" })` resolves to `{ mode }`.[^ext-apps-1-7-5]
- **Host:** `AppBridge` answers every request with the current `hostContext.displayMode`, or `"inline"`, until you set `onrequestdisplaymode`. That default satisfies the SHOULD above but never changes the mode. To change it, set `bridge.onrequestdisplaymode = async ({ mode }) => ({ mode: actual })`, then `bridge.setHostContext({ ...ctx, displayMode: actual })`.[^ext-apps-1-7-5]
- An unknown mode string in `hostContext.availableDisplayModes` makes the 1.7.5 `App` reject the host context. See [Host context and theming](/spec/host-context-and-theming.md).

The 1.7.5 Patterns guide toggles between inline and fullscreen, updates its controls in `onhostcontextchanged`, and removes the container's border radius in fullscreen.[^ext-apps-patterns-1-7-5]

## What this means for a view

Declare only `inline` and, where you have designed and tested it, `fullscreen`. A tile-sized view blown up to full screen without a layout for it looks broken.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Display Modes" (Declaring Support, Requesting Changes, Notifying Changes, Requirements), "Requests (View → Host)" (`ui/request-display-mode`). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app.d.ts` (`App` constructor, `requestDisplayMode`), `dist/src/app-bridge.d.ts` (`onrequestdisplaymode` and its default, `setHostContext`), `dist/src/spec.types.d.ts` (`McpUiAppCapabilities`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps Patterns guide at v1.7.5 — "Entering / exiting fullscreen". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
