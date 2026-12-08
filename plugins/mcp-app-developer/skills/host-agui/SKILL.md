---
name: host-agui
description: Host MCP Apps in your own web chat on AG-UI and CopilotKit - the agent backend's MCP client advertises the UI extension and emits the mcp-apps activity (itself, or through @ag-ui/mcp-apps-middleware on CopilotKit runtime 1.76+); the frontend replaces CopilotKit's built-in renderer with its own, on an AppBridge with a null client, loading a sandbox proxy page from a separate origin under a CSP built from the app's _meta.ui.csp; app calls go to the host's own routes with visibility, argument and identity checks instead of __proxiedMCPRequest through the agent; app writes are held for confirmation on a card the host draws. Use when building or changing a chat frontend or agent backend that lists, renders, calls, confirms, stores or restores MCP Apps. Not for MCP servers or views (build-server, build-view).
allowed-tools: "Read Glob Grep Bash Edit Write ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_recipe mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_diagnose mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_lifecycle"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-host
  when-to-use: Use when changing how your own chat lists, renders, calls, confirms, stores or restores MCP Apps, in its agent backend or its CopilotKit frontend.
  argument-hint: "[backend | frontend] [read path | write path | persistence]"
  compatibility: "Claude Code with Node.js 20+ and Git in the chat app's repository; a browser tab on the chat running locally; the plugin's mcp-apps-kb MCP server, or Read and Grep on the bundle."
  invocation: "model-and-user"
  model: "inherit"
---

# Host MCP Apps in your own web chat

Change the chat's agent backend and its CopilotKit frontend so apps render safely and every write
still runs only the call the backend stored. The governing rule: **conversation state changes
only through messages; app-local state stays in the app.**

If the project records its own architecture decision for hosting apps, read it before the first
edit. Where it and a concept disagree, say so, follow the project's decision for the code, and
name the concept as a gap for `mcp-app-developer:kb`.

## Ground the work in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. `kb_search`, then `kb_read` on the concepts below.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder), and say you used the fallback.
4. Cite concept IDs and source ids. Name a gap instead of answering from memory.

## Read first

`ag-ui/events-and-activities`, `ag-ui/http-agent`, `ag-ui/proxied-requests`,
`ag-ui/mcp-apps-middleware`, `copilotkit/builtin-mcp-apps-renderer`,
`copilotkit/overriding-the-renderer`, `copilotkit/versions`, `copilotkit/renderers`,
`sdk/app-bridge`, `spec/security-model`, `spec/csp-and-permissions`, `spec/capability-negotiation`,
`spec/visibility`, `spec/view-to-host-requests`, `patterns/held-write-confirmation`,
`patterns/native-override`.

## Pick the backend path first

| Path | Fits when | Costs (`ag-ui/mcp-apps-middleware`, `copilotkit/versions`) |
|---|---|---|
| `@ag-ui/mcp-apps-middleware` on a CopilotKit runtime (`mcpApps` option, or `BuiltInAgent.use(...)`) | each server has one fixed credential, and no write needs a person's confirmation | needs runtime 1.76.0+ and AG-UI 1.x; fixed headers per server; proxied calls skip visibility and any write policy; `structuredContent` reaches the model |
| Your own backend emits the activity and serves app calls on its own routes | calls run as the signed-in person, or writes need confirmation | you write the routes and checks below; no CopilotKit upgrade is needed for MCP Apps |

Say which path the project is on. The rest of this skill describes the second; on the first, use
it as the list of gaps to close or accept in writing.

## Why not CopilotKit's built-in renderer

`@copilotkit/react-core` 1.71.2 always registers a renderer for `mcp-apps`
(`copilotkit/builtin-mcp-apps-renderer`). For a host that needs isolation or its own call routes:

- It sets the frame's `srcdoc` with `sandbox="allow-scripts allow-same-origin allow-forms"`. A
  `srcdoc` frame with `allow-same-origin` takes the page's origin, and a frame with both can
  remove its own sandbox and read the page's DOM and storage.
- Its proxy page sets `connect-src *` and `'unsafe-eval'`, and relays messages to `"*"`.
- Its `ui/message` handler accepts any `role`, so app text can appear as the assistant's.
- It sends `tools/call` and `resources/read` through the agent as
  `forwardedProps.__proxiedMCPRequest`. A backend that ignores that field runs the model on the
  last question again (`ag-ui/proxied-requests`, `playbooks/app-reasks-question`).
- It runs as the agent the chat configuration names, else `default`, which may carry no token
  (`ag-ui/http-agent`).
- A page CSP without `'unsafe-inline'` blocks it.

