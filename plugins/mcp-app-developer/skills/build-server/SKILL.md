---
name: build-server
description: Add MCP App support to an MCP server - a UI tool with outputSchema and a text fallback, a versioned ui:// resource with its CSP, and app-only tools for paging and drill-down - either with the optional @ryanhelms/mcp-kit apps export (defineView, prepareViews, registerViews and its startup invariants) or with ext-apps' own registerAppTool and registerAppResource, never a hand-copied implementation. Use when asked to add an app or view to any MCP server, such as a Procore, ACC, CxAlloy or Microsoft 365 connector, or your own. Not for the view's HTML (build-view), a chat host (host-agui), or choosing whether an app is the right surface (design).
allowed-tools: "Read Glob Grep Bash Edit Write ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_example mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_recipe mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-build
  when-to-use: Use once the design names one server and its contract, to register the UI tool, the ui:// resource and the app-only tools on that server.
  argument-hint: "[server repo] [view name]"
  compatibility: "Claude Code with Node.js 20+ and Git, in an MCP server repository; the plugin's mcp-apps-kb MCP server, or Read and Grep on the bundle."
  invocation: "model-and-user"
  model: "inherit"
---

# Add an MCP App to a server

Register one view on one server: the model tool, its `ui://` resource and its app-only tools.
Registration comes from a published package, never from code copied between servers. Two paths
work: the optional helper kit `@ryanhelms/mcp-kit` (https://github.com/ryanhelms/mcp-kit, a
public package on GitHub Packages; GitHub Packages still needs `@ryanhelms:registry=https://npm.pkg.github.com`
and a token with `read:packages` to install it), or ext-apps' own server helpers. The server keeps only vendor-specific code.

## Ground the work in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read,mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. `kb_search`, then `kb_read` on the concepts below. `kb_example` for the connector's example.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder), and say you used the fallback.
4. Cite the concept ID next to each claim it backs, so the answer names every concept it rests
   on (a plan usually rests on several), plus source ids. Name a gap instead of answering from
   memory.

## Read first

`sdk/server-helpers`, `spec/tool-metadata`, `spec/ui-resource`, `spec/csp-and-permissions`,
`spec/visibility`, `spec/capability-negotiation`, `techniques/versioned-resource-uris`,
`techniques/app-only-tools`, `techniques/dual-budget`, `techniques/vendor-rate-limits`,
`patterns/text-fallback`, `patterns/list-filter-drill`.

## Steps

1. **Work on a branch** of the server repo. Read the repo's own `CLAUDE.md` or `AGENTS.md` first.
2. **Pick the registration path**, and say which one you chose.
   - **With `@ryanhelms/mcp-kit`.** Check what is installed, from the server repo:

     ```bash
     npm ls @ryanhelms/mcp-kit
     node --input-type=module -e "await import('@ryanhelms/mcp-kit/apps'); console.log('apps export present')"
     ```

     Read the installed version's README (`node_modules/@ryanhelms/mcp-kit/README.md`, or
     https://github.com/ryanhelms/mcp-kit#readme) and use exactly the API it documents. In 0.1.0 a
     view is declared with `defineView`; `prepareViews` runs `checkViewInvariants` once at startup
     and throws on every problem it finds; `registerViews` registers the views on any `McpServer`.
     A server built on the kit's `createToolTable` gets a generated `<prefix>_view_fetch` tool for
     the endpoints each view declares; on a plain `McpServer`, extra app tools go in `appTools`.
     The README is the authority for names and shapes.
   - **Without the kit.** Use ext-apps' helpers, pinned exactly (`sdk/server-helpers`). From
     `@modelcontextprotocol/ext-apps/server` 1.7.5: `registerAppTool(server, name, config, callback)`,
     `registerAppResource(server, name, uri, config, readCallback)`, `RESOURCE_MIME_TYPE`
     (`text/html;profile=mcp-app`) and `getUiCapability(clientCapabilities)`. You then write the
     checks the kit would run at startup as tests of your own (see "Checks that can fail").
