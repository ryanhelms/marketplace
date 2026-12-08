---
type: Integration Guide
title: CopilotKit's built-in MCP Apps renderer (1.71.2)
description: Exactly what CopilotKit 1.71.2's built-in mcp-apps renderer does — which agent it uses, its nested srcdoc sandbox and CSP, which ext-apps bridge handlers it wires and which it leaves out, and its inline styling.
tags: [copilotkit, mcp-apps, renderer, sandbox, srcdoc, csp, AppBridge]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
---

# CopilotKit's built-in MCP Apps renderer (1.71.2)

**CopilotKit 1.71.2 always registers a renderer for `activityType: "mcp-apps"`.** It fetches the app's HTML through the agent, loads it in a nested `srcdoc` iframe, and connects the ext-apps `AppBridge`.[^copilotkit-react-core-1-71-2][^copilotkit-mcp-apps-renderer-1-71-2]

**It runs the app on the page's own origin, with an open policy, through whichever agent the chat resolves.** A host that needs stronger isolation or its own call routes can replace it. See [overriding the renderer](/copilotkit/overriding-the-renderer.md).

The code lives in two packages:

- `@copilotkit/react-core` holds the React shell, `MCPAppsActivityRenderer`. It owns the iframe and its size.
- `@copilotkit/mcp-apps-renderer` holds the protocol: `bindMcpApp`, `buildSandboxHTML`, the request queue and the content schema. The shell loads it with a dynamic `import()` only when an app renders.

## Which agent it uses

`useRenderActivityMessage` passes the renderer `copilotkit.getAgent(agentId)`. `agentId` is the chat configuration's id, or `"default"` when there is none.[^copilotkit-react-core-1-71-2]

A host that sets no chat configuration gives the renderer the `default` agent, which may not carry the person's token or thread. See [HttpAgent](/ag-ui/http-agent.md).

## What happens when it mounts

1. **The shell creates the outer iframe**: 100% wide, 100 px high, no border. Above it the container shows "Loading..." until the resource arrives.
2. **It imports `@copilotkit/mcp-apps-renderer`** on demand.
3. **It fetches the HTML.** `bindMcpApp` sends `resources/read` as a [proxied request](/ag-ui/proxied-requests.md) through the agent. It takes `result.contents[0]` and uses `text`, or decodes a base64 `blob`.
4. **It sets the outer iframe's attributes**: `sandbox="allow-scripts allow-same-origin allow-forms"`, `data-testid="mcp-app-iframe"`, `title="Interactive MCP application"`.
5. **It writes the sandbox proxy page** into the outer iframe's `srcdoc`, built by `buildSandboxHTML(resource._meta?.ui?.csp?.resourceDomains)`.
6. **It creates the bridge** with a `null` client: `new AppBridge(null, {name: "CopilotKit MCP Apps Host", version: "1.0.0"}, {openLinks: {}, logging: {}, message: {text: {}}}, {hostContext: {theme: "light", platform: "web"}})`.
7. **It sends the HTML only.** On `ui/notifications/sandbox-proxy-ready` it calls `sendSandboxResourceReady({html})`, with no `csp`, no `permissions` and no `sandbox` value.
8. **The proxy page creates the inner iframe** with `sandbox="allow-scripts allow-same-origin allow-forms"` and sets its `srcdoc` to the app's HTML. It would replace that sandbox with a `sandbox` string in `sandbox-resource-ready`, if the host sent one.
9. **The proxy relays messages** in both directions with `postMessage(data, "*")`. It tells the two sides apart by `event.source` only and never checks an origin.
10. **It connects** a `PostMessageTransport` to the outer iframe's window. On `ui/notifications/initialized` it sends the buffered tool input and tool result.

After mounting:

- When `content.toolInput` or `content.result` changes, it sends them to the app again.
- When the agent, `resourceUri`, `serverHash` or `serverId` changes, it tears down and builds a new iframe.

## Sandbox and CSP

The proxy page's CSP is a `<meta>` tag built by `buildSandboxHTML`:[^copilotkit-mcp-apps-renderer-1-71-2]

| Directive | Value |
|---|---|
| `default-src` | `'self'` |
| `script-src` | `'self' 'wasm-unsafe-eval' 'unsafe-inline' 'unsafe-eval' blob: data: http://localhost:* https://localhost:*` plus `resourceDomains` |
| `style-src` | `* blob: data: 'unsafe-inline'` |
| `img-src` | `* data: blob: 'unsafe-inline'` |
| `font-src`, `media-src` | `* blob: data:` |
| `connect-src` | `*` |
| `frame-src` | `* blob: data: http://localhost:* https://localhost:*` plus `resourceDomains` |
| `base-uri` | `'self'` |

`connectDomains`, `frameDomains` and `baseUriDomains` from the resource's `_meta.ui.csp` are not used. `connect-src *` lets the app fetch any host. Compare the spec's rules in [CSP and permissions](/spec/csp-and-permissions.md).

### Why this sandbox gives no isolation

- A `srcdoc` frame with `allow-same-origin` takes the origin of the document that embeds it. Both frames here are `srcdoc` with `allow-same-origin`, so the app's HTML runs on the host page's origin.
- With `allow-scripts` beside `allow-same-origin`, a frame can remove its own sandbox.
- So the app can read the host page's DOM and storage, including any sign-in tokens kept there.

