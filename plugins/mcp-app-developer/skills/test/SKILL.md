---
name: test
description: Test an MCP App and its host, and diagnose one that fails - server contract tests (with @ryanhelms/mcp-kit's testing export or an in-memory SDK client), view tests on a fake host (and what jsdom cannot show), a harness page, ext-apps basic-host and Claude Desktop, browser checks of a chat host against a fake MCP server, negative security tests for the sandbox and app writes, and kb_diagnose playbooks for a blank iframe, a CSP violation, a 401 on resource fetch, an app that re-asks the question, a stuck size, a theme mismatch, a click that does nothing or a link that will not open. Use when writing tests for an app or host change, or when an app renders wrong or not at all. Not for a code review (review).
allowed-tools: "Read Glob Grep Bash Edit Write ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_diagnose mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_recipe mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_lifecycle mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-testing
  when-to-use: Use when adding tests for a server view, a view, or a host change, and first whenever an app is blank, blocked, unauthorised, mis-sized, mis-themed, repeats the question, ignores a click or fails to open a link.
  argument-hint: "[symptom | server repo | host repo]"
  compatibility: "Claude Code with Node.js 20+ and Git; a browser tab you can see, or the repo's own browser harness; the plugin's mcp-apps-kb MCP server, or Read and Grep on the bundle."
  invocation: "model-and-user"
  model: "inherit"
---

# Test and diagnose MCP Apps

Prove each layer with a check that can fail, and diagnose a failure from the bundle's playbooks
before guessing.

## Ground the work in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_diagnose,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. For a symptom, call `kb_diagnose(symptom)` first. Otherwise `kb_search`, then `kb_read`.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder), and say you used the fallback.
4. Cite concept IDs and source ids. Name a gap instead of answering from memory.

## Read first

`techniques/dev-loop`, `spec/lifecycle`, `spec/security-model`, `sdk/app-bridge`,
`copilotkit/builtin-mcp-apps-renderer`, `ag-ui/proxied-requests`,
`patterns/held-write-confirmation`, and the playbook that matches the symptom.

## Diagnose a failing app

| Symptom | Playbook |
|---|---|
| empty white box where the app should be | `playbooks/blank-iframe` |
| console reports a refused connection, script or style | `playbooks/csp-violation` |
| `resources/read` or an app `tools/call` returns 401 | `playbooks/resource-401` |
| the app sends the person's question again | `playbooks/app-reasks-question` |
| the frame stays tiny, or keeps growing | `playbooks/size-stuck` |
| wrong colours, or light content in dark mode | `playbooks/theme-mismatch` |
| a button, Search or Book does nothing | `playbooks/click-does-nothing` |
| a link reports a failure though the tab opened, or opens nothing | `playbooks/open-link-fails` |

Follow the playbook's order, and say what each result means before moving on. When the person runs
the checks, give them the steps; do not claim you ran them. Start where the playbook starts: the
host page's Console, with the frame's context selected, and the Network panel, filtered to the
request that reads the resource.

- **Name the host first.** Claude Desktop, ext-apps basic-host, a CopilotKit chat on its built-in
  renderer and a chat with its own renderer fail in different places.
- **To tell a view fault from a host fault**, run the same view in ext-apps basic-host 1.7.5
  (`techniques/dev-loop`). Its sandbox page is fixed at `http://localhost:8081/sandbox.html`, it
  runs under bun, and its sandbox refuses to start unless the embedding page is plain `http` on
  `localhost` or `127.0.0.1`, so basic-host behind an `https` reverse proxy shows a blank frame.
  Its CSP is looser than a strict host's: a view that fails there is at fault, and one that works
  there may still break under a stricter host.
- **On a CopilotKit chat**, a `resources/read` sent through the agent as
  `forwardedProps.__proxiedMCPRequest` means the built-in renderer drew the app. It runs as the
  agent the chat configuration names, else `default`, which may carry no token
  (`copilotkit/builtin-mcp-apps-renderer`, `playbooks/resource-401`).
- **A fetch that succeeds but stays blank**, check in this order (`playbooks/blank-iframe`):
  1. the resource's mimeType is `text/html;profile=mcp-app`, with `text` or `blob` content;
  2. the sandbox proxy page loaded from its own origin, the page's `frame-src` allows that origin,
     and the proxy's `frame-ancestors` allows the page;
  3. the proxy sent `ui/notifications/sandbox-proxy-ready`, and the host answered with
     `ui/notifications/sandbox-resource-ready` carrying the HTML;
  4. the app's own policy did not block its script. Under the spec's default policy only inline
     script runs, so a view that loads its script from elsewhere is blank: it must be a
     single-file build;
  5. the view sent `ui/initialize` and `ui/notifications/initialized`. The host sends nothing,
     tool input included, before `initialized`.

## Test each layer

1. **Server contract.** On `@ryanhelms/mcp-kit`, `callView` and `readViewResource` from
   `@ryanhelms/mcp-kit/testing` assert the summary, the data against the schema, the mimeType, the
   HTML and a minimal CSP. Without the kit, an SDK `Client` connected in memory asserts the same.
   Assert that app-only tools are absent from the model's tool list.
2. **View.** A fake host on `AppBridge` with a `null` client covers states, paging, model context,
   follow-ups and teardown (on the kit, `@ryanhelms/mcp-kit/testing/host`, with `holdResult` and
   `checkPendingSkeleton` for the loading state). jsdom has no layout, no CSP and no iframe
   sandbox. Test those in a browser.
   - **jsdom cannot catch a form submit.** A host may sandbox the frame with `allow-scripts` and no
     `allow-forms`, so a `<form>` submit stops before any handler runs. Under jsdom the submit
     fires, and the test passes (`playbooks/click-does-nothing`).
   - So before calling a view done, render the built file in a real browser inside a frame with
     exactly `sandbox="allow-scripts"`. Click every control and press Enter in every field, and
     assert that the expected `tools/call` or `ui/message` left the frame. A check that a click
     "did nothing wrong" passes for nothing.
3. **Interactive** (`techniques/dev-loop`).
   - A harness page with Vite hot reload.
   - ext-apps' basic-host 1.7.5 for the real handshake and sandbox.
   - Claude Desktop over stdio.
   - Other inspectors, such as MCPJam, only as far as the bundle covers them; otherwise name the
     gap.
4. **A chat host.** A fake MCP server gains a UI tool and a `ui://` resource. Run the chat locally
   and look at it in a browser tab you can see.
5. **Host `ui/open-link`.** The test's `window.open` double returns `null`, as a browser does with
   `noopener`, and the handler still answers success. Only a thrown error is a failure
   (`playbooks/open-link-fails`). A double that returns a window object hides that bug.
6. **Negative security tests for a host**, each watched failing first:
   - an app's undeclared `fetch` is blocked, and the fake server logs no request;
   - from inside an app, reading `parent.document`, the proxy's document, `sessionStorage` or
     `document.cookie` fails;
   - a request to the host's confirm route from inside the frame fails;
   - app calls are refused, with no call reaching the server, for: no credential, another
     person's thread, an unlisted tool, a tool without `"app"`, a write with an omitted
     visibility (if the host's rule refuses it), arguments failing `inputSchema`, an undeclared
     `ui://` URI, a server with writes switched off, and a blocked policy;
   - a `confirm` write returns `pending`, and the fake server records no write until the confirm
     (`patterns/held-write-confirmation`);
   - a tool the model may run directly still needs a confirm from an app, if that is the host's
     policy;
   - the confirm runs the stored arguments even if the frame later sends different ones;
   - cancel and expiry answer the app with an error; an unticked call in a grouped card does not
     run; a second confirm of one action id runs nothing.

## Checks that can fail

- Read every exit code from the command itself. After a pipe use `${PIPESTATUS[0]}` in bash, or
  write the output to a log file first.
- A browser check proves the frame loaded (it saw `ui/notifications/initialized`) before it
  asserts anything inside it. A check against a frame that never opened passes for nothing.
- Revert each new guard once, see its test fail, then restore it.

## Never

- Loosen a CSP to `*`, add `allow-same-origin` to a frame on the page's own origin, or render app
  HTML by `srcdoc` on the page's origin to make a test pass.
- Treat a jsdom pass as proof of CSP or sandbox behaviour, or of a control working.
- Report a check as seen when the browser could not reach the page. Say so and use the repo's own
  browser harness instead.

## Hand-offs

`mcp-app-developer:build-server` or `mcp-app-developer:build-view` to fix what a test found,
`mcp-app-developer:host-agui` for host fixes, `mcp-app-developer:kb` when a playbook is missing or
wrong.
