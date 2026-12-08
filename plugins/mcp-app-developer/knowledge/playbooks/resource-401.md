---
type: Playbook
title: Reading the UI resource returns 401
description: Find which layer refused the resources/read for an MCP App, usually a host renderer calling through an agent that carries no token, and fix it without opening the server to unauthenticated reads.
tags: [mcp-apps, playbook, auth, identity, debugging, copilotkit]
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
---

# Reading the UI resource returns 401

**Symptom:** the app never appears, or shows its failed state. In the Network
panel, the request that reads the `ui://` resource answers **401**.

**First move:** find out **which layer** said 401. There are three, and each
has a different fix.

| Layer | How the 401 looks | Usual cause |
|---|---|---|
| The host's own API | HTTP 401 on the browser's own request | The request carried no person's token |
| The MCP server, when it requires a bearer token | HTTP 401 from the server, often with a `WWW-Authenticate: Bearer` header | The host called the server with no bearer token |
| The vendor | A tool result or error from the server that mentions the vendor's 401 | The person's vendor connection expired or was never made |

## Likely causes, most likely first

### 1. The host renderer calls through an agent with no token

CopilotKit 1.71.2's built-in renderer reads the resource by running the
activity's agent with `forwardedProps.__proxiedMCPRequest` and
`method: "resources/read"`.[^copilotkit-mcp-apps-renderer-1-71-2] It uses the
agent object its React renderer was given.[^copilotkit-react-core-1-71-2] If
that agent is not the one that carries the person's token (for example a
fallback agent CopilotKit resolves when nothing names one), every app read is
a 401.

- **Check.** In Network, open the agent POST whose request body holds
  `__proxiedMCPRequest`. Under Request Headers there is no
  `Authorization: Bearer …`, and the status is 401. Check which agent the
  renderer was given, and which token that agent sends.
- **Fix.** Give the renderer the agent that carries the person's token, or
  route app reads through a host endpoint that adds the person's token on the
  server side. Never hand the token to the frame.

### 2. The token expired, and this path skips the refresh

- **Check.** Copy the bearer from the failing request and, in the console,
  decode its expiry:

  ```js
  const [, payload] = "<paste token>".split(".");
  new Date(JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))).exp * 1000);
  ```

  A time in the past means it expired. Never paste a token into a chat or a
  ticket.
- **Fix.** Fetch the token for each request through the same function the
  chat uses, so silent renewal applies. Do not cache a token in the frame's
  mediator, and never hand one to the view.

### 3. The host reads without a person, and the server requires a token

A host may prefetch UI resources at connection time, before any person is
involved. A server that requires a bearer token on every method refuses that
read.

- **Check.** Reproduce outside the browser:

  ```bash
  SERVER=http://localhost:3000/mcp URI=ui://my-server/my-app/v1
  curl -s -D - -o /dev/null \
    -H 'content-type: application/json' \
    -H 'accept: application/json, text/event-stream' \
    --data "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"resources/read\",\"params\":{\"uri\":\"$URI\"}}" \
    "$SERVER"
  ```

  Set two values on the first line:

  - `SERVER`: your MCP server's HTTP endpoint;
  - `URI`: the `ui://` URI the tool declares.

  A `401` with no token, and a `200` once you add
  `-H "authorization: Bearer <token>"`, point at this cause.
- **Fix.** Send the person's token. If the server must serve UI resources
  without a token, exempt only `ui://` reads, not `resources/read` as a whole:
  that would open every resource on the server, not only the HTML.

### 4. The person has no connection to that system

- **Check.** The error text names the vendor, or the host's connections page
  shows the system as not connected.
- **Fix.** Connect the system, then reload the thread. Meanwhile the view
  should show its failed state with the tool's text, not a blank frame.

## After the fix

- The read answers 200, with `mimeType: "text/html;profile=mcp-app"`.
- The request carries the person's token.
- A request with no token is still refused before the server is asked.

## Related

- [Proxied requests](/ag-ui/proxied-requests.md) and
  [built-in MCP Apps renderer](/copilotkit/builtin-mcp-apps-renderer.md).
- [App re-asks the question](/playbooks/app-reasks-question.md): the other
  failure of the same proxied path.

[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp`, `fetchResource` in `dist/session.mjs`: `agent.runAgent({ forwardedProps: { __proxiedMCPRequest: { serverHash, serverId, method: "resources/read", params: { uri } } } })`; @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^copilotkit-react-core-1-71-2]: `MCPAppsActivityRenderer` in `dist/copilotkit-qK-Q3rmE.mjs` passes its `agent` prop to `bindMcpApp` as `getAgent`; @copilotkit/react-core 1.71.2: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
