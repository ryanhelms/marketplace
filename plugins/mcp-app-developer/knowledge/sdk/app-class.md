---
type: SDK Reference
title: App class (@modelcontextprotocol/ext-apps)
description: App is the view-side class that runs the ui/initialize handshake, receives tool input and results, and sends tool calls, messages and context updates to the host.
tags: [mcp-apps, sdk, app, view, typescript]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:55:49Z"
stale_after: "2027-01-26T22:55:49Z"
sources:
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: mcp-sdk-1-30-0
    resource: https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
    title: "@modelcontextprotocol/sdk 1.30.0"
---

# App class

**`App` is the view's side of the connection.** Create it, add listeners, call `connect()`, then make requests. Import it from `@modelcontextprotocol/ext-apps`. It works with any UI framework or none.[^ext-apps-repo]

## Import paths (1.7.5)

| Path | Use |
|---|---|
| `@modelcontextprotocol/ext-apps` | With a bundler. Imports `@modelcontextprotocol/sdk` and `zod/v4` at runtime. |
| `@modelcontextprotocol/ext-apps/app-with-deps` | The same API with its dependencies bundled in (about 330 KB); no imports of its own. |

Both use the types in `dist/src/app.d.ts`.[^ext-apps-1-7-5]

## Constructor

```ts
new App(appInfo: Implementation, capabilities?: McpUiAppCapabilities, options?: AppOptions)
```

`capabilities` defaults to `{}`. `options` defaults to `{ autoResize: true }`, **and only when you pass no options at all.** If you pass an options object, every field you leave out is unset. So `new App(info, caps, { strict: true })` turns auto-resize off.[^ext-apps-repo]

| `AppOptions` field | When unset | Effect |
|---|---|---|
| `autoResize` | off (on only through the default options object) | After the handshake, watches `document.documentElement` and `document.body` with `ResizeObserver` and sends `ui/notifications/size-changed` |
| `strict` | `false` | Throws instead of warning when a host-bound method runs before the handshake, or when the first listener for a one-shot event is added after it |
| `allowUnsafeEval` | `false` | Unless `true`, the constructor calls `z.config({ jitless: true })` so zod parses without CSP `unsafe-eval` |

`AppOptions` also takes the base SDK's `ProtocolOptions`.[^ext-apps-repo]

## Receiving from the host

| Event (`addEventListener`) | Setter | Fires on | Notes |
|---|---|---|---|
| `toolinput` | `ontoolinput` | `ui/notifications/tool-input` | One-shot |
| `toolinputpartial` | `ontoolinputpartial` | `ui/notifications/tool-input-partial` | Treated as one-shot; may fire several times |
| `toolresult` | `ontoolresult` | `ui/notifications/tool-result` | One-shot |
| `toolcancelled` | `ontoolcancelled` | `ui/notifications/tool-cancelled` | One-shot |
| `hostcontextchanged` | `onhostcontextchanged` | `ui/notifications/host-context-changed` | The params are merged into `getHostContext()` first |
| — | `onteardown` | `ui/resource-teardown` request | May be async; its result is the reply |
| — | `oncalltool`, `onlisttools` | the host calling the view's own tools | Needs the `tools` capability |

**In 1.7.5 the five event setters (`ontoolinput` to `onhostcontextchanged`) are deprecated.** Use `addEventListener(event, fn)`, which adds a listener and pairs with `removeEventListener`. Assigning a setter replaces the previous handler.[^ext-apps-repo]

## Sending to the host

