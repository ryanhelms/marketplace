---
type: SDK Reference
title: App bridge (@modelcontextprotocol/ext-apps/app-bridge)
description: AppBridge is the host-side class for one view. It answers the handshake, pushes tool input and results, relays the view's requests, and tears the view down, while visibility checks, the frames, CSP and origin checks stay with the host.
tags: [mcp-apps, sdk, app-bridge, host, typescript]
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
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: mcp-sdk-1-30-0
    resource: https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
    title: "@modelcontextprotocol/sdk 1.30.0"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# App bridge

**`AppBridge` is one view's connection on the host side.** Create one per rendered view, wire its handlers, connect it to the frame's window, wait for `initialized`, then push the tool input and the result.[^ext-apps-repo] It does the protocol work. **It does not check visibility, build a frame, apply CSP or check message origins: the host does those.**[^ext-apps-repo]

**Construct it with a `null` client and wire every handler by hand.** With a client, 1.7.5 forwards the view's requests to the server on `connect()` with no visibility check. CopilotKit 1.71.2 also passes `null`.[^copilotkit-mcp-apps-renderer-1-71-2]

The v1.7.5 repository ships no supported host, only `examples/basic-host`. It points to the MCP-UI client SDK for a fuller host framework.[^ext-apps-repo] For a host built on CopilotKit, see [the built-in renderer](/copilotkit/builtin-mcp-apps-renderer.md).

## Constructor

```ts
new AppBridge(
  client: Client | null,           // an MCP client already connected to the view's server, or null
  hostInfo: Implementation,        // { name, version }
  capabilities: McpUiHostCapabilities,
  options?: HostOptions,           // ProtocolOptions & { hostContext?: McpUiHostContext }
)
```

**What `connect(transport)` does with a client.** It throws "Client server capabilities not available" unless the client has finished initializing. Then, for each capability the server has, it installs a forwarder: `oncalltool` (`tools/call`), `onlistresources`, `onlistresourcetemplates`, `onreadresource` and `onlistprompts`. It also sets the client's own handlers for the matching `list_changed` notifications, replacing any you had. Each forwarder is assigned through the setter, so it **replaces a handler you set before `connect()`** and logs that it did.[^ext-apps-repo]

**With `null`, `connect()` installs nothing.** You register each handler you support.[^ext-apps-repo]

## Members (1.7.5)

**Handlers for messages from the view**

| Setter | Event (`addEventListener`) | Message |
|---|---|---|
| `oninitialized` | `initialized` | `ui/notifications/initialized` |
| `onsandboxready` | `sandboxready` | `ui/notifications/sandbox-proxy-ready` |
| `onsizechange` | `sizechange` | `ui/notifications/size-changed` |
| `onrequestteardown` | `requestteardown` | `ui/notifications/request-teardown` |
| `onloggingmessage` | `loggingmessage` | `notifications/message` |
| `oncalltool` | — | `tools/call` |
| `onreadresource`, `onlistresources`, `onlistresourcetemplates`, `onlistprompts` | — | resource and prompt requests |
| `onmessage` | — | `ui/message` |
| `onupdatemodelcontext` | — | `ui/update-model-context` |
| `onopenlink` | — | `ui/open-link` |
| `onrequestdisplaymode` | — | `ui/request-display-mode`; by default answers with the current `displayMode`, or `"inline"` |
| `ondownloadfile` | — | `ui/download-file` |
| `oncreatesamplingmessage` (setter only) | — | `sampling/createMessage` |
| `onping` (plain property) | — | `ping`; answered automatically either way |

The five notification setters in the first rows are deprecated in 1.7.5 in favour of `addEventListener`.[^ext-apps-repo]

**Senders to the view**