3. **Declare the view**:
   - **The model tool.** Its name carries the server's prefix. `_meta.ui.resourceUri` is
     `ui://<server>/<view>/v<major>`. It has an `outputSchema`. Its `content` text stands alone
     within the model budget (for example 8 KB). Its `structuredContent` matches the
     `outputSchema` within the UI budget (`techniques/dual-budget`).
   - **The resource.** A `ui://` URI and mimeType `text/html;profile=mcp-app`. The HTML comes from
     the view's single-file build (`mcp-app-developer:build-view`). `_meta.ui.csp` lists explicit
     hosts only, in `connectDomains`, `resourceDomains`, `frameDomains` and `baseUriDomains`.
     Declare only the `permissions` the view uses. Set `prefersBorder` explicitly, as the spec
     recommends.
   - **The app-only tools**, with `_meta.ui.visibility: ["app"]`, for paging, filtering and
     drill-down. Each reads only what the view needs. Never expose a general call tool to apps.
4. **Mark reads and writes.**
   - Every read tool sets `readOnlyHint: true`. A host may treat any tool without it as a write
     and hold it for confirmation (`patterns/held-write-confirmation`), so a read without it can
     go down the write path.
   - A write tool an app may call lists `"app"` in its `visibility` itself. The spec reads an
     omitted visibility as `["model", "app"]`; relying on that default for a write is how a write
     reaches a view by accident.
   - Keep a server read-only unless writes are a decided feature. On the kit, switch writes on as
     its README says (`writesEnabled` in 0.1.0).
5. **Keep the HTML free of data.** The resource is the same for every caller, and a host MAY
   prefetch and cache it (spec). Data arrives only through the tool result and app-only tools.
6. **Mind the vendor** (`techniques/vendor-rate-limits`). Page on the server, debounce app-only
   calls, cache reads per caller, and open signed file links instead of embedding them.
7. **Keep the server's own zod.** Do not move a server's zod as part of this work. The kit takes
   JSON Schema for `inputSchema` and `outputSchema` from a zod 3 server; its README says which
   paths need zod 4.
8. **Run it locally** the fastest way the bundle gives (`techniques/dev-loop`): a harness page,
   ext-apps basic-host, then Claude over stdio.

## Checks that can fail

- **On the kit:** the server starts, and `prepareViews` runs the view invariants. In 0.1.0 they
  refuse a missing prefix, an unversioned URI, a model tool without an object `outputSchema`, a
  visible app-only tool, an unmarked write, a `*` or scheme-only CSP entry and a declared
  endpoint that does not exist. `no-animation` only logs unless `refuseAnimation: true`. The README states the exact
  set.
- **Without the kit:** tests of your own assert the same rules: the prefix, the versioned URI, the
  `outputSchema`, app-only tools absent from the model's `tools/list`, explicit CSP hosts, and a
  text fallback for every UI tool (`patterns/text-fallback`, `patterns/one-server-one-app`).
- `lint_app(tool, resource, html)` reports the plugin's own checks (bundle size, secrets, `lang`
  and title, contrast tokens, `no-animation` and `skeleton`) as pass or fail. Fix each fail. It
  does not call the kit's `checkViewInvariants` tool, resource and CSP rules yet, and says so: the
  startup invariants or your own tests are what apply those rules.
- Contract tests: on the kit, `callView` and `readViewResource` from `@ryanhelms/mcp-kit/testing`
  assert the summary, the data against the schema and its budget, the mimeType, the HTML and a
  minimal CSP. Without the kit, an in-memory SDK client asserts the same. Watch each new assertion
  fail once before trusting it.
- These print nothing:

  ```bash
  grep -rn '"ui/resourceUri"' src          # the deprecated flat key, written by hand
  grep -rn "\.\./mcp-kit" --include='*.json' --include='*.ts' --include='*.mjs' .
  ```

  ext-apps 1.7.5's `registerAppTool` copies `_meta.ui.resourceUri` into the deprecated flat
  `_meta["ui/resourceUri"]` for older hosts. Seeing the flat key in `tools/list` output is
  therefore expected; writing it in source is not.
- The repo's own full gate exits 0. Read the exit code from the command, not through a pipe.

## Never

- Copy view registration, budgets or invariants into a server, or reach a shared package by
  sibling path.
- Change a view incompatibly under the same URI. Add `v2` and keep `v1` served.
- Expose a general call tool to apps, or let an app-only tool read another server.
- Put a token, a secret or caller data in the HTML resource.

## Hand-offs

`mcp-app-developer:build-view` for the HTML, `mcp-app-developer:test` for contract and host tests,
`mcp-app-developer:review` before the PR, `mcp-app-developer:design` if the contract is still open.
