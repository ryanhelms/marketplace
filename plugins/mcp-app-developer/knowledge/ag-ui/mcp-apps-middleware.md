---
type: Integration Guide
title: The AG-UI MCP Apps middleware
description: "@ag-ui/mcp-apps-middleware 0.1.2 adds MCP servers' model-visible tools to an AG-UI agent, runs their calls itself, emits an mcp-apps activity for UI tools and answers proxied requests; it has limits a host should know before adopting it."
tags: [ag-ui, middleware, mcp-apps, structuredContent, serverHash, visibility]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
  - id: ag-ui-client-0-0-59
    resource: https://www.npmjs.com/package/@ag-ui/client/v/0.0.59
    title: "@ag-ui/client 0.0.59"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: copilotkit-mcp-apps-docs
    resource: https://docs.copilotkit.ai/generative-ui/mcp-apps
    title: "CopilotKit documentation: MCP Apps"
---

# The AG-UI MCP Apps middleware

**`@ag-ui/mcp-apps-middleware` turns MCP servers into tools of an AG-UI agent.** It lists each server's model-visible tools, adds them to the run, calls them itself when the model asks, and emits an `mcp-apps` activity for any tool that has a UI resource. It also answers the frontend's proxied MCP requests.[^ag-ui-mcp-apps-middleware]

A host can also emit the `mcp-apps` activity itself and keep only the middleware's activity *shape*, so CopilotKit's types still fit. The middleware's limits are [below](#limits-to-weigh-before-adopting-it).

This page describes version 0.1.2, npm `latest` on 2026-10-28, read from the published package and its source map.

## Configuration

```ts
import { MCPAppsMiddleware } from "@ag-ui/mcp-apps-middleware";

const agent = someAgUiAgent.use(
  new MCPAppsMiddleware({
    mcpServers: [
      { type: "http", url: "https://example.test/mcp", serverId: "example", headers: { Authorization: "Bearer …" } },
    ],
    discoveryFailureMode: "continue", // the default; "throw" stops the run before the agent is called
  }),
);
```

| Option | Meaning |
|---|---|
| `mcpServers[].type` | `"http"` (Streamable HTTP) or `"sse"` |
| `mcpServers[].url` | must be `http:` or `https:` with no user name or password in it |
| `mcpServers[].headers` | sent on every request to that server, for example a bearer token |
| `mcpServers[].serverId` | a stable name; required when two configs share one endpoint, and must be unique |
| `discoveryFailureMode` | `"continue"` skips a server it cannot list; `"throw"` fails the run |

The headers are fixed per server config. Nothing in the middleware chooses a credential per person or per request.[^ag-ui-mcp-apps-middleware]

## What it does on a normal run

1. **Lists tools, every run.** For each server it opens an MCP client connection, advertises the UI extension (`io.modelcontextprotocol/ui` with `mimeTypes: ["text/html;profile=mcp-app"]`), calls `tools/list`, and closes the session.
2. **Keeps model-visible tools.** A tool passes when `_meta.ui.visibility` is absent or includes `"model"`. It reads `_meta.ui.resourceUri`, and falls back to the legacy flat key `_meta["ui/resourceUri"]`.
3. **Adds them to the run.** Each tool becomes an AG-UI tool. A UI tool's description gets `[UI Resource: <uri>]` appended on a new line.
4. **Holds back `RUN_FINISHED`.** When the agent's stream ends, it finds assistant tool calls that have no tool result and name one of its MCP tools. A run that errored or ended in an interrupt is passed through unchanged.
5. **Calls each tool on its server**, with a fresh connection per call.
6. **Emits `TOOL_CALL_RESULT`** with the text described in the next section. A failed call gets `{"error": "..."}` as its content and no activity.
7. **Emits `ACTIVITY_SNAPSHOT`** for a tool that has a resource URI: `activityType: "mcp-apps"`, a random UUID as `messageId`, `replace: true`, and content `{result, resourceUri, serverHash, serverId, toolInput}`. See [events and activities](/ag-ui/events-and-activities.md).
8. **Continues the agent only after a supporting tool.** If at least one of the calls was to a tool *without* a UI resource, and no tool call is left unanswered, it runs the agent again with the results. Past 10 such rounds it fails the stream. After UI tools alone it releases the held `RUN_FINISHED`.

`serverHash` is `md5(JSON.stringify({type, url}))`. Headers are left out, so the hash names an endpoint without exposing a credential.[^ag-ui-mcp-apps-middleware] Set a `serverId` in production: CopilotKit's docs warn that without one, stored apps stop loading when the URL changes.[^copilotkit-mcp-apps-docs]

## What the model gets and what the UI gets