| Method | Message |
|---|---|
| `sendSandboxResourceReady({ html, sandbox?, csp?, permissions? })` | `ui/notifications/sandbox-resource-ready` (marked internal, for web hosts with a sandbox proxy) |
| `sendToolInputPartial({ arguments? })` | `ui/notifications/tool-input-partial` |
| `sendToolInput({ arguments? })` | `ui/notifications/tool-input` |
| `sendToolResult(result)` | `ui/notifications/tool-result` |
| `sendToolCancelled({ reason? })` | `ui/notifications/tool-cancelled` |
| `setHostContext(ctx)` | `ui/notifications/host-context-changed` with only the changed fields; `ctx` replaces the stored context |
| `sendHostContextChange(partial)` | the same, without comparing |
| `teardownResource({})` | `ui/resource-teardown`; resolves when the view answers |
| `callTool(params)`, `listTools(params)` | the view's own tools |
| `sendToolListChanged()`, `sendResourceListChanged()`, `sendPromptListChanged()` | list-changed notifications |

**Getters and helpers:** `getAppCapabilities()`, `getAppVersion()` and `getCapabilities()`. Module functions: `getToolUiResourceUri(tool)`, `isToolVisibilityAppOnly(tool)`, `isToolVisibilityModelOnly(tool)` and `buildAllowAttribute(permissions)`. Also exported: `SUPPORTED_PROTOCOL_VERSIONS`, `PostMessageTransport`, `RESOURCE_MIME_TYPE` and `RESOURCE_URI_META_KEY`. `sendResourceTeardown` is a deprecated alias of `teardownResource`.[^ext-apps-1-7-5]

## Minimal host wiring

```ts
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  JSONRPCMessageSchema,
  type CallToolRequest,
  type CallToolResult,
  type JSONRPCMessage,
  type ReadResourceResult,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import {
  AppBridge,
  RESOURCE_MIME_TYPE,
  getToolUiResourceUri,
  type McpUiHostContext,
  type McpUiResourceMeta,
  type McpUiToolMeta,
} from "@modelcontextprotocol/ext-apps/app-bridge";

/** Like PostMessageTransport, but posts to one named origin and accepts only that origin. */
class OriginTransport implements Transport {
  onmessage?: (message: JSONRPCMessage) => void;
  onerror?: (error: Error) => void;
  onclose?: () => void;
  constructor(private readonly target: Window, private readonly origin: string) {}
  private readonly listener = (event: MessageEvent): void => {
    if (event.source !== this.target || event.origin !== this.origin) return;
    const parsed = JSONRPCMessageSchema.safeParse(event.data);
    if (parsed.success) this.onmessage?.(parsed.data);
  };
  async start(): Promise<void> {
    window.addEventListener("message", this.listener);
  }
  async send(message: JSONRPCMessage): Promise<void> {
    this.target.postMessage(message, this.origin);
  }
  async close(): Promise<void> {
    window.removeEventListener("message", this.listener);
    this.onclose?.();
  }
}

/** The host's own route to the view's server; it runs every check the host needs. */
export interface Gateway {
  readResource(uri: string): Promise<ReadResourceResult>;
  callTool(params: CallToolRequest["params"]): Promise<CallToolResult>;
}

/** May the view call this tool? A listed visibility decides; otherwise only a read-only tool. */
function viewMayCall(tool: Tool | undefined): boolean {
  if (!tool) return false;
  const visibility = (tool._meta?.ui as McpUiToolMeta | undefined)?.visibility;
  if (visibility) return visibility.includes("app");
  return tool.annotations?.readOnlyHint === true; // stricter than the spec default of ["model", "app"]
}

/** `frame` already shows the sandbox proxy page, loaded by src from `sandboxOrigin`. */
export async function mountView(opts: {
  gateway: Gateway;
  tool: Tool;
  tools: Tool[]; // the server's tools/list, read now
  args: Record<string, unknown>;
  result: Promise<CallToolResult>; // the host's own tools/call for this view
  frame: HTMLIFrameElement;
  sandboxOrigin: string;
  hostContext: McpUiHostContext;
}): Promise<AppBridge | undefined> {
  const { gateway, tool, tools, args, result, frame, sandboxOrigin, hostContext } = opts;
  const uri = getToolUiResourceUri(tool); // throws on a URI that is not ui://
  if (!uri) return undefined; // a text-only tool

  const read = await gateway.readResource(uri);
  const item = read.contents[0];
  if (!item || item.mimeType !== RESOURCE_MIME_TYPE || !("text" in item)) {
    throw new Error(`Not an MCP App resource: ${uri}`);
  }
  const ui = (item._meta?.ui ?? {}) as McpUiResourceMeta;
  const byName = new Map(tools.map((t) => [t.name, t]));

  // null client: connect() installs no forwarders, so nothing reaches the server unchecked.
  const bridge = new AppBridge(
    null,
    { name: "example-host", version: "1.0.0" },
    { openLinks: {}, serverTools: {}, serverResources: {} },
    { hostContext: { ...hostContext, toolInfo: { tool } } },
  );

  bridge.oncalltool = async (params) => {
    if (!viewMayCall(byName.get(params.name))) {
      throw new Error(`Tool "${params.name}" is not callable from this view`);
    }
    return gateway.callTool(params);
  };
  bridge.onreadresource = async ({ uri: wanted }) => gateway.readResource(wanted);

  // Web host: the proxy asks for the HTML, then relays everything else.
  bridge.addEventListener("sandboxready", () => {
    void bridge.sendSandboxResourceReady({ html: item.text, csp: ui.csp });
  });
  bridge.addEventListener("initialized", () => {
    void bridge.sendToolInput({ arguments: args });
    result.then(
      (r) => bridge.sendToolResult(r),
      (e: unknown) => bridge.sendToolCancelled({ reason: String(e) }),
    );
  });

  await bridge.connect(new OriginTransport(frame.contentWindow!, sandboxOrigin));
  return bridge;
}
```