Register your own `mcp-apps` activity renderer in `renderActivityMessages`, **with no `agentId`**.
CopilotKit puts your renderers before its built-ins and takes the first match, so yours wins
(`copilotkit/overriding-the-renderer`).

## The sandbox origin and the two frames

- **A separate origin.** A web host MUST draw apps through a sandbox proxy on a different origin
  (`spec/security-model`). Serve only the proxy page there, set no cookie there, and never serve
  the proxy page or app HTML on the chat's own origin.
- **The outer frame** loads the proxy page by `src`, never `srcdoc`, with
  `sandbox="allow-scripts allow-same-origin"`. It refuses to draw if the sandbox origin equals the
  page's origin.
- **The proxy page** draws the app's HTML in an inner frame with `sandbox="allow-scripts"`. Grant
  more only on purpose; each extra flag is a decision (`allow-forms`, `allow-popups`).
- **`AppBridge` with a `null` client.** In ext-apps 1.7.5, an `AppBridge` given an MCP client
  installs a forwarder on `connect()` that sends every view `tools/call` to the server with no
  visibility check, and it overwrites an `oncalltool` set before `connect()`. So construct it with
  `null`, as CopilotKit does, and wire each handler by hand to your routes. A refused call never
  leaves the browser (`sdk/app-bridge`).
- **Messages are checked both ways.** The page accepts a message only from its own frame's window
  and the sandbox origin, and posts only to the sandbox origin. ext-apps' `PostMessageTransport`
  posts to `"*"`, so use a transport that names the origin.
- **Accept both shapes** where the spec and 1.7.5 disagree, for example `ui/message` content as
  one object or an array.
- **The proxy page's headers**: `frame-ancestors` naming only the chat's origin. Send the same
  headers locally, or the browser checks prove nothing.
- **Send `ui/notifications/tool-input` and the result only after `initialized`**, and send
  `tool-cancelled` when a call is cancelled (`sdk/app-bridge`).

## The app's CSP

- Two policies apply, and both must allow a request: the proxy page's header, which is the
  host's ceiling, and a policy built from the resource's `_meta.ui.csp`, placed first in the app's
  document (`spec/csp-and-permissions`).
- **With nothing declared**, the host MUST use the spec's default: `default-src 'none'`,
  `script-src` and `style-src` `'self' 'unsafe-inline'`, `img-src` and `media-src` `'self' data:`,
  `connect-src 'none'`. A strict host also adds `frame-src 'none'`, `object-src 'none'` and
  `base-uri 'self'`.
- The host MAY allow less than declared, never more. Decide whether declared domains need your own
  allowlist too, and write that rule down.
- **Never allowed**, whatever is declared: `*`, a bare scheme, `'unsafe-eval'`, the chat's own
  origin or the backend's.
- Grant `_meta.ui.permissions` only on purpose, one by one.
- The page's own policy changes in one place: `frame-src` adds the sandbox origin.

## The read path

- **The backend's MCP client** keeps the full `CallToolResult`, can `resources/read`, advertises
  `capabilities.extensions["io.modelcontextprotocol/ui"].mimeTypes = ["text/html;profile=mcp-app"]`
  (`spec/capability-negotiation`), and follows `nextCursor`. The model is offered only tools whose
  `visibility` is absent or includes `"model"`, and it receives only the text `content`.
  `structuredContent` goes to the frame (`techniques/dual-budget`).
- **The activity.** After a tool result whose tool declares `_meta.ui.resourceUri`, the run emits
  `ACTIVITY_SNAPSHOT` with `activityType: "mcp-apps"` and content
  `{resourceUri, serverHash, serverId?, toolInput?, result}`, capped in size. That is the shape
  CopilotKit 1.71.2 validates (`MCPAppsActivityContentSchema`, `ag-ui/events-and-activities`).
- **App calls never go through the agent.** Serve `resources/read` (only a `ui://` URI a listed
  tool declares) and `tools/call` on routes of your own. They start no model run and store nothing
  in the transcript. The agent endpoint refuses a body carrying
  `forwardedProps.__proxiedMCPRequest`.
- **Every app call passes these checks, in this order**, and a failure means the server is never
  asked (`ag-ui/proxied-requests`, "What dedicated routes can add"):
  1. the caller's verified credential, read before the body;
  2. the thread belongs to the caller;
  3. the server is configured, and is the server the app came from (`patterns/one-server-one-app`);
  4. the tool is listed now and lists `"app"` in `_meta.ui.visibility`. The spec reads an omitted
     visibility as `["model", "app"]`; decide whether you accept that for writes, and write the
     rule down (the bundle recommends a read only);
  5. the arguments validate against the tool's `inputSchema`;
  6. `readOnlyHint: true` makes it a read; anything else is a write (the write path below);
  7. admission under the same per-person vendor limit as the model's calls
     (`techniques/vendor-rate-limits`);
  8. the person's own credential, added by the server side, then the call.
