---
name: review
description: Review an MCP App (server tools, ui:// resource and view) or a chat host change for MCP Apps - run lint_app, then a checklist covering security and CSP, the sandbox origin and its frames, delegated access and data minimisation, write policy (stored proposals confirmed on a card the host draws), AAA text contrast and design tokens, loading states (a static skeleton, real progress, no looping animation), performance budgets, URI versioning and reuse of a published helper package instead of copied code. Use before opening or approving a PR that adds or changes an MCP App or its host. Not for diagnosing a broken app (test) or designing one (design).
allowed-tools: "Read Glob Grep Bash ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_check"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-review
  when-to-use: Use before a PR that touches an MCP App, a view, or a chat's MCP Apps host is opened or approved.
  argument-hint: "[PR number | branch | path]"
  compatibility: "Claude Code with Node.js 20+ and Git; the plugin's mcp-apps-kb MCP server for lint_app, or Read and Grep on the bundle with the lint marked not run."
  invocation: "model-and-user"
  model: "inherit"
---

# Review an MCP App or host change

Report findings first, most severe first. Each finding names a file and line, the rule it breaks
and the concept ID behind the rule. A check you could not run is reported as **not run**, never as
a pass.

## Ground the review in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. `kb_read` the concepts below for the rules you apply.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder). Mark `lint_app` as not run.
4. Cite concept IDs and source ids. Name a gap instead of reviewing from memory.

## Read first

`spec/security-model`, `spec/csp-and-permissions`, `spec/visibility`, `sdk/server-helpers`,
`sdk/app-bridge`, `ag-ui/proxied-requests`, `copilotkit/overriding-the-renderer`,
`patterns/held-write-confirmation`, `patterns/one-server-one-app`, `patterns/text-fallback`,
`techniques/host-style-variables`, `techniques/versioned-resource-uris`,
`techniques/single-file-budget`, `techniques/dual-budget`, `techniques/vendor-rate-limits`,
`techniques/loading-states`. For a host change, also any architecture decision the project keeps
for hosting apps.

## Steps

1. Read the diff and the files it touches. Do not review from the PR description.
2. Run `lint_app(tool, resource, html)` for every UI tool the change adds or alters. It runs the
   plugin's own checks: bundle size, secrets, `lang` and title, contrast tokens, `no-animation`
   (the kit's own scanner) and `skeleton` (the `data-view-skeleton` mark the kit's `ViewSkeleton`
   draws). Every fail is a finding. A `no-animation` fail that comes only from a component
   library's busy spinner or pulse is still a fail: report where it comes from, never as a pass.
   `lint_app` does not run `@ryanhelms/mcp-kit`'s `checkViewInvariants` tool, resource and CSP
   rules yet, and its report says so: check those by hand (prefix, versioned URI, `outputSchema`,
   app-only tools hidden from the model, marked writes, explicit CSP hosts), and report them as
   your own findings, not as lint results.
3. Walk the checklist. Mark each row pass, fail or unknown, with the evidence.

## Checklist

**Security**
- CSP domains are explicit hosts: no `*`, no bare scheme, no `'unsafe-eval'`. No network access
  unless the view needs it.
- The HTML holds no token, secret or caller data. Permissions are only those the view uses.
- `ui/open-link` targets the server's own web hosts only. Signed file links are opened, never
  embedded.
- The view has no `<form>`, `type="submit"` or `requestSubmit`. A host may sandbox the frame with
  no `allow-forms`, so they do nothing there, and jsdom tests pass anyway
  (`playbooks/click-does-nothing`). Controls are buttons with click and Enter handlers.
- The view opens links only with `App.openLink`, never `window.open` or `target="_blank"`: a host
  may sandbox the frame with no `allow-popups`. Host side: the `ui/open-link` handler treats only a
  thrown error as failure, never the `null` a `noopener` `window.open` always returns
  (`playbooks/open-link-fails`).
- Host side: apps render on a separate sandbox origin, never the page's. The outer frame loads the
  proxy page by `src`, never `srcdoc`; the proxy page's inner frame has `allow-scripts` and only
  the flags the project decided on. `AppBridge` gets a `null` client. Messages are never posted to
  `"*"`. Model context from apps is marked untrusted.

**Delegated access**
- Every vendor call runs with the caller's own credential. No service credential on a view path.
- `structuredContent` holds only the fields the view draws.
- Host side: app calls go to the host's own routes, with the checks in `ag-ui/proxied-requests`
  ("What dedicated routes can add"), never through the agent as `__proxiedMCPRequest`. App calls
  share the person's vendor limit.

**Write policy**
- Every read tool sets `readOnlyHint: true`; anything without it is treated as a write.
- A write tool an app may call lists `"app"` in its `visibility` itself, and is switched on only
  where writes are a decided feature (on the kit, as its README says).
- Host side: an app's write becomes a stored proposal under the same policy as the model's
  writes, blocked or confirm. The host draws the card outside the iframe from what the backend
  stored, and confirm runs exactly the stored call (`patterns/held-write-confirmation`). A direct
  path for app writes is a finding unless the project recorded it as a decision.
- No path runs a write from the iframe or from arguments sent at confirm time.

**Text and design tokens**
- Text meets AAA contrast (7:1); non-text marks 3:1. Colours come from tokens, with the host's
  style variables mapped onto them (`techniques/host-style-variables`); no hex outside the token
  file.
- `lang` and `<title>` are set. Keyboard and focus work. Dark mode works.

**Loading** (`techniques/loading-states`)
- While the view has its input and no result, it draws a static skeleton in the content's shape,
  named for a screen reader. A view test holds the result (on the kit, `host.holdResult` and
  `checkPendingSkeleton`) and checks it.
- Nothing loops: no spinner, shimmer, `animation`, `@keyframes` or `infinite` in the view's
  shipped CSS, including components it ships but does not show.
- A bar appears only with a real total. The server reports progress only from real counts, with a
  `total` only when it knows one, and a single slow call reports none. A bar a change claims needs
  a test that shows it.
- Pages arrive through app-only calls, and the first result stays small. A failed page keeps the
  rows read and offers Try again.
- Loading, empty, failed and preparing are distinct; failed shows the tool's text; a refresh keeps
  the old content under a status line.

**Performance**
- The single-file bundle is within its budget. The model text stays within its budget (for example
  8 KB); the view's data within the UI budget, with a cursor beyond it.
- Paging, filtering and drill-down are app-only tools, debounced against vendor limits.
- A remount does not fetch again.

**Versioning and reuse**
- The URI is `ui://<prefix>/<view>/v<major>`. An incompatible change adds a new major and keeps
  the old one served.
- Source sets the nested `_meta.ui.resourceUri` and never writes the flat `_meta["ui/resourceUri"]`
  by hand. ext-apps 1.7.5's `registerAppTool` mirrors the nested key into the flat one, so the flat
  key in `tools/list` output is not a finding.
- Registration comes from a published package (`@ryanhelms/mcp-kit` or ext-apps' own server
  helpers), never from code copied between servers. Nothing reaches a sibling repo by path.
- Host only: the browser bundle holds one zod, pinned to CopilotKit and AG-UI's version.

## Checks that can fail

```bash
grep -rn '"ui/resourceUri"' src                                    # prints nothing
grep -rnE '<form|requestSubmit|type="submit"' src                  # a view: prints nothing
grep -rnE 'window\.open|target="_blank"' src                       # a view: prints nothing
grep -rnE '@keyframes|animation(-name)?[[:space:]]*:|infinite' src   # a view's own source: prints nothing
grep -rn "\.\./mcp-kit" --include='*.json' --include='*.ts' --include='*.mjs' .   # prints nothing
npm ls zod                                                         # host: one copy
```

## Never

- Approve with a lint or gate you did not run, or report "not run" as a pass.
- Accept a write path that skips the policy, or an app write that runs without the confirm the
  policy names, because the tool looks low-risk.
- Change code during the review unless the person asked for fixes. Then fix through the skill that
  owns the code.

## Hand-offs

`mcp-app-developer:build-server`, `mcp-app-developer:build-view` or `mcp-app-developer:host-agui`
for fixes, `mcp-app-developer:test` for a missing negative test.