A `srcdoc` frame also inherits the page's own CSP. A page whose `script-src` forbids inline script stops the proxy page's inline script, so the built-in renderer draws nothing there. A dev server that sends no page policy does not block it, so the failure may show only in production.

## Bridge handlers: wired and not wired

| App → host | 1.71.2 behaviour |
|---|---|
| `ui/message` | **wired**, through its own permissive schema instead of `onmessage`. It accepts `role` and `followUp`, top-level or under `_meta.copilotkit`; `role` is any string, so an app can speak as `"assistant"`. It joins the text blocks and adds them as one message to the agent. It queues a run of that agent when `followUp` is true, or when `followUp` is absent and the role is `user`. The run is dropped if the agent's thread changed meanwhile. |
| `ui/open-link` | **wired.** It refuses an unparseable URL and the schemes `javascript:`, `data:`, `vbscript:`, `blob:` and `file:`, and opens anything else with `noopener,noreferrer`. There is no host allowlist. |
| `tools/call` | **wired**, as a proxied request, for any tool name. The host does not check visibility. |
| `ui/notifications/size-changed` | **wired.** The height sets the iframe height; the width becomes `min-width: min(<width>px, 100%)`. |
| `ui/notifications/initialized` | **wired.** |
| `notifications/message` (logging) | **wired**, to `console.log`. |
| `resources/read`, `resources/list`, `resources/templates/list`, `prompts/list` | not wired |
| `ui/update-model-context` | not wired |
| `ui/request-display-mode` | not wired; the app stays inline |
| `ui/download-file`, `sampling/createMessage` | not wired |
| `ui/notifications/request-teardown` | not wired |

| Host → app | 1.71.2 behaviour |
|---|---|
| `ui/notifications/tool-input`, `tool-result` | sent, buffered until the app is initialized |
| `ui/notifications/tool-input-partial` | never sent |
| `ui/notifications/tool-cancelled` | never sent |
| `ui/notifications/host-context-changed` | never sent; the theme stays `"light"` |
| `ui/resource-teardown` | never sent; teardown only closes the bridge |

The capabilities object it gives `AppBridge` names `openLinks`, `logging` and `message`. It does not name `serverTools` or `serverResources`, although it answers `tools/call`.[^copilotkit-mcp-apps-renderer-1-71-2] An app that checks the host's capabilities may decide it cannot call tools. The method, handler and capability names are those of ext-apps 1.7.5.[^ext-apps-1-7-5]

`ui/message` adds its text to the agent the renderer was given. If the transcript shows a different agent's messages, the person does not see it.

## Styling

All styling is inline:[^copilotkit-react-core-1-71-2]

- Loading: the text "Loading..." in `#666`, with no skeleton.
- Error: "Error: <message>" in red.
- `prefersBorder: true`: radius 8 px, background `#f9f9f9`, border `1px solid #e0e0e0`.

There are no design tokens and no dark mode. The app sees a light theme whatever the page shows.

## What this means for a host

| Built-in behaviour | Effect |
|---|---|
| uses the resolved agent, often `default` | may have no token and the wrong thread |
| proxies through the agent | needs an endpoint that understands proxied requests; otherwise no `result` comes back ([proxied requests](/ag-ui/proxied-requests.md)) |
| `srcdoc` with `allow-scripts allow-same-origin` | the app runs on the page's origin; a strict page CSP blocks it |
| `connect-src *`, `postMessage("*")` | the app can send what it reads to any host |
| any `role` in `ui/message` | app text could appear as the assistant's words |
| no visibility check on `tools/call` | where a middleware answers, an app could call model-only and write tools |
| no update-model-context, display-mode, teardown or read-resource handlers | apps cannot use those features |
| inline hex styles, light theme only | off-brand, wrong in dark mode |

A host that needs more can register its own renderer on ext-apps `AppBridge` 1.7.5, constructed with a `null` client as CopilotKit does, and run the app on a sandbox origin of its own.[^ext-apps-1-7-5] See [overriding the renderer](/copilotkit/overriding-the-renderer.md) and [security model](/spec/security-model.md).

## Related

- [Overriding the renderer](/copilotkit/overriding-the-renderer.md)
- [Proxied MCP requests](/ag-ui/proxied-requests.md)
- [Playbook: blank iframe](/playbooks/blank-iframe.md)
- [Playbook: theme mismatch](/playbooks/theme-mismatch.md)
- [Security model](/spec/security-model.md)

[^copilotkit-mcp-apps-renderer-1-71-2]: `@copilotkit/mcp-apps-renderer` 1.71.2 — `dist/session.mjs` (`bindMcpApp`, `CopilotKitUiMessageSchema`, the `AppBridge` constructor call), `dist/sandbox.mjs` (`buildSandboxHTML`), `dist/constants.mjs` (`MCP_OPEN_LINK_BLOCKED_SCHEMES`), `dist/follow-up.mjs` (`ɵrunMcpFollowUp`). https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^copilotkit-react-core-1-71-2]: `@copilotkit/react-core` 1.71.2 — `src/v2/components/MCPAppsActivityRenderer.tsx`, `src/v2/hooks/use-render-activity-message.tsx` and `src/v2/providers/CopilotKitProvider.tsx` (`builtInActivityRenderers`) in the package's source map. https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app-bridge.d.ts` (`AppBridge` handlers and senders, `sendSandboxResourceReady`, `teardownResource`) and `dist/src/spec.types.d.ts` (`McpUiHostCapabilities`, the `ui/*` method names). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
