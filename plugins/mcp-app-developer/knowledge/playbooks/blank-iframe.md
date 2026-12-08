---
type: Playbook
title: The app's iframe is blank
description: Find out why an MCP App's frame shows nothing (an empty white box, often with nothing in the console), from a resource or sandbox page that never loaded to scripts the CSP blocked, a handshake that never finished or content that is there but cannot be seen.
tags: [mcp-apps, playbook, debugging, iframe, csp, lifecycle, copilotkit]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-11-03T15:28:08Z"
stale_after: "2027-10-28T23:13:39Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
---

# The app's iframe is blank

**Symptom:** the tool ran, a frame (or an empty box) appears where the app
should be, and it shows nothing: no skeleton, no data, no error.

**First move:** open devtools on the host page, then look in two places before
anything else: the **Console**, with the frame's context selected, and the
**Network** panel, filtered to the request that reads the resource. Most blank
frames are explained by one red line in one of them.

To select the frame's context in Chrome: in the Console, open the context menu
that reads `top` and choose the frame. In a host with two frames (a sandbox
proxy and the app inside it), the inner one is the app.

## Likely causes, most likely first

| # | Cause | Quick tell |
|---|---|---|
| 1 | The resource never loaded | No HTML in the frame; an error, or a stuck "Loading…" |
| 2 | The sandbox page never loaded | "Refused to frame" or a `frame-ancestors` error in the top console |
| 3 | The CSP blocked the view's inline scripts | "Refused to execute inline script" in the frame's console |
| 4 | The handshake never finished | No `ui/notifications/initialized` in the message log |
| 5 | The view waits for data it never gets | `initialized` seen, but no `tool-result` |
| 6 | The content is there but has no height | Frame stays at its starting height; content clipped |
| 7 | The content is there but invisible | Text the same colour as the background |
| 8 | Assets were not inlined | `<script src=…>` in the built HTML |
| 9 | A startup error in the view | An exception in the frame's console |

### 1. The resource never loaded

- **Check.** In Network, find the request that carries `resources/read`.
  - Under CopilotKit 1.71.2's built-in renderer, it is a POST to the chat
    agent's endpoint whose body holds
    `forwardedProps.__proxiedMCPRequest` with `method: "resources/read"`. In
    the top frame's console the renderer logs `[MCPAppsRenderer] Setup error:`
    and the reason, such as "No agent available to fetch resource" or "No
    resource content in response".[^copilotkit-mcp-apps-renderer-1-71-2]
  - Under another host, find the request that host makes for the `ui://` URI
    and read its status and body.
- **Fix.** A 401: see [resource 401](/playbooks/resource-401.md). A chat reply
  where the resource should be: see
  [app re-asks the question](/playbooks/app-reasks-question.md). "No resource
  content", or a refused URI: the server returned no `contents[0]`, or the URI
  does not match the one the tool declares.

### 2. The sandbox page never loaded

A web host must draw the app through a sandbox proxy on another
origin.[^mcp-apps-spec-2026-01-26]

- **Check.** In the top frame's console, look for one of these:
  - `Refused to frame '…'` naming the sandbox origin: the page's `frame-src`
    lacks it. See [CSP violation](/playbooks/csp-violation.md), cause 6.
  - an error naming `frame-ancestors`: the proxy page does not list the
    embedding page's origin as an allowed parent.
- **Fix.** Serve the sandbox proxy from its own origin, never the host page's,
  allow that origin in the host page's `frame-src`, and allow the host page's
  origin in the proxy's `frame-ancestors`.

### 3. The CSP blocked the view's inline scripts

A single-file view is all inline script. The spec's default CSP allows
`script-src 'self' 'unsafe-inline'`, so it runs.[^mcp-apps-spec-2026-01-26]
Under a stricter policy it does not.

