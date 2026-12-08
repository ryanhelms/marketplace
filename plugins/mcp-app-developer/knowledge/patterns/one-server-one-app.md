---
type: Pattern
title: One server, one app
description: An MCP App shows and fetches data only from the server that serves it, and a view that joins several systems is a native card drawn by the host instead.
tags: [mcp-apps, pattern, architecture, visibility, cross-system]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:06:10Z"
stale_after: "2027-10-28T23:06:10Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
---

# One server, one app

**An MCP App draws data from one MCP server: the server that serves its `ui://`
resource.** Every tool the app calls lives on that same server. When a view
needs Procore, ACC and CxAlloy side by side, it is not an MCP App. Build it as
a native card in the host.

## Problem

A person asks for "project health across Procore, ACC and CxAlloy". It is
tempting to build one app that calls tools on all three servers. No host lets
that app work:

- The spec scopes `"app"` to the server connection that served the app. A host
  MUST reject an app's `tools/call` for a tool without `"app"` in its
  visibility, and "cross-server tool calls are always blocked for app-only
  tools".[^mcp-apps-spec-2026-01-26]
- `App.callServerTool` calls "the originating MCP server (proxied through the
  host)". Its parameters are a tool name and arguments; there is no field that
  names another server.[^ext-apps-1-7-5]

## Solution

Split by who owns the data:

| View shows | Build it as | Where it lives |
|---|---|---|
| One system's data (RFIs, a functional test, a Planner board) | An MCP App | That connector's MCP server |
| Two or more systems joined (project health, a cross-system timeline) | A native card | The host |

A cross-system card may still lead into each system's app. It sends a
follow-up question, and the model calls that system's UI tool. The join itself
happens in the host, which holds every connection.

## Structure

- **Server.** It registers the model-facing UI tool, its `ui://` resource, and
  the app-only tools the view needs.
- **View.** It keeps the names of the tools it may call in one constant. Every
  name in it is a tool on its own server.
- **Host.** It binds each rendered app to the server that served it, and
  proxies the app's tool calls only to that server.[^mcp-apps-spec-2026-01-26][^ext-apps-1-7-5]
- **Cross-system card.** A native component in the host, registered for its
  own activity type. It is not a `ui://` resource.

## When not to use

- **Never relax it for an MCP App.** The rule comes from the spec.
- **Do not hide a second vendor behind one connector.** A server that calls
  another vendor's API moves that vendor's credentials into the wrong server.
- **A host-only card is fine** when only your host needs the view. It will
  not render in other hosts, and it does not need to.

## Sketch

The view keeps its callable tools in one list, so a test can compare that list
with the server's own tool list.

```ts
// src/views/readiness/tools.ts: the only tools this view may call.
export const APP_TOOLS = [
  "cxalloy_checklist_progress",
  "cxalloy_list_tests",
  "cxalloy_location_tree",
] as const;
export type AppTool = (typeof APP_TOOLS)[number];
```

```ts
// src/views/readiness/main.ts
import { App } from "@modelcontextprotocol/ext-apps";
import type { AppTool } from "./tools.js";

const app = new App({ name: "CxAlloy readiness", version: "1.0.0" });

// Typed by AppTool, so a name that is not in the list does not compile.
export function callOwnTool(name: AppTool, args: Record<string, unknown>) {
  return app.callServerTool({ name, arguments: args });
}

await app.connect();
```

The tool names are illustrative. The test below checks every listed name
against the server's own tool list.

```ts
// test/one-server.test.ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isToolVisibilityAppOnly } from "@modelcontextprotocol/ext-apps/app-bridge";
import { APP_TOOLS } from "../src/views/readiness/tools.js";
import { listToolsInProcess } from "./helpers.js"; // your own in-memory client

test("the readiness view calls only its own server's app tools", async () => {
  const tools = new Map((await listToolsInProcess()).map((t) => [t.name, t]));
  for (const name of APP_TOOLS) {
    const tool = tools.get(name);
    assert.ok(tool, `${name} is not on this server`);
    const visibility = (tool._meta?.ui as { visibility?: string[] } | undefined)?.visibility;
    const readOnly = tool.annotations?.readOnlyHint === true;
    // The spec reads an omitted visibility as ["model", "app"]. This test is
    // stricter: it accepts the default only for a read; a write must list "app".
    assert.ok(visibility ? visibility.includes("app") : readOnly, `${name} does not allow "app"`);
  }
  // App-only tools are the usual case for paging and drill-down.
  assert.ok(APP_TOOLS.some((n) => isToolVisibilityAppOnly(tools.get(n)!)));
});
```

`listToolsInProcess` stands for your own helper that connects an SDK `Client`
to the server in memory. It is not an SDK function.

## Checks

- The test above passes, and it fails when you add a name the server does not
  list. Watch it fail once before you trust it.
- In the host's logs or network panel, every tool call the app makes goes to
  the server that served it.
- A design review asks "which systems does this view show?" If the answer is
  more than one, the view is a native card.

## Related

- [Visibility](/spec/visibility.md): the spec rule this pattern follows.
- [Native override](/patterns/native-override.md): how the host draws its own
  card for a known `resourceUri`.
- [App-only tools](/techniques/app-only-tools.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Resource Discovery", "Visibility", and "Design Decisions" item 5 ("`app` scope is per-server, preventing cross-server tool calls"): https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `App.callServerTool` in `dist/src/app.d.ts`, and `isToolVisibilityAppOnly` in `dist/src/app-bridge.d.ts`, @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