| Path | What it receives |
|---|---|
| Model (`TOOL_CALL_RESULT.content`) | if the result has `structuredContent`: `JSON.stringify({content, structuredContent})`; otherwise the text parts joined by newlines, or the JSON of `content` when there are none |
| UI (the activity) | the whole `CallToolResult` |

**So a UI tool's structured data reaches the model as well as the view.** For a table of 200 rows the model pays for 200 rows it did not need.[^ag-ui-mcp-apps-middleware]

A host that wants to spare the model can split the two paths: the model receives only the text `content`, and `structuredContent` goes to the frame. See [dual budget](/techniques/dual-budget.md).

## What it does on a proxied request

When `forwardedProps.__proxiedMCPRequest` is present, the run is not an agent run. The middleware answers it directly and the model never runs. See [proxied requests](/ag-ui/proxied-requests.md) for the shape and the allowed methods.

One property matters for policy: **the proxy checks the method, not the tool.** A proxied `tools/call` runs whatever tool name the request names, on the server it resolves to. It does not check the tool's visibility, so a model-only tool can be called this way.[^ag-ui-mcp-apps-middleware]

## Safety measures it does have

- The server URL must be HTTP(S) and carry no credentials.
- Redirects are refused, and every request is bound to the server's origin.
- An error inside an MCP request reaches the frontend as `"MCP request failed"`. Details stay in the server log.
- Each short-lived HTTP session is closed with a DELETE, capped at 3 seconds.

## Limits to weigh before adopting it

| Limit | Detail |
|---|---|
| Version | 0.1.2 declares the peer dependency `@ag-ui/client >=1.0.0`, and imports `PROTOCOL_VERSION` from it, which `@ag-ui/client` 0.0.59 does not export.[^ag-ui-mcp-apps-middleware][^ag-ui-client-0-0-59] `@copilotkit/react-core` 1.71.2 depends on `@ag-ui/client` and `@ag-ui/core` at exactly 0.0.59, so moving AG-UI to 1.x also means moving CopilotKit.[^copilotkit-react-core-1-71-2] See [versions](/copilotkit/versions.md). |
| Runtime | CopilotKit's docs attach it to a `BuiltInAgent` on `@copilotkit/runtime` 1.76.0 or later.[^copilotkit-mcp-apps-docs] A backend that writes AG-UI itself without that runtime has to wire it in some other way, or emit the activity itself. |
| Identity | Headers are fixed per server config. It cannot call each server as the signed-in person. |
| Policy | It calls servers directly, so any admission or write policy the host applies to tool calls is bypassed. |
| Tokens | It sends `structuredContent` to the model. |
| Proxy path | Proxied requests travel through the agent endpoint, and the proxy does not check visibility ([proxied requests](/ag-ui/proxied-requests.md)). |

## What a host can reuse without adopting it

- The activity type `"mcp-apps"` and its content shape, so CopilotKit's `MCPAppsActivityContentSchema` and the host's own types agree.
- The visibility rule for the model: offer a tool only when `visibility` is absent or includes `"model"`.
- Reading the nested `_meta.ui.resourceUri` first and the flat key second.

## Related

- [Proxied MCP requests](/ag-ui/proxied-requests.md)
- [Visibility](/spec/visibility.md)

[^ag-ui-mcp-apps-middleware]: `@ag-ui/mcp-apps-middleware` 0.1.2 — `package.json` (`peerDependencies`), `README.md`, and `src/index.ts` in the package's source map: `MCPAppsMiddlewareConfig`, `MCPClientConfig`, `getServerHash`, `buildMCPTransport`, `isModelVisibleTool`, `getUIResourceUri`, `convertMCPToolToAGUITool`, `processStream`, `extractTextContent`, `handleProxiedMCPRequest`, `executeMCPRequest`; `src/trusted-fetch.ts`. https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
[^ag-ui-client-0-0-59]: `@ag-ui/client` 0.0.59, `dist/index.d.ts` — no `PROTOCOL_VERSION` export. https://www.npmjs.com/package/@ag-ui/client/v/0.0.59
[^copilotkit-react-core-1-71-2]: `@copilotkit/react-core` 1.71.2 — `package.json` `dependencies` (`@ag-ui/client` and `@ag-ui/core` `0.0.59`). https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^copilotkit-mcp-apps-docs]: CopilotKit docs, "MCP Apps": "Use `@copilotkit/runtime` 1.76.0 or later", attaching `MCPAppsMiddleware` to a `BuiltInAgent` with `.use()`, and "Always provide a `serverId` for production deployments". Read 2026-10-28; describes the current release, not 1.71.2. https://docs.copilotkit.ai/generative-ui/mcp-apps
