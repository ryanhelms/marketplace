---
type: Specification
title: View-to-host requests and notifications
description: The messages a view sends to its host — tool calls, resource reads, chat messages, model context updates, links, display mode, size and logs — and what the host must do with each.
tags: [mcp-apps, spec, json-rpc, ui-message, update-model-context, open-link, tools-call]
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
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
  - id: mcp-sdk-1-30-0
    resource: https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
    title: "@modelcontextprotocol/sdk 1.30.0"
---

# View-to-host requests and notifications

**The 2026-01-26 text gives a view eleven messages to send.** Four are standard MCP messages, two are the handshake, four are new `ui/` requests, and one is the size notification.[^mcp-apps-spec-2026-01-26] The host may refuse any of them. The specification's examples answer a refusal with JSON-RPC error code `-32000`, marked "Implementation-defined".[^mcp-apps-spec-2026-01-26]

## Summary

| Method | Kind | SDK call (1.7.5 `App`) | Host handler (1.7.5 `AppBridge`) |
|---|---|---|---|
| `ui/initialize` | request | `connect()` | built in |
| `ui/notifications/initialized` | notification | `connect()` | `oninitialized` |
| `tools/call` | request | `callServerTool({ name, arguments })` | `oncalltool` |
| `resources/read` | request | `readServerResource({ uri })` | `onreadresource` |
| `notifications/message` | notification | `sendLog({ level, data, logger })` | `onloggingmessage` |
| `ping` | request | no dedicated method | built in; optional `onping` callback |
| `ui/open-link` | request | `openLink({ url })` | `onopenlink` |
| `ui/message` | request | `sendMessage({ role, content })` | `onmessage` |
| `ui/update-model-context` | request | `updateModelContext({ content, structuredContent })` | `onupdatemodelcontext` |
| `ui/request-display-mode` | request | `requestDisplayMode({ mode })` | `onrequestdisplaymode` (built-in default answers the current mode) |
| `ui/notifications/size-changed` | notification | automatic, or `sendSizeChanged()` | `onsizechange` |

The method names come from the specification; the SDK names come from 1.7.5.[^mcp-apps-spec-2026-01-26][^ext-apps-1-7-5]

## `tools/call` and `resources/read`

The view calls tools on **its own server**, through the host. The host forwards the call and returns the standard result.[^mcp-apps-spec-2026-01-26] The host MUST reject a view's `tools/call` for a tool whose `visibility` lacks `"app"`, and cross-server calls to app-only tools are always blocked.[^mcp-apps-spec-2026-01-26] See [Visibility](/spec/visibility.md).

In 1.7.5, `callServerTool` throws on transport failure and on host rejection, but returns a tool's own failure as `isError: true`. Check `result.isError` every time.[^ext-apps-1-7-5]

## `ui/open-link`

- **Params:** `{ url: string }`.
- **Result:** `{}` on success; a JSON-RPC error if denied or failed.[^mcp-apps-spec-2026-01-26]
- **Host:** SHOULD open the URL in the user's default browser or a new tab.[^mcp-apps-spec-2026-01-26]
- A web host that opens the tab with `noopener` gets `null` back from `window.open` even when the tab opened, so it must not answer the view with an error for that. See [opening a link fails](/playbooks/open-link-fails.md).

## `ui/message`: put a message into the chat

- **Params:** `role: "user"` and the content. `"user"` is the only role in both the specification and 1.7.5.[^mcp-apps-spec-2026-01-26][^ext-apps-1-7-5]
- **Result:** `{}` on success.
- **Host:** SHOULD add the message to the conversation, preserving the role. MAY ask the user for consent.[^mcp-apps-spec-2026-01-26]

A `ui/message` leads to a follow-up from the model.[^mcp-apps-spec-2026-01-26] Use it for an explicit user action, such as "Draft a reply for this RFI". Do not use it to report state; that is what `ui/update-model-context` is for.

## `ui/update-model-context`: tell the model what the user sees

- **Params:** `content?: ContentBlock[]` and/or `structuredContent?: Record<string, unknown>`.
- **Result:** `{}` on success.[^mcp-apps-spec-2026-01-26]

Each request overwrites the view's previous context. Unlike `ui/message`, it does not trigger a follow-up.[^mcp-apps-spec-2026-01-26][^ext-apps-1-7-5] The host:[^mcp-apps-spec-2026-01-26]

- SHOULD give the context to the model in future turns;
- MAY wait until the next user message, including a `ui/message`;
- SHOULD send only the last update if several arrive before that message;
- MAY drop identical updates, and MAY show updates to the user.

The 1.7.5 Patterns guide adds two habits: structure the content with YAML frontmatter, and for a large payload call `updateModelContext` first, then `sendMessage` with a short prompt.[^ext-apps-patterns-1-7-5] See [Model context updates](/techniques/model-context-updates.md).