| Method | Message | Returns |
|---|---|---|
| `connect(transport?, options?)` | `ui/initialize`, then `ui/notifications/initialized` | Defaults to `new PostMessageTransport(window.parent, window.parent)`. Throws if already connected; closes itself if the handshake fails |
| `callServerTool({ name, arguments })` | `tools/call` | `CallToolResult`; a tool error comes back as `isError: true` |
| `readServerResource({ uri })` | `resources/read` | `ReadResourceResult` |
| `listServerResources(params?)` | `resources/list` | `ListResourcesResult` |
| `sendMessage({ role: "user", content })` | `ui/message` | `{ isError? }`; `content` is an array of content blocks |
| `updateModelContext({ content?, structuredContent? })` | `ui/update-model-context` | empty result |
| `openLink({ url })` | `ui/open-link` | `{ isError? }` |
| `requestDisplayMode({ mode })` | `ui/request-display-mode` | `{ mode }`, the mode the host actually set |
| `downloadFile({ contents })` | `ui/download-file` | `{ isError? }` |
| `requestTeardown()` | `ui/notifications/request-teardown` | sent, no reply |
| `sendLog({ level, data, logger? })` | `notifications/message` | sent, no reply |
| `createSamplingMessage(params)` | `sampling/createMessage` | Checks the host's `sampling` capability only if the `App` has `enforceStrictCapabilities: true`; otherwise it sends anyway[^mcp-sdk-1-30-0] |
| `sendSizeChanged({ width?, height? })` | `ui/notifications/size-changed` | sent, no reply |
| `setupSizeChangedNotifications()` | — | Starts auto-resize by hand; returns a function that stops it |
| `getHostCapabilities()`, `getHostVersion()`, `getHostContext()` | — | `undefined` until `connect()` resolves |

`sendOpenLink` is a deprecated alias of `openLink`. App-provided tools use `registerTool()` and `sendToolListChanged()`; `registerTool()` before `connect()` also declares the `tools` capability.[^ext-apps-repo] Which of these the 2026-01-26 text defines is in [View-to-host requests](/spec/view-to-host-requests.md).

**A host may accept fewer.** Read the host's capabilities before you rely on a request. See [Capability negotiation](/spec/capability-negotiation.md).

## Minimal view

```ts
import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
  type McpUiHostContext,
} from "@modelcontextprotocol/ext-apps";

type Rfi = { id: string; subject: string; daysOpen: number };
type RfiPage = { projectId: string; rows: Rfi[]; next?: string };

const app = new App(
  { name: "rfi-aging", version: "1.0.0" },
  { availableDisplayModes: ["inline"] },
  // Name autoResize: passing any options object replaces the { autoResize: true } default.
  { autoResize: true, strict: true },
);

function applyHost(ctx: McpUiHostContext | undefined): void {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx?.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

let current: RfiPage | undefined;

// 1. Listeners before connect(): the first result may arrive straight after the handshake.
app.addEventListener("toolresult", (result) => {
  if (result.isError) return showError("The RFI list could not be loaded.");
  current = result.structuredContent as RfiPage;
  render(current);
});
app.addEventListener("toolcancelled", () => showError("The request was cancelled."));
app.addEventListener("hostcontextchanged", () => applyHost(app.getHostContext()));
app.onteardown = async () => ({});

// 2. Connect, then 3. make requests.
async function main(): Promise<void> {
  await app.connect();
  applyHost(app.getHostContext());
}

export async function loadMore(): Promise<void> {
  if (!current?.next) return;
  const result = await app.callServerTool({
    name: "rfi_aging_page",
    arguments: { projectId: current.projectId, cursor: current.next },
  });
  if (result.isError) return showError("More RFIs could not be loaded.");
  const page = result.structuredContent as RfiPage;
  current = { ...page, rows: [...current.rows, ...page.rows] };
  render(current);
}

declare function render(page: RfiPage): void;
declare function showError(message: string): void;
void main();
```

This snippet was type-checked with TypeScript 5.9.3 (`strict`, `skipLibCheck`) against `@modelcontextprotocol/ext-apps` 1.7.5 and `@modelcontextprotocol/sdk` 1.30.0, in an empty directory. The style helpers it uses are described in [React hooks](/sdk/react-hooks.md), which wrap them.

## Gotchas

