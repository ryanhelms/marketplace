---
type: Technique
title: App-only tools instead of model turns
description: Mark the tools an app uses for paging, filtering, drill-down and refresh as visibility ["app"], so they never reach the model's tool list and a click costs no model turn.
tags: [mcp-apps, technique, visibility, performance, tokens, security]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:58:43Z"
stale_after: "2027-10-28T22:58:43Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
---

# App-only tools instead of model turns

**Every click in an app that needs data calls an app-only tool, not the
model.** Set `_meta.ui.visibility` to `["app"]`. The host keeps the tool out of
the model's tool list, and the app calls it directly. A filter change then
costs one vendor call and no tokens.

## Why

- **The spec guarantees the split.** A host MUST NOT include a tool in the
  agent's tool list when its visibility lacks `"model"`. It MUST reject an
  app's `tools/call` for a tool whose visibility lacks `"app"`. Cross-server
  calls are always blocked for app-only tools.[^mcp-apps-spec-2026-01-26]
- **The model's tool list stays short.** Every tool definition the model sees
  is input on every turn. Paging and drill-down tools are noise to it.
- **Answers stay fast.** A click answered by a tool call is one round trip. A
  click answered by the model is a whole turn.

## How

Register the tool with the ext-apps helper and set the visibility. The
`resourceUri` names the app that uses it.

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { cx } from "./vendor.js"; // your own vendor client

export function registerProgressAppTools(server: McpServer, appUri: string) {
  registerAppTool(server, "checklist_progress_page", {
    description: "One page of checklist progress in a project, for the progress app.",
    inputSchema: { project_id: z.string(), discipline: z.string().optional(), cursor: z.string().optional() },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: appUri, visibility: ["app"] } },
  }, async ({ project_id, discipline, cursor }) => {
    const page = await cx.checklistProgressPage(project_id, discipline, cursor);
    return {
      content: [{ type: "text", text: `${page.done} of ${page.total} checklists done` }],
      structuredContent: page,
    };
  });
}
```

The app calls it with `app.callServerTool`, which the host proxies to the same
server.[^ext-apps-1-7-5] The tool name is a sketch. Make a tool app-only only
when the model has no use for it.

| Tool kind | Visibility | Example |
|---|---|---|
| Opens the app; the model chooses it | `["model", "app"]` (the default, so omit it) | a `project_status` tool |
| Pages, filters, drills or refreshes | `["app"]` | a page tool like the sketch |
| Only the model may call it; an app must not | `["model"]` | a tool an app should never trigger |

## Measurable check

- **The model's list excludes them.** Dump the tool definitions the host sends
  the model for one run. No `["app"]` tool appears.
- **A click makes no model run.** With the network panel open, page through
  the app. Each page is one tool call proxied by the host, and no new model
  run starts.
- **Tokens per turn drop.** Compare the input tokens of the same question
  before and after you move the drill-down tools to `["app"]`.

## Pitfalls

- **Omitted visibility means both, in the spec.** A tool with no `visibility`
  is `["model", "app"]`.[^mcp-apps-spec-2026-01-26] A server that registers
  generated tools with no `_meta` lets an app on that server call any of them,
  writes included. Set visibility on every write.
- **"App-only" is not "trusted".** The model cannot call the tool, but a
  hostile app can, with any arguments it likes. Validate the input, run under
  the caller's identity, and mark reads `readOnlyHint: true`.
- **Check that your host enforces it.** `@ag-ui/mcp-apps-middleware` 0.1.2
  hides tools without `"model"` from the model, but its proxy for an app's
  `tools/call` calls the tool without reading its visibility.[^ag-ui-mcp-apps-middleware]
  A host built on it must add the check the spec requires.
- **Do not page through the model either.** Persuading the model to call a
  page tool for each page brings back the cost this technique removes.
- **Polling still spends the vendor's limit.** The ext-apps guide recommends
  `["app"]` tools for UI-driven actions such as updating state and
  polling.[^ext-apps-patterns-1-7-5] See
  [vendor rate limits](/techniques/vendor-rate-limits.md) before you poll.

## Related

- [Visibility](/spec/visibility.md).
- [List, filter, drill](/patterns/list-filter-drill.md).
- [One server, one app](/patterns/one-server-one-app.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Resource Discovery", Visibility (default, tools/list behaviour, tools/call behaviour, cross-server calls), and "Design Decisions" item 5. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `registerAppTool` in `dist/src/server/index.d.ts` and `App.callServerTool` in `dist/src/app.d.ts`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps `docs/patterns.md` at v1.7.5, "Tools that are private to Apps" and "Polling for live data". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
[^ag-ui-mcp-apps-middleware]: `dist/index.mjs` of @ag-ui/mcp-apps-middleware 0.1.2: tool discovery reads `_meta.ui.visibility`; the UI proxy allows `tools/call`, `resources/read`, `notifications/message` and `ping`, and its `tools/call` case calls `callTool` with no visibility check. https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
