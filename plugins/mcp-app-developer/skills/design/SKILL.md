---
name: design
description: Decide how a rich answer should be drawn - a native CopilotKit component in a chat host you own, an MCP App on one MCP server, or plain text, with A2UI weighed against its own criteria - and shape the contract - outputSchema plus a mandatory text fallback, app-only tools, display mode, write policy, delegated access and data minimisation. Use before building anything visual for an MCP server or a CopilotKit chat, and when someone asks "which renderer should I use" or whether a view should span several MCP servers or systems. Not for writing server, view or host code (use build-server, build-view or host-agui).
allowed-tools: "Read Glob Grep ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_list mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_example mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_recipe"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-design
  when-to-use: Use before any MCP App, native card or A2UI work, when the surface, the server that owns the data, or the tool contract is not yet decided.
  argument-hint: "[what the person should see and do] [servers or systems involved]"
  compatibility: "Claude Code; the plugin's mcp-apps-kb MCP server (stdio), or Read and Grep on the bundle when the server is unavailable."
  invocation: "model-and-user"
  model: "inherit"
---

# Design an MCP App or a native card

Produce a short design record: the surface, the reason, the tool contract and the open questions.
Recommend; do not record a choice the person has not made.

## Ground the design in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_example`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. `kb_search`, then `kb_read` on each concept below that applies. Call `kb_example` for the
   connector: if `examples/<connector>-<app>` exists, the design agrees with it or says why not.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder), and say you used the fallback.
4. Cite the concept ID next to each claim it backs, so the answer names every concept it rests
   on (a plan usually rests on several), plus source ids. Name a gap instead of answering from
   memory.

## Read first

`patterns/one-server-one-app`, `patterns/native-override`, `patterns/text-fallback`,
`patterns/list-filter-drill`, `patterns/record-viewer`, `patterns/held-write-confirmation`,
`a2ui/when-to-consider`, `copilotkit/renderers`, `spec/overview`, `spec/security-model`,
`spec/visibility`, `spec/display-modes`, `techniques/dual-budget`, `techniques/app-only-tools`.

## Steps

1. **Ask which host draws it.** A native card exists only in a chat host you own, such as your own
   CopilotKit web chat. In a host you do not own (Claude, ChatGPT, VS Code and other MCP Apps
   hosts, `spec/overview`), the choices are an MCP App per server, and text.
2. **Count the servers whose data the view needs** (`patterns/one-server-one-app`).
   - More than one: a **native card in your host**, which holds every connection and does the
     join. An app may call only tools on the server it came from (the spec blocks cross-server
     calls for app-only tools), so one MCP App shows one server's data. The card can still lead
     into each server's own app with a follow-up question. In a host you do not own, give each
     server its own app and let the model combine the text.
   - Exactly one server: an **MCP App on that server**. It then works in every host that renders
     MCP Apps. A host you own may still draw it natively by its exact `resourceUri`
     (`patterns/native-override`).
   - An experience only your host needs, with no MCP server behind it: a native CopilotKit
     component.
   - A sentence or a short table answers it: plain text. Do not build an app for it.
3. **Weigh A2UI on its own criteria** (`a2ui/when-to-consider`). It suits a UI that is composed per
   question from a catalog your design system provides, and an agent that already speaks it. A
   fixed card stays a native component; a server-supplied view for every host stays an MCP App.
   Recommend it only when most of that page's conditions hold, and say which.
4. **Write the contract.**
   - The model tool returns `content` text that stands alone. The spec says a tool MUST return a
     meaningful `content` array even when a UI is available. Keep it within the model budget (for
     example 8 KB).
   - It returns `structuredContent`, declared by `outputSchema`, for the view. A host should keep
     `structuredContent` out of the model's context. Keep it within the UI budget
     (`techniques/dual-budget`).
   - The text fallback is mandatory. The server cannot see on each request whether the client
     renders UI, so every UI tool must make sense as text.
5. **List the app-only tools.** Paging, filtering and drill-down use tools with
   `_meta.ui.visibility: ["app"]`, so they cost no model turns. Each reads only what the view needs;
   name them, and nothing like a general call tool.
6. **Pick the display mode.** `inline` by default. `fullscreen` for boards, calendars and
   registers. The spec also defines `pip`. A view declares every mode it supports, and asks for one
   only when the host lists it in `availableDisplayModes`.
7. **Settle the writes** (`patterns/held-write-confirmation`):
   - an app's write is never run straight from the iframe. In a host you own, it becomes a stored
     proposal: the host draws the confirmation card outside the iframe, and on confirm runs exactly
     the stored call;
   - the host's policy for an app's write is **confirm** or **blocked**, under the same policy the
     model's writes meet. Never direct, even where the model could write directly and even when
     the person asks for "saved straight away" and owns the host: offer a quick confirmation card
     instead. Do not offer direct as a fallback, a narrow exception or an open question. This is
     the bundle's pattern, which the spec allows a host to require; say so, not that the spec
     demands it;
   - a write tool lists `"app"` in its visibility itself. Treat a tool without `readOnlyHint: true`
     as a write;
   - keep a server read-only unless writes are a decided feature for that system.
8. **Minimise the data.** The view sees only what the caller's own credential can read. Put in
   `structuredContent` only the fields the view draws. Signed file links are opened, never
   embedded.
9. **Name the URI and the CSP.**
   - The URI is `ui://<server>/<app>/v1` (`techniques/versioned-resource-uris`).
   - CSP domains are explicit hosts, never `*` (`spec/csp-and-permissions`).
   - A strict host may allow a view no network request at all. Design so the data arrives over
     the bridge: in the tool result and through app-only tools.

## The design record

```text
Surface:       native card in <host> | MCP App on <server> | text      (cite the concept)
Why not:       the other two, one line each
Model tool:    <prefix>_<name>, readOnlyHint, content summary sketch
outputSchema:  the fields the view draws
App-only:      <tool> (visibility ["app"]) per paging / filter / drill step
Resource:      ui://<server>/<app>/v1, display modes, CSP hosts, permissions
Writes:        none | <tool>, visibility includes "app", policy (confirm or blocked), grouping
Open:          questions for the person
```

## Checks that can fail

- Every tool the view calls belongs to the record's one server. A second server means the surface
  is wrong: make it a native card in a host you own.
- Every UI tool has a text fallback sample written out. A blank sample fails the design.
- No CSP entry is `*`, and every write names its policy: confirm or blocked.

## Never

- One MCP App that reads two servers, or an app-only tool that proxies to another server.
- A design that needs the model to see `structuredContent` to answer.
- A write that runs from the iframe, or a confirmation the app draws itself.

## Hand-offs

`mcp-app-developer:build-server` for the tools and resource, `mcp-app-developer:build-view` for the
HTML, `mcp-app-developer:native-ui` for a native card, `mcp-app-developer:host-agui` for changes to a
host that renders apps.
