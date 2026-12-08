---
name: build-view
description: Build an MCP App's view - the single-file HTML a host runs in its sandboxed iframe - on ext-apps App (directly, or through the optional @ryanhelms/mcp-kit view export), with host theming mapped onto your own tokens with fallbacks, a static skeleton while the tool call runs and real progress as pages arrive (never a spinner or any looping animation), empty, failed and cancelled states, paging through app-only tools, model-context updates, "Ask about this" follow-ups, display modes, held writes, teardown and a bundle budget. Use when writing or changing the HTML, React or CSS of an MCP App view. Not for registering tools and resources on the server (build-server) or for native host cards (native-ui).
allowed-tools: "Read Glob Grep Bash Edit Write ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_example mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_recipe mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_diagnose mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-build
  when-to-use: Use after build-server has declared the view, to write the HTML the ui:// resource serves, and whenever that view's behaviour or look changes.
  argument-hint: "[server repo] [view name]"
  compatibility: "Claude Code with Node.js 20+, Git and Vite; a browser tab you can see; the plugin's mcp-apps-kb MCP server, or Read and Grep on the bundle."
  invocation: "model-and-user"
  model: "inherit"
---

# Build an MCP App view

Write the view as one self-contained HTML file. It talks only to its host, draws with design
tokens that the host's style variables can override, and works inline at narrow width.

## Ground the work in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read,mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. `kb_search`, then `kb_read` on the concepts below. `kb_example` for the closest example view.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder), and say you used the fallback.
4. Cite the concept ID next to each claim it backs, so the answer names every concept it rests
   on (a plan usually rests on several), plus source ids. Name a gap instead of answering from
   memory.

## Read first

`sdk/app-class`, `sdk/react-hooks`, `sdk/single-file-build`, `spec/lifecycle`,
`spec/view-to-host-requests`, `spec/host-to-view-notifications`, `spec/host-context-and-theming`,
`spec/display-modes`, `techniques/single-file-budget`, `techniques/loading-states`,
`techniques/streaming-input`, `techniques/host-style-variables`, `techniques/model-context-updates`,
`techniques/no-refetch-on-remount`, `techniques/dev-loop`, and the pattern the design chose:
`patterns/list-filter-drill` or `patterns/record-viewer`.

## Steps

1. **Open the view before the first edit, and keep it open** (`techniques/dev-loop`).
   - A harness page with Vite hot reload, in a browser tab you can see. Look again after each
     change a person would notice.
   - ext-apps' basic-host 1.7.5 for the real handshake and sandbox. It hard-codes
     `http://localhost:8081/sandbox.html`, serves with bun, and only accepts a plain `http`
     embedding page on `localhost` or `127.0.0.1`.
   - Claude Desktop over stdio for a real host.
   - If you cannot see the view, say so. Never report it as seen.
2. **Start from a template, not from scratch.** On `@ryanhelms/mcp-kit`, copy its
   `templates/view/`: a Vite single-file build, a React page on the kit's `view/tokens.css`, tests,
   a size budget and a dev host page. Without the kit, follow `sdk/single-file-build` and
   `techniques/single-file-budget`. Either way it is a convention to copy, not a dependency.
3. **Connect through ext-apps `App`.** Use it directly with `@modelcontextprotocol/ext-apps/react`
   (`useApp`, `useHostStyles`, `useDocumentTheme`, `useAutoResize`), or through the kit's
   `connectView` and `ViewProvider`, which wrap it; use the names the kit's README documents.
   Either way:
   - `App.connect()` sends `ui/initialize`, then `ui/notifications/initialized`. Register
     listeners before it;
   - declare every display mode the view supports in `appCapabilities.availableDisplayModes` (spec
     MUST).
4. **Draw the loading states** (`techniques/loading-states`). A host may mount the frame when the
   call starts, so the view can be on screen for the whole call, which can take many seconds.
   - **Loading**: while the view has no input, or has its input and no result, draw a static
     skeleton in the shape of the content, in a `role="status"` region named for a screen reader
     ("Loading RFIs"). On the kit, `useToolResult().phase` is `waiting` or `pending` then, and
     `ViewSkeleton` draws the shape (`table`, `board`, `calendar`, `cards` or `detail`). Label it
     from `ui/notifications/tool-input-partial` when a host streams it; the spec says a view MUST
     NOT rely on partial arguments for anything critical (`techniques/streaming-input`).
   - **Nothing loops.** No spinner, no shimmer, no CSS `animation`, `@keyframes` or `infinite`
     anything. Check every component the view ships, not only the ones on screen: a busy button or
     a pulsing badge carries its loop in the view's CSS.
   - **Reading more**: draw the first page from the result and read the rest one page per app
     call, appending rows as pages land. On the kit, `useProgressivePages()` does this, but it
     reads through `<prefix>_view_fetch`, which only a `createToolTable` server has; on a plain
     `McpServer`, page through the view's own app-only tool. Draw the rows read,
     skeleton rows for the next page, and a status line ("Read 200 of 1,088"); a bar only when a
     real total is known (on the kit, `ViewProgress`).
   - **Empty**: the result arrived and holds no rows. Say so in words, never with the skeleton.
   - **Failed**: the result has `isError`, or a page failed. Show the tool's own text and Try
     again; after a failed page, keep the rows already read.
   - **Preparing**: when the vendor says the data is not ready yet, show that as its own state with
     a status line, a capped retry the view runs itself and a count of attempts. It is not failed.
   - **Refreshing**: keep the old content in place under a status line. Never blank it.
   - **Cancelled**: `ui/notifications/tool-cancelled` arrived. Say the request was cancelled.
5. **Draw from `structuredContent`** in `ui/notifications/tool-result`. Never parse the `content`
   text.