## `ui/request-display-mode`

Params `{ mode }`; the result `{ mode }` is the mode actually set. Rules are in [Display modes](/spec/display-modes.md).[^mcp-apps-spec-2026-01-26]

## `ui/notifications/size-changed`

Params `{ width, height }` in pixels. The view SHOULD send it when its rendered body size changes. When a container dimension is flexible, the host MUST listen and resize the iframe.[^mcp-apps-spec-2026-01-26] The 1.7.5 `App` sends it from a `ResizeObserver` when `autoResize` is on, and the automatic notifications always carry both numbers.[^ext-apps-repo]

## `notifications/message`

A log line for debugging or telemetry. It is not added to the conversation.[^mcp-apps-spec-2026-01-26]

## Messages 1.7.5 adds beyond the 2026-01-26 text

The installed SDK types and sends these. The stable text does not define them. The draft defines the first three.[^ext-apps-1-7-5][^mcp-apps-spec-draft]

| Method | SDK call | Related host capability |
|---|---|---|
| `ui/download-file` (`contents: (EmbeddedResource \| ResourceLink)[]`) | `downloadFile()` | `hostCapabilities.downloadFile` |
| `ui/notifications/request-teardown` | `requestTeardown()` | none |
| `sampling/createMessage` | `createSamplingMessage()` | `hostCapabilities.sampling` |
| `resources/list` | `listServerResources()` | `hostCapabilities.serverResources` |

- The draft says a view MUST check `hostCapabilities.sampling` before sending `sampling/createMessage`.[^mcp-apps-spec-draft] The 1.7.5 `App` checks it only when constructed with `enforceStrictCapabilities: true`; by default it sends without checking.[^ext-apps-repo][^mcp-sdk-1-30-0]
- For `ui/download-file`, the 1.7.5 doc says the host SHOULD show a confirmation dialog first.[^ext-apps-1-7-5]
- A host that does not implement a method should answer with a JSON-RPC error, not stay silent.

## Where 1.7.5 and the 2026-01-26 text disagree

| Item | 2026-01-26 text | 1.7.5 package |
|---|---|---|
| `ui/message` `content` | one object: `{ type: "text", text }` | an array: `ContentBlock[]` |
| `ui/open-link` and `ui/message` results | `{}`, or a JSON-RPC error | may also be `{ isError: true }` with no error |
| `size-changed` `width` / `height` | both required | both optional |

Both directions matter:[^mcp-apps-spec-2026-01-26][^ext-apps-repo][^mcp-sdk-1-30-0]

- A 1.7.5 view sends the array form. A host built only to the stable text may reject it.
- A view built to the stable text sends one object. A 1.7.5 `AppBridge` validates `ui/message` against `McpUiMessageRequestSchema` before `onmessage` runs, so it answers the single object with a JSON-RPC error and your handler never sees it.
- A host that accepts both forms has to handle the single object outside that schema check.

The draft still shows the single object.[^mcp-apps-spec-draft] The full list of differences is in the [overview](/spec/overview.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Standard MCP Messages", "MCP Apps Specific Messages" (Requests (View → Host), `ui/notifications/size-changed`), "Container Dimensions" (Host Behavior), "Resource Discovery" (Visibility). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-apps-spec-draft]: MCP Apps specification, draft — "Standard MCP Messages" (Sampling), "Requests (View → Host)" (`ui/download-file`, the `ui/message` example), "Notifications (View → Host)" (`ui/notifications/request-teardown`). https://github.com/modelcontextprotocol/ext-apps/blob/07cda2513b0b691ac261ac69c856062c9afb2824/specification/draft/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app.d.ts` (`App` methods, `callServerTool` error note), `dist/src/app-bridge.d.ts` (`on*` handlers, `onping`, default `onrequestdisplaymode`), `dist/src/spec.types.d.ts` (`McpUiMessageRequest`, `McpUiOpenLinkResult`, `McpUiMessageResult`, `McpUiUpdateModelContextRequest`, `McpUiSizeChangedNotification`, `McpUiDownloadFileRequest`, `McpUiHostCapabilities`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/app.ts` (`setupSizeChangedNotifications`, `connect`, `assertCapabilityForMethod`), `src/app-bridge.ts` (the `onmessage` setter registers `McpUiMessageRequestSchema`), `src/generated/schema.ts` (`McpUiMessageRequestSchema`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps Patterns guide at v1.7.5 — "Passing contextual information from the App to the model", "Sending large follow-up messages". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
[^mcp-sdk-1-30-0]: `@modelcontextprotocol/sdk` 1.30.0 — `dist/esm/shared/protocol.js` (`Protocol.request` calls `assertCapabilityForMethod` only when `enforceStrictCapabilities` is true; `Protocol.setRequestHandler` parses the request with its schema before calling the handler, and a parse failure becomes an error response). https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
