---
type: Playbook
title: Clicking in the app makes the assistant answer again
description: Diagnose an MCP App whose clicks re-run the last question or return nothing, usually because its tool calls are sent as proxied runs through the chat endpoint, and move them to a path that runs no model.
tags: [mcp-apps, playbook, ag-ui, copilotkit, proxied-requests, debugging]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:06:10Z"
stale_after: "2027-10-28T23:06:10Z"
sources:
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
---

# Clicking in the app makes the assistant answer again

**Symptom:** the person changes a filter, pages, or opens a record in the app.
Instead of the app updating:

- the assistant writes a new answer to the **previous question**; or
- nothing changes in the app, because its call came back empty; or
- the app updates only after the current answer finishes streaming.

**First move:** click once in the app with the page's Network panel open, and
find which request the click made.

## Likely causes, most likely first

### 1. The app's calls go to the chat endpoint, which runs the model

CopilotKit 1.71.2's built-in renderer sends a view's `tools/call` as a run of
the chat agent, with the call tucked into
`forwardedProps.__proxiedMCPRequest`. It returns that run's `result`, or
`{ content: [] }` when there is none.[^copilotkit-mcp-apps-renderer-1-71-2]
That works only if something in front of the agent answers such runs itself.

An agent endpoint that ignores `forwardedProps` treats the run as an ordinary
chat run. What happens next depends on which agent the renderer was given:

- **The chat agent itself**, carrying the thread's messages: the endpoint
  answers the last question again, and the app gets no result.
- **An agent with no messages**: the endpoint has no question to answer, and
  typically answers with an error. If that agent also carries no token, the
  call is a 401 first (see [resource 401](/playbooks/resource-401.md)).

Either way, no `result` comes back to the app.

- **Check.** In Network, select the POST to the agent endpoint that the click made.
  - **Payload:** `forwardedProps.__proxiedMCPRequest` with `method:
    "tools/call"` and the tool's name, and whatever `messages` that agent
    holds.
  - **Response** (the EventStream tab): text-message events mean a model
    answered; `RUN_ERROR` usually means there was no question to answer. A proxied run
    that a middleware answers is only `RUN_STARTED`, then `RUN_FINISHED` with
    the `result`.[^ag-ui-mcp-apps-middleware]
- **Fix with a separate route.** Send app calls to host routes of their own
  (one for `tools/call`, one for `resources/read`) that start no model run and
  store nothing in the transcript, from a renderer you control, such as one
  built on ext-apps' `AppBridge` (see
  [overriding the renderer](/copilotkit/overriding-the-renderer.md)).
- **Fix with the middleware.** Put `@ag-ui/mcp-apps-middleware` in front of
  the agent. When a run carries `__proxiedMCPRequest`, it answers the run
  itself: `RUN_STARTED`, the MCP request, then `RUN_FINISHED` with the result.
  It allows only `tools/call`, `resources/read`, `notifications/message` and
  `ping`. It does not check the tool's visibility, and a failure comes back as
  `result: { error }`, not as a `CallToolResult`.[^ag-ui-mcp-apps-middleware]
  Version 0.1.2 needs `@ag-ui/client` 1.0.0 or later, and
  `@copilotkit/react-core` 1.71.2 pins `@ag-ui/client` at 0.0.59, so it does
  not fit a host on that CopilotKit version without an
  upgrade.[^copilotkit-react-core-1-71-2]

### 2. The view sends a chat message where it should update context

- **Check.** In the top frame's console, run `monitorEvents(window,
  "message")` and click. A `ui/message` request on a plain selection is the
  cause. In CopilotKit's renderer a user `ui/message` adds a message and starts
  a follow-up run by default.[^copilotkit-mcp-apps-renderer-1-71-2]
- **Fix.** Use `ui/update-model-context` for "what is selected": the host uses
  it in future turns without starting one.[^mcp-apps-spec-2026-01-26] Keep
  `ui/message` for an explicit "Ask about this" (see
  [model context updates](/techniques/model-context-updates.md)).

### 3. The model, not the app, is paging

- **Check.** The transcript shows the model calling a page or detail tool
  after each click, because the view sent a message asking for the next page.
- **Fix.** Give the view app-only tools with `visibility: ["app"]` and call
  them directly. The host then keeps them out of the model's tool
  list.[^mcp-apps-spec-2026-01-26]

### 4. App calls wait behind the running answer

- **Check.** Click while an answer is streaming. The app's request leaves only
  when the answer ends. CopilotKit's request queue runs proxied requests one
  at a time per thread, and waits for the agent to be idle
  first.[^copilotkit-mcp-apps-renderer-1-71-2]
- **Fix.** The same as cause 1: a separate route for app calls does not queue
  behind the chat run.

## After the fix

- One click makes one request to the app route, and no chat run.
- The transcript gains nothing from paging or filtering.
- A click during a streaming answer updates the app at once.
- The app's call result holds the tool's `structuredContent`, not
  `{ content: [] }`.

## Related

- [Proxied requests](/ag-ui/proxied-requests.md) and
  [MCP Apps middleware](/ag-ui/mcp-apps-middleware.md).
- [Overriding the renderer](/copilotkit/overriding-the-renderer.md).
- [Resource 401](/playbooks/resource-401.md): the same proxied path failing
  on identity.

[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp` in `dist/session.mjs` (`oncalltool` through `agent.runAgent({ forwardedProps: { __proxiedMCPRequest } })`, returning `.result || { content: [] }`; the `ui/message` handler, whose follow-up defaults to on for `role: "user"`) and `MCPAppsRequestQueue` in `dist/request-queue.mjs` (one request at a time per thread, after the agent is idle); @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^copilotkit-react-core-1-71-2]: @copilotkit/react-core 1.71.2 `package.json`: `@ag-ui/client` and `@ag-ui/core` pinned at `0.0.59`: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^ag-ui-mcp-apps-middleware]: @ag-ui/mcp-apps-middleware 0.1.2, `dist/index.mjs`: `run` hands a run carrying `__proxiedMCPRequest` to `handleProxiedMCPRequest`, which emits `RUN_STARTED` and `RUN_FINISHED`; `executeMCPRequest` allows four methods; and `package.json` peer `@ag-ui/client >=1.0.0`: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: "Visibility" under "Resource Discovery", and `ui/update-model-context` under "Requests (View → Host)": https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