Before removing the frame, `await bridge.teardownResource({})`, then `bridge.close()`.

`viewMayCall` is stricter than the specification: a listed visibility must include `"app"`, and a tool with no visibility is callable from a view only if it is read-only. The specification alone would allow any tool with no visibility. `permissions` are left out of `sendSandboxResourceReady`, so the view gets no browser permissions. The snippet type-checks with TypeScript 5.9.3 (`strict`, `skipLibCheck`) against `@modelcontextprotocol/ext-apps` 1.7.5 and `@modelcontextprotocol/sdk` 1.30.0, in an empty directory.

## Gotchas

- **Visibility is your job.** The `oncalltool` forwarder that `connect()` installs with a client passes every `tools/call` straight to the server.[^ext-apps-repo] The specification says the host MUST reject a view's call to a tool whose visibility lacks `"app"`.[^mcp-apps-spec-2026-01-26] See [Visibility](/spec/visibility.md).
- **The two visibility helpers are narrow.** `isToolVisibilityAppOnly` is true only for exactly `["app"]`, and `isToolVisibilityModelOnly` only for exactly `["model"]`. Both are false when visibility is omitted, and for `["model", "app"]`. So `!isToolVisibilityModelOnly(tool)` is not a safe "the view may call it" test: it is true for `[]`.[^ext-apps-repo]
- **`PostMessageTransport` posts to `"*"`.** It filters incoming messages by source window only, never by origin.[^ext-apps-repo] Use a transport that names the sandbox origin both ways, as the snippet does.
- **Wait for `initialized`.** The host MUST NOT send any request or notification to the view before the view's `initialized` notification.[^mcp-apps-spec-2026-01-26] 1.7.5 warns, and never throws, when the view sends a request before that notification.[^ext-apps-repo]
- **A second `ui/initialize` is answered.** 1.7.5 warns that the view may be mounting twice, for example under React Strict Mode, and replaces the stored app info.[^ext-apps-repo]
- **`setHostContext` reports changed keys only.** It compares the keys in the new context with the stored one. A key you drop is not reported to the view.[^ext-apps-repo]
- **The bridge creates no frame.** 1.7.5 has no member that builds a frame or a CSP. You render the sandbox proxy and build the policy from `ui.csp` ([CSP and permissions](/spec/csp-and-permissions.md)). `buildAllowAttribute` turns `permissions` into an `allow` attribute.[^ext-apps-repo] The basic-host example hard-codes its proxy at `http://localhost:8081/sandbox.html`.[^ext-apps-basic-host-1-7-5]
- **Forward with `client.request`, not `client.callTool`.** In SDK 1.30.0 `client.callTool()` returns a union that includes a legacy `{ toolResult }` shape, which is not a `CallToolResult`. The 1.7.5 forwarder calls `client.request({ method: "tools/call", params }, CallToolResultSchema, …)`.[^mcp-sdk-1-30-0][^ext-apps-repo]
- **`zod/v4` in the browser.** `app-bridge.js` imports `zod/v4` at runtime, and this entry point has no `-with-deps` build.[^ext-apps-1-7-5] Your bundler resolves it from the `zod` the importing package sees.
- **Send `tool-cancelled` on failure.** The host MUST send it when a tool call is cancelled for any reason. Otherwise the view waits for a result that never comes.[^mcp-apps-spec-2026-01-26]
- **`onmessage` sees only the 1.7.5 shape.** The bridge parses `ui/message` with `McpUiMessageRequestSchema` before `onmessage` runs. A request with one content object, as the 2026-01-26 text shows it, gets a JSON-RPC error and never reaches your handler.[^ext-apps-1-7-5][^mcp-sdk-1-30-0] A host that accepts both shapes has to turn a single object into a one-element array before the bridge parses the message, for example in its transport.
- **Send only standard style variables and display modes.** A 1.7.5 view rejects the whole `ui/initialize` result if `styles.variables` has a name outside the standard list, or `availableDisplayModes` has a value other than `inline`, `fullscreen` or `pip`, and its `connect()` fails. A `host-context-changed` notification with such a name is rejected too.[^ext-apps-1-7-5] Map your own design tokens onto the standard names only.
- **Treat `ui/message` as the person's input.** The specification lets the host ask for consent first.[^mcp-apps-spec-2026-01-26]