- **Listeners before `connect()`.** `toolinput`, `toolinputpartial`, `toolresult` and `toolcancelled` are one-shot. 1.7.5 warns, or throws under `strict`, when the first listener for one of them is added after the handshake, because the host may already have sent it. Later re-registrations are not flagged.[^ext-apps-repo] The v1.7.5 quickstart sets `ontoolresult` before it calls `app.connect()`.[^ext-apps-repo]
- **Requests after `connect()`.** Calling `callServerTool`, `sendMessage` or another host-bound method before the handshake warns, or throws under `strict`. The source says early calls can leave the iframe permanently hidden on strict hosts.[^ext-apps-repo]
- **A non-standard host context fails the handshake.** 1.7.5 validates the `ui/initialize` result. A `styles.variables` name outside the standard list, or an `availableDisplayModes` value other than `inline`, `fullscreen` or `pip`, rejects the whole result, and `connect()` throws. An unknown top-level key is accepted.[^ext-apps-1-7-5]
- **`callServerTool` takes an object.** Passing a string throws, with a hint showing the object form.[^ext-apps-repo]
- **Two kinds of failure.** A transport failure or a host rejection throws. A tool failure returns `isError: true`. Handle both.[^ext-apps-repo]
- **`callServerTool` waits up to the SDK's request timeout.** That is 60 seconds by default in SDK 1.30.0.[^mcp-sdk-1-30-0] `callServerTool` also sets `resetTimeoutOnProgress: true`, so progress from the host extends the wait. Pass `{ timeout }` as the second argument to change it.[^ext-apps-repo] Pass a longer timeout for a call that may wait on the person, such as a write the host asks them to confirm.
- **`ui/message` content differs from the spec.** In 1.7.5 `content` is an array of content blocks and denial comes back as `isError`. The 2026-01-26 text shows one content object and a JSON-RPC error.[^ext-apps-1-7-5][^mcp-apps-spec-2026-01-26]
- **`jitless` is set through zod's config.** The constructor sets it through `z.config()` on `zod/v4`, not on the `App` alone.[^ext-apps-repo] The source calls the default JIT path the faster one.[^ext-apps-repo]
- **Each call goes through the host.** The host relays `tools/call` and `resources/read` to the server, so each is a round trip.[^ext-apps-repo]
- **State across remounts.** The v1.7.5 Patterns guide keys `localStorage` on a `viewUUID` that the server returns in `CallToolResult._meta.viewUUID`, and keeps state that represents the person's effort on the server through app-only tools.[^ext-apps-patterns-1-7-5] If the host gives the view's document an opaque origin, `localStorage` is not available, so only the server-side route works. See [No refetch on remount](/techniques/no-refetch-on-remount.md).

[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app.d.ts` and `dist/src/spec.types.d.ts` (`McpUiMessageRequest`, `McpUiMessageResult`), `McpUiInitializeResultSchema` (checked by parsing sample results with the installed package), `dist/src/app.js` and `dist/src/app-with-deps.js` (runtime imports, size), `package.json` (`exports`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/app.ts` (`App` constructor and default options, `assertCapabilityForMethod`, `AppOptions`, `ONE_SHOT_EVENTS` and `_assertHandlerTiming`, `_assertInitialized`, the deprecated setters, `callServerTool`, `connect`, `setupSizeChangedNotifications`, `registerTool`), `src/react/index.tsx` (framework-agnostic core), `docs/quickstart.md` ("Build the View"). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps Patterns guide at v1.7.5 — "Persisting view state". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "MCP Apps Specific Messages", "Requests (View → Host)", `ui/message`. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-sdk-1-30-0]: `@modelcontextprotocol/sdk` 1.30.0 — `dist/esm/shared/protocol.js` (`DEFAULT_REQUEST_TIMEOUT_MSEC`; `request` calls `assertCapabilityForMethod` only when `enforceStrictCapabilities` is `true`). https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