6. **Page, filter and drill with app-only tools** (`App.callServerTool`). Debounce input
   (`techniques/vendor-rate-limits`). Hosts may cut a large result, so keep the first result small
   and read the rest page by page. Keep state across a remount instead of fetching again
   (`techniques/no-refetch-on-remount`).
7. **Talk to the conversation through the host** (`spec/view-to-host-requests`).
   - "Ask about this": `ui/message` (`App.sendMessage`), as the person's message. Never ask for
     the assistant role; a careful host refuses it.
   - A selection the model should know: `ui/update-model-context` (`App.updateModelContext`), not
     a chat message. Each update replaces the last (`techniques/model-context-updates`).
   - A vendor link: `ui/open-link` (`App.openLink`). Never `window.open` or `target="_blank"` from
     the view: a host may sandbox the frame with no `allow-popups`, and then nothing opens
     (`playbooks/open-link-fails`). Check both a thrown error and `isError` on the answer.
   - `ui/download-file` is in ext-apps 1.7.5 but not in the 2026-01-26 spec. Use it only when
     `hostCapabilities.downloadFile` says the host supports it.
8. **Theme from the host** (`techniques/host-style-variables`).
   - Ship your own token CSS as the fallback (on the kit, `@ryanhelms/mcp-kit/view/tokens.css`),
     and copy the host's `styles.variables` onto your token names when the host sends any.
   - `applyDocumentTheme` sets `data-theme` on `<html>`. Scope the dark theme of your tokens under
     `:root[data-theme="dark"]` so the same call switches it.
   - On `ui/notifications/host-context-changed`, merge the partial context: theme, locale and
     time zone.
   - Hold text to AAA contrast (7:1; 3:1 for non-text marks).
9. **Respect the frame.**
   - Work inline at narrow width.
   - Ask for `fullscreen` with `ui/request-display-mode` only when the host context's
     `availableDisplayModes` lists it, and handle a reply naming a different mode.
   - With a flexible height (no fixed `height` in `containerDimensions`), do not size to the
     viewport (`100vh`): the size never settles (`playbooks/size-stuck`). The SDK reports size
     changes itself.
10. **Treat a write as a slow `tools/call`.** A host may hold it until the person confirms on the
    host's own card (`patterns/held-write-confirmation`).
    - The MCP SDK cancels a request after 60 s by default, so pass a longer `timeout` to
      `callServerTool` for a write (on the kit, `heldWrite()`).
    - While it waits, show "waiting for your confirmation in the chat".
    - If the timeout runs out, keep that message and read the stored outcome later.
    - Then show the real result, or the error from a cancel or an expiry.
    - Never draw your own confirmation as the authority.
11. **Clean up on `ui/resource-teardown`** (`App.onteardown`). It is a request: unsubscribe, abort
    fetches and clear timers, then answer, because the host waits for the answer.
12. **Set `lang` and a `<title>`**, and keep focus order and keyboard use working.
13. **Use buttons, never a form submit** (`playbooks/click-does-nothing`). A host may sandbox the
    frame with `allow-scripts` and no `allow-forms`. Then a `<form>` submit stops before any
    handler runs, even an `onSubmit` that calls `preventDefault()`, and Enter in a field and
    `requestSubmit()` do nothing too.
    - Use `<button type="button">` with a click handler. A `<button>` with no `type` is a submit
      button.
    - For Enter in a text field, a keydown handler calls the same function.

## Checks that can fail

- The template's size budget check exits non-zero over budget. Run the build and read its exit
  code.
- `lint_app(tool, resource, html)` reports bundle size, secrets, `lang`, title, contrast tokens,
  `no-animation` (the kit's own scanner) and `skeleton` (the `data-view-skeleton` mark the kit's
  `ViewSkeleton` draws) as pass or fail. A view that ships a component with a looping busy state
  fails `no-animation` even when it never shows it: report that failure, do not hide it. A view
  without the kit draws its own skeleton; add the `data-view-skeleton` mark to it, or report
  `skeleton` as a fail you checked by hand.
- View tests on a fake host. On the kit, `@ryanhelms/mcp-kit/testing/host`: `host.holdResult(input)`,
  then `checkPendingSkeleton(root, viewName)` returns `{ ok: true, violations: [] }`, then
  `held.release(result)` shows the content and `held.fail(text)` the failed state. Without the
  kit, a harness on `AppBridge` with a `null` client does the same (`techniques/dev-loop`). Add a
  test that a refresh keeps the old rows, and one that paging counts real rows. Watch each fail
  once. jsdom has no layout, CSP or iframe sandbox: check those in the browser.
- The built view, in a real browser inside a frame with exactly `sandbox="allow-scripts"`, sends
  the expected `tools/call` or `ui/message` for every control clicked and every Enter pressed. A
  jsdom pass does not show this.
- This prints nothing: `grep -rnE '<form|requestSubmit|type="submit"|window\.open|target="_blank"' src/`.
- This prints nothing outside token files: `grep -rnE '#[0-9a-fA-F]{3,8}\b' src/`.
- Screenshots in light and dark theme show the change.

## Never

- Call a vendor API from the view. The iframe holds no token, and a strict host's CSP allows it
  no network request.
- Bundle Node modules into the view. Validation of vendor data runs on the server.
- Embed a signed file link, or keep caller data in browser storage.
- Ship CSS hex values outside the token file, or a second copy of a component library.
- Loop anything while the view waits: no spinner, shimmer, `animation` or indeterminate bar, and no
  total the server did not report.

## Hand-offs

`mcp-app-developer:build-server` to change the contract, `mcp-app-developer:test` for host and
browser tests, and with `kb_diagnose` when the frame is blank or stuck,
`mcp-app-developer:review` before the PR.