[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app-bridge.d.ts` (class, handlers, senders, helpers, exports), `McpUiMessageRequestSchema`, `McpUiInitializeResultSchema` and `McpUiHostContextChangedNotificationSchema` (checked by parsing sample messages with the installed package), `dist/src/app-bridge.js` (`zod/v4` import), `package.json` (`exports`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/app-bridge.ts` (constructor, `connect`, `onmessage`, the `replaceRequestHandler` wrapper, `_oninitialize`, `setHostContext`, the default `ui/request-display-mode` handler, `isToolVisibilityAppOnly`, `isToolVisibilityModelOnly`, `buildAllowAttribute`), `src/events.ts` (`warnIfRequestHandlerReplaced`), `src/message-transport.ts` (`PostMessageTransport.send`), `README.md` (host implementations). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-basic-host-1-7-5]: ext-apps basic-host at v1.7.5 — `src/implementation.ts` (`SANDBOX_PROXY_BASE_URL`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Sandbox proxy", "Resource Discovery" (Visibility), "Notifications (Host → View)" (`ui/notifications/tool-cancelled`), `ui/message` host behavior. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-sdk-1-30-0]: `@modelcontextprotocol/sdk` 1.30.0 — `dist/esm/client/index.d.ts` (`Client.callTool` return type), `dist/esm/shared/protocol.js` (`setRequestHandler` parses each request with its schema before the handler runs). https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
[^copilotkit-mcp-apps-renderer-1-71-2]: `@copilotkit/mcp-apps-renderer` 1.71.2 — `dist/session.mjs` (`new AppBridge(null, …)`). https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