- **Check.** The frame's console shows `Refused to execute inline script
  because it violates the following Content Security Policy directive:
  "script-src …"`.
- **Why it happens with CopilotKit's renderer.** CopilotKit's built-in
  renderer draws its sandbox page and the view with
  `srcdoc`,[^copilotkit-mcp-apps-renderer-1-71-2] so they run under the policy
  of the page that hosts them. A host page whose `script-src` lacks
  `'unsafe-inline'` blocks their inline scripts.
- **Fix.** Load the sandbox page from its own origin, as the spec requires of a
  web host,[^mcp-apps-spec-2026-01-26] so the app runs under its own policy.
  Do not add `'unsafe-inline'` to the host page's own policy.

### 4. The handshake never finished

The view sends `ui/initialize`, the host answers, and the view sends
`ui/notifications/initialized`. The host MUST NOT send anything to the view
before that last notification.[^mcp-apps-spec-2026-01-26]

- **Check.** In the **top** frame's console, run `monitorEvents(window,
  "message")`, then reload. You should see `ui/initialize`, its answer, then
  `ui/notifications/initialized`. Run `unmonitorEvents(window)` when done.
- **Check the view's console** for an error thrown by `connect()`. In 1.7.5 it
  rejects the whole `ui/initialize` result when the host context holds a style
  key outside the spec's 76 standard keys, or a display mode other than
  `inline`, `fullscreen` or `pip` (see
  [theme mismatch](/playbooks/theme-mismatch.md), cause 2).[^ext-apps-repo]
- **Fix in the view.** Call `app.connect()` once, at startup. Register
  listeners before it, so no notification is missed.[^ext-apps-1-7-5]
- **Fix in a custom host.** Connect the `AppBridge` before the sandbox page can
  announce itself. The view's HTML is sent only in answer to
  `ui/notifications/sandbox-proxy-ready`, so a missed one leaves the frame
  empty.[^mcp-apps-spec-2026-01-26] Send the tool input and the result only
  after the `initialized` event. CopilotKit's renderer buffers them until then
  for the same reason.[^copilotkit-mcp-apps-renderer-1-71-2]

### 5. The view waits for data it never gets

- **Check.** The message log shows `initialized` and perhaps `tool-input`, but
  no `ui/notifications/tool-result`. In the frame's console,
  `document.body.innerText` is empty.
- **Fix.** The host must send the result whenever it draws the frame,
  including when it redraws a frame in a reopened conversation. The view should draw a content-shaped skeleton from
  the moment it loads, so "waiting" never looks like "broken" (see
  [loading states](/techniques/loading-states.md) and
  [streaming input](/techniques/streaming-input.md)).

### 6. The content is there but has no height

- **Check.** In Elements, select the `<iframe>` and read its computed height.
  CopilotKit's React renderer starts the frame at 100 px and changes it only
  on a size report.[^copilotkit-react-core-1-71-2] In the frame's console,
  compare `document.documentElement.scrollHeight` with it.
- **Fix.** See [size stuck](/playbooks/size-stuck.md).

### 7. The content is there but invisible

- **Check.** Select all (Cmd+A) inside the frame. Highlighted text you could
  not see means a colour problem. In Elements, read the computed `color` and
  `background-color` of `body`.
- **Fix.** See [theme mismatch](/playbooks/theme-mismatch.md).

### 8. Assets were not inlined

- **Check.**

  ```bash
  grep -l '<script[^>]*src=' dist/views/*/index.html
  ```

  Any file it prints loads a script by URL. Inside a sandbox document there is
  no server path to load it from.
- **Fix.** Build with `vite-plugin-singlefile` (see
  [single-file budget](/techniques/single-file-budget.md)), or declare the
  origin that serves the assets in `resourceDomains` (see
  [CSP violation](/playbooks/csp-violation.md)).

### 9. A startup error in the view

- **Check.** The frame's console shows an exception. Common ones:
  - `EvalError` mentioning `'unsafe-eval'`: a library compiles code at run
    time. ext-apps' `App` switches zod to its no-eval mode by default
    (`allowUnsafeEval: false`).[^ext-apps-1-7-5] The spec's default CSP does
    not allow `'unsafe-eval'`.[^mcp-apps-spec-2026-01-26]
  - `SecurityError` on `localStorage` or `document.cookie`: the app's frame may
    have an opaque origin when its sandbox lacks `allow-same-origin`. Wrap
    storage access in `try`.
- **Fix.** Remove or replace the library, or guard the call.

## After the fix

Reload and check that the frame now shows, in order: the skeleton, then data,
and on a forced failure the tool's own text.

To tell a view fault from a host fault, run the same view in ext-apps
basic-host (see [dev loop](/techniques/dev-loop.md)). Its sandbox page is
fixed at `http://localhost:8081/sandbox.html`, and it runs under bun. Its
sandbox also refuses to start unless the embedding page is plain `http` on
`localhost` or `127.0.0.1` (`ALLOWED_REFERRER_PATTERN`), so basic-host served
behind an `https` reverse proxy shows a blank frame until both are changed. Its
default CSP is looser than a strict host's: it allows `'unsafe-eval'`, `blob:`
and same-origin requests.[^ext-apps-basic-host-1-7-5] So a view that fails
there is at fault, but one that works there may still break under a stricter
host's policy.

## Related

- [Lifecycle](/spec/lifecycle.md) and [security model](/spec/security-model.md).
- [Built-in MCP Apps renderer](/copilotkit/builtin-mcp-apps-renderer.md).
- [CSP violation](/playbooks/csp-violation.md).
- [Loading states](/techniques/loading-states.md): when the frame does fill
  in, but only once the result lands.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: "UI Resource Format", "Host Behavior" (the restrictive default CSP, with no `'unsafe-eval'`), and "Sandbox proxy" items 1, 3, 4 and 6: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `App.connect`, the notes "Register handlers before calling connect to avoid missing notifications", and `AppOptions.allowUnsafeEval` in `dist/src/app.d.ts`, @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: `src/generated/schema.ts` at v1.7.5: `McpUiStylesSchema` keyed by a closed union of 76 style keys, `McpUiDisplayModeSchema`, and `McpUiInitializeResultSchema`, which `App.connect()` in `src/app.ts` parses the handshake answer with: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/generated/schema.ts
[^ext-apps-basic-host-1-7-5]: ext-apps `examples/basic-host` at v1.7.5: `SANDBOX_PROXY_BASE_URL` in `src/implementation.ts`, `ALLOWED_REFERRER_PATTERN` in `src/sandbox.ts`, the `serve` script (`bun --watch serve.ts`) in `package.json`, and `buildCspHeader` in `serve.ts`: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp` in `dist/session.mjs`: `fetchResource` through `agent.runAgent({ forwardedProps: { __proxiedMCPRequest } })`, `iframe.srcdoc = buildSandboxHTML(…)`, the `[MCPAppsRenderer] Setup error:` log, and the buffered tool input and result flushed in `oninitialized`; @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^copilotkit-react-core-1-71-2]: `MCPAppsActivityRenderer` in `dist/copilotkit-qK-Q3rmE.mjs`: `iframe.style.height = "100px"` at creation, then the height from `onSizeChanged`; @copilotkit/react-core 1.71.2: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
