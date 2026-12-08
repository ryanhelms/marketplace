---
type: Pattern
title: List, filter, drill
description: One model-facing tool opens a list view with a compact summary, and app-only tools page, filter and open one record without another model turn.
tags: [mcp-apps, pattern, app-only-tools, paging, procore, acc, cxalloy]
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

# List, filter, drill

**Give the model one tool that opens the list. Give the view app-only tools for
everything after that.** The model reads a short summary and the first page.
The person pages, filters and opens records in the view, and none of those
clicks costs a model turn.

## Problem

Connector lists are long. A server usually caps the size of each answer it
returns to the model, so a page holds only a few rows. Vendor APIs also limit
how many requests you can make, and every tool call on the stack shares that
allowance.

If every filter change goes back through the model, each click costs a model
turn, adds latency, and spends the vendor allowance on rows nobody looks at.

## Solution

Use three kinds of tool on the same server:

| Tool | Visibility | Returns |
|---|---|---|
| The **open** tool, for example `procore_rfi_aging` | omitted, which means `["model", "app"]` | Text: the counts and the top items. `structuredContent`: the first page, the facet counts and the next page number |
| The **page** tool, for example `procore_rfi_page` | `["app"]` | One page for a filter, and the next page number |
| The **get** tool, for example `procore_rfi_get` | `["app"]` | One record for the detail drawer |

The spec makes this work:

- A host MUST leave a tool out of the agent's tool list when its visibility
  lacks `"model"`.[^mcp-apps-spec-2026-01-26]
- Views fetch fresh data by calling tools, and `visibility: ["app"]` keeps
  those tools hidden from the model.[^mcp-apps-spec-2026-01-26]
- The view calls them with `App.callServerTool`. A tool error comes back as
  `isError: true`, not as a thrown error.[^ext-apps-1-7-5]

Mark every one of these tools `readOnlyHint: true`. A host that holds writes
for confirmation may treat a tool without it as a write.

Filters run on the server, against the vendor's own query parameters. The view
never filters a cut page and presents it as the whole list. Page the way the
vendor does: if its API takes a page number and a page size, pass those
through rather than inventing a cursor.

## Structure

1. The model calls the open tool. The host renders the view and sends it the
   tool input and the result.
2. The view draws the facets and the first page from `structuredContent`.
3. A filter change waits for the person to stop typing, then calls the page
   tool once (see [vendor rate limits](/techniques/vendor-rate-limits.md)).
4. A row click calls the get tool and opens a drawer. The list stays where it
   was.
5. "Ask about this" sends one `ui/message` with the record's id and title. Only
   then does the model run again.

## When not to use

- **The whole list fits in one answer** (a few dozen rows inside the UI
  budget). Send all rows in `structuredContent` and filter in the view.
- **The model must reason over every row**, for example "which subcontractor
  is late most often". A server tool should compute the figure. The view cannot
  hand the model a complete list it never had.
- **The list mixes systems.** See [one server, one app](/patterns/one-server-one-app.md).

## Sketch

Server side, with the ext-apps server helpers on the base SDK's `McpServer`.
`rfis` stands for your own vendor client, and the tool names are illustrative.

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { rfis } from "./vendor.js";

const VIEW = "ui://procore/rfi-aging/v1";
const filter = {
  projectId: z.string(),
  status: z.enum(["open", "closed", "draft"]).optional(),
  assigneeId: z.string().optional(),
  minAgeDays: z.number().int().min(0).optional(),
};

export function registerRfiAging(server: McpServer) {
  registerAppTool(server, "procore_rfi_aging", {
    title: "RFI aging",
    description: "Overdue and ageing RFIs on one Procore project, grouped by age.",
    inputSchema: filter,
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: VIEW } },
  }, async (args) => {
    const page = await rfis.page(args, { page: 1 });
    return {
      content: [{ type: "text", text: page.summaryText }], // counts and the top five
      structuredContent: { rows: page.rows, facets: page.facets, nextPage: page.nextPage },
    };
  });

  registerAppTool(server, "procore_rfi_page", {
    description: "Next page of RFIs for the aging view.",
    inputSchema: { ...filter, page: z.number().int().min(1).optional() },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: VIEW, visibility: ["app"] } },
  }, async ({ page: pageNumber, ...args }) => {
    const page = await rfis.page(args, { page: pageNumber ?? 1 });
    return {
      content: [{ type: "text", text: `${page.rows.length} RFIs` }],
      structuredContent: { rows: page.rows, nextPage: page.nextPage },
    };
  });

  registerAppTool(server, "procore_rfi_get", {
    description: "One RFI with its replies, for the detail drawer.",
    inputSchema: { projectId: z.string(), rfiId: z.string() },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: VIEW, visibility: ["app"] } },
  }, async ({ projectId, rfiId }) => {
    const rfi = await rfis.get(projectId, rfiId);
    return { content: [{ type: "text", text: rfi.subject }], structuredContent: rfi };
  });
}
```

View side. The view keeps the filter in its own state and calls the page tool.
Register the listeners before `connect()`, or the first notification can be
missed.[^ext-apps-1-7-5]

```ts
import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "RFI aging", version: "1.0.0" });
let filterState: Record<string, unknown> = {};
let timer: ReturnType<typeof setTimeout> | undefined;

app.addEventListener("toolinput", ({ arguments: args }) => { filterState = { ...args }; });
app.addEventListener("toolresult", (result) => renderPage(result.structuredContent));

export function onFilterChange(patch: Record<string, unknown>) {
  filterState = { ...filterState, ...patch };
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const result = await app.callServerTool({ name: "procore_rfi_page", arguments: filterState });
    if (result.isError) return showFailed(result.content);
    renderPage(result.structuredContent);
  }, 300);
}

export async function openRfi(rfiId: string) {
  const result = await app.callServerTool({
    name: "procore_rfi_get",
    arguments: { projectId: filterState.projectId, rfiId },
  });
  if (!result.isError) openDrawer(result.structuredContent);
}

await app.connect();
// renderPage, showFailed and openDrawer are this view's own render functions.
```

## Checks

- **No model turn on a filter.** Change a filter with the page's network panel
  open. You see one app tool call and no new model run.
- **One vendor call per settled filter.** Type a ten-letter search. The server
  log shows one tool call, not ten.
- **The model never sees the page tools.** The tool list the model receives
  has no `procore_rfi_page` or `procore_rfi_get`.
- **The summary stays small.** A test asserts that the open tool's text is
  under your model budget (for example 8 KB) for the largest fixture.

## Related

- [App-only tools](/techniques/app-only-tools.md) and
  [dual budget](/techniques/dual-budget.md).
- [Record viewer](/patterns/record-viewer.md): the drawer, done as its own view.
- [Procore RFI aging](/examples/procore-rfi-aging.md) and
  [CxAlloy commissioning readiness](/examples/cxalloy-commissioning-readiness.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Visibility" under "Resource Discovery", and "Interactive Updates" under "Data Passing": https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `App.callServerTool` (the `isError` note) and the "Register handlers before calling connect" notes in `dist/src/app.d.ts`; `registerAppTool` in `dist/src/server/index.d.ts`, @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