- Audit every call with its origin (`app`), the server, the tool, the resource URI and the thread.

## The write path (`patterns/held-write-confirmation`)

1. The app's `tools/call` for a write reaches your app route with the person's credential; the
   frame never sees it.
2. After the checks above, the backend refuses a server where writes are switched off.
3. It resolves the policy through the same resolution the model's calls use, and stores the call
   with its arguments sealed and its source: the app, the server, the resource URI, the tool call
   and the thread.
4. The policy decides **blocked** (return `isError` and the reason) or **confirm** (return
   `pending` with an action id and the card's content). There is no direct path for an app's
   write, even where the model may write directly: the view is untrusted code, and the person
   has not seen what it sent. Do not offer one as an option.
5. The frontend draws its own confirmation card under the frame, from the content the backend
   returned, never from what the frame sent. It names the app and its server, and says the host
   cannot tell whether the person or the app asked.
6. The app's request stays open: to the app it is a slow `tools/call`. Confirm reads no body and
   runs the stored call; the page then answers the app with the real result, or an error for a
   cancel, an expiry or a failure. The action id is the idempotency key. Do not drop a held
   confirmation when the view's request is cancelled by its timeout; keep it and store the
   outcome.
7. Writes from one app in quick succession may share one card ("Confirm 3 changes"). Each stored
   call is listed and can be unticked; each ticked call runs as stored, with its own outcome.

## The other bridge methods (`copilotkit/overriding-the-renderer`)

- `ui/message` goes through the chat's normal send path, always as `role: "user"`, labelled with
  the app's name, and rate-limited per frame.
- `ui/update-model-context` is held as context for the next run (AG-UI `RunAgentInput.context`,
  if your backend reads it), marked as untrusted text and capped in size. It never appears as a
  message (`techniques/model-context-updates`).
- `ui/open-link` opens only hosts you allow for that server, with `noopener`. A `null` from
  `window.open` with `noopener` is not a failure (`playbooks/open-link-fails`).
- Size changes, display mode and teardown stay in the page.
- Every other method is refused, unless you decided to support it (downloads included).

## Persistence

If the chat stores threads, decide whether an app's activity is stored. If it is: store it sealed
with its place in the thread, return it with the thread, rebuild it on restore, and show it "as
of" its time with a Refresh that makes an app call. A stored activity names a `ui://…/v<n>`, so
keep `v<n>` served while any stored activity uses it (`techniques/versioned-resource-uris`), and
redraw without a new `resources/read` or tool call (`techniques/no-refetch-on-remount`). A test
restores one stored activity and asserts it renders.

## Checks that can fail

Each new guard is watched failing first: undo it, see the test go red, restore it.

- A renderer test draws an `mcp-apps` activity, asserts your component drew it, and asserts that
  no element has `data-testid="mcp-app-iframe"`, the built-in's marker. Adding an `agentId` to
  your renderer turns it red.
- `npm ls zod` shows one copy in the browser bundle (`copilotkit/versions`). ext-apps'
  `AppBridge` imports `zod/v4`; zod 3.25 provides that path.
- A test sends an app `tools/call` and asserts the chat agent's `messages` did not change, and no
  module of the host calls `runAgent` for an app request.
- In a real browser, against a fake MCP server with a UI tool: an undeclared `fetch` is blocked;
  the app cannot read `parent.document`, the proxy's document, `sessionStorage` or
  `document.cookie`; a write draws your card, and the fake server records nothing before the
  click and one write after it; a request to the confirm route from inside the frame fails.
- With the network panel open, paging and drilling down show only your app routes, never the
  agent endpoint.
- The repo's own full gate exits 0. Read the exit code from the command, not through a pipe.

## Never

- Run an app's write before the policy decides, run one without the confirm your policy names, or
  run arguments sent at confirm time.
- Give the iframe a token, render an app on the chat's own origin, or allow `connect-src *`.
- Give `AppBridge` an MCP client, or forward a method the page does not handle.
- Add a second zod to the browser, or pin ext-apps with a range.

## Hand-offs

`mcp-app-developer:native-ui` for a native override, `mcp-app-developer:test` for fixtures and
browser checks, `mcp-app-developer:review` before each PR, `mcp-app-developer:maintain` for a
CopilotKit or AG-UI upgrade.
