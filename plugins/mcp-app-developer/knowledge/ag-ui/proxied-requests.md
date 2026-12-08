---
type: Integration Guide
title: Proxied MCP requests (__proxiedMCPRequest)
description: CopilotKit's built-in renderer runs an app's MCP requests as AG-UI runs carrying forwardedProps.__proxiedMCPRequest; only an agent endpoint that understands that field (such as one with the AG-UI MCP Apps middleware) can answer them.
tags: [ag-ui, copilotkit, forwardedProps, __proxiedMCPRequest, tools/call, resources/read]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
---

# Proxied MCP requests (`__proxiedMCPRequest`)

**CopilotKit's built-in renderer sends an app's MCP requests through the agent.** It starts a new AG-UI run whose `forwardedProps.__proxiedMCPRequest` names the server, the method and the params, and it reads the answer from `RUN_FINISHED.result`.[^copilotkit-mcp-apps-renderer-1-71-2]

**This works only if the agent endpoint understands `forwardedProps.__proxiedMCPRequest`.** The AG-UI MCP Apps middleware does.[^ag-ui-mcp-apps-middleware] An agent backend that ignores `forwardedProps` treats the request as an ordinary run.

## The request shape

```ts
/** Carried in RunAgentInput.forwardedProps.__proxiedMCPRequest. */
interface ProxiedMCPRequest {
  serverHash: string;   // md5 of JSON {type, url}; see the middleware page
  serverId?: string;    // looked up first when present
  method: string;       // the middleware runs only "tools/call", "resources/read", "notifications/message", "ping"
  params?: Record<string, unknown>;
}
```

The interface is exported by `@ag-ui/mcp-apps-middleware` 0.1.2.[^ag-ui-mcp-apps-middleware]

## Who sends it

`bindMcpApp` in `@copilotkit/mcp-apps-renderer` 1.71.2 sends two kinds:[^copilotkit-mcp-apps-renderer-1-71-2]

| When | Method | Params | What it does with the answer |
|---|---|---|---|
| once, when the app mounts | `resources/read` | `{uri: resourceUri}` | takes `result.contents[0]`; if there is none, fails with "No resource content in response" |
| every `tools/call` the app makes | `tools/call` | the app's params, unchanged | returns `result` to the app, or `{content: []}` if there is none |

Both go through `mcpAppsRequestQueue`. The queue keys on the agent's `threadId`, waits until that agent is not running, then sends one request at a time. So an app's paging call waits behind any run still streaming on the same agent.

## Who answers it

The AG-UI middleware's `handleProxiedMCPRequest` answers without running the agent:[^ag-ui-mcp-apps-middleware]

1. It finds the server: by `serverId` first, then by `serverHash`.
2. It emits `RUN_STARTED`.
3. For an unknown server it emits `RUN_FINISHED` with `result: {error: "Unknown server: ..."}`.
4. It refuses any method other than `tools/call`, `resources/read`, `notifications/message` and `ping`, before it connects.
5. It opens a fresh MCP connection, runs the request, and closes the connection.
6. It emits `RUN_FINISHED` with `result` set to the MCP result. On failure, `result` is `{error: "..."}`.

The middleware checks the method only. It runs any tool name on the resolved server, so the `"app"` visibility rule is not enforced on this path.

Note that an error comes back as a `result`, not as a failed run. The built-in renderer passes it to the app as the tool's result, without `isError`.[^copilotkit-mcp-apps-renderer-1-71-2]

## When the agent endpoint does not understand it

If the endpoint ignores `forwardedProps`, a proxied request is just another run of the agent the renderer was given:

1. The renderer calls `agent.runAgent({forwardedProps: {__proxiedMCPRequest}})` on the agent passed to it. That is the agent resolved from the chat configuration, or the `"default"` agent ([HttpAgent](/ag-ui/http-agent.md)), which may carry no token.
2. What happens next depends on the messages that agent holds. The backend may fail the run for lack of a user message, or take the last user message as a new question and run the model on it again.
3. Either way the run ends with no `result`, so the app never gets its resource or its tool result.

Two ways out: answer proxied requests at the endpoint (the middleware), or give app calls routes of their own and have the agent endpoint refuse a body carrying `forwardedProps.__proxiedMCPRequest`.

## What dedicated routes can add

A host that serves app calls on its own routes, instead of through the agent, can do checks the proxy path does not:

| Concern | Proxied through the agent endpoint | Dedicated app routes |
|---|---|---|
| Model run | none with the middleware; one, or a failure, without it | never |
| Chat run events | yes | none |
| Identity | the agent's headers | the person's own credentials, added by the page; the frame never sees them |
| Visibility | not checked | can require the tool to list `"app"` |
| Arguments | not checked | can be validated against the tool's `inputSchema` |
| Writes | run at once | can be held for the person's confirmation ([held-write confirmation](/patterns/held-write-confirmation.md)) |
| Queueing | waits behind the agent's run | independent of the run queue |

## When proxied requests are fine

They suit a CopilotKit runtime with the middleware attached, where:

- the agent endpoint understands `forwardedProps.__proxiedMCPRequest`;
- each server has one fixed credential;
- no write needs a person's confirmation.

## Related

- [The AG-UI MCP Apps middleware](/ag-ui/mcp-apps-middleware.md)
- [CopilotKit's built-in renderer](/copilotkit/builtin-mcp-apps-renderer.md)
- [HttpAgent without a CopilotKit runtime](/ag-ui/http-agent.md)
- [Playbook: 401 on resource fetch](/playbooks/resource-401.md)
- [Playbook: the app re-asks the question](/playbooks/app-reasks-question.md)

[^copilotkit-mcp-apps-renderer-1-71-2]: `@copilotkit/mcp-apps-renderer` 1.71.2 — `dist/session.mjs` (`bindMcpApp`: `fetchResource`, `oncalltool`) and `dist/request-queue.mjs` (`MCPAppsRequestQueue.enqueue`, `waitForAgentIdle`). https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^ag-ui-mcp-apps-middleware]: `@ag-ui/mcp-apps-middleware` 0.1.2 — `dist/index.d.ts` (`ProxiedMCPRequest`) and `src/index.ts` in the package's source map (`handleProxiedMCPRequest`, `executeMCPRequest`). https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
