---
type: Technique
title: Dual budget, compact text for the model and structured content for the view
description: Give the model a short text summary inside a small model budget and give the app whole rows in structuredContent inside a separate, larger UI budget, with a cursor for the rest.
tags: [mcp-apps, technique, tokens, budget, structured-content, ag-ui]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:58:43Z"
stale_after: "2027-10-28T22:58:43Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: mcp-spec-tools
    resource: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
    title: "MCP specification 2025-11-25: Tools"
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
---

# Dual budget: compact text for the model, structured content for the view

**One tool result, two readers, two size limits.** The `content` text is the
model's copy: a summary inside a small model budget. `structuredContent` is
the app's copy: whole rows inside a larger UI budget, cut at a row boundary,
with a cursor for the rest. Neither copy leaks into the other's path.

## Why

- **The MCP Apps spec separates them.** `content` is the "text representation
  for model context and text-only hosts". `structuredContent` is "structured
  data optimized for UI rendering (not added to model
  context)".[^mcp-apps-spec-2026-01-26]
- **A host can send both halves to the model.** When a result has
  `structuredContent`, `@ag-ui/mcp-apps-middleware` 0.1.2 gives the model a JSON
  string holding both `content` and `structuredContent`.[^ag-ui-mcp-apps-middleware]
  So the split holds only if the host keeps `structuredContent` away from the
  model.

## How

| Half | Limit | Shape | Cut how |
|---|---|---|---|
| `content` text | Small; the sketch uses 8 KB | Answer first, figures from the vendor's `total`, top items with ids | Write it short; never cut mid-sentence |
| `structuredContent` | Larger; the sketch uses 64 KB | Rows plus `nextCursor` and `truncated` | Drop whole rows from the tail; hand back a cursor |

No source sets either number. Pick both as a team and write them down.

Declare `outputSchema` for the app's half. In the core MCP spec, a server that
declares one MUST return structured results that conform to it, and clients
SHOULD validate them.[^mcp-spec-tools]

```ts
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

const MODEL_BUDGET = 8 * 1024;
const UI_BUDGET = 64 * 1024;
const bytes = (v: unknown) => Buffer.byteLength(typeof v === "string" ? v : JSON.stringify(v), "utf8");

/** Fit whole rows into the UI budget; the rest is reached with the cursor. */
export function dualBudget<Row>(
  summary: string,
  rows: Row[],
  makeCursor: (nextIndex: number) => string,
  extra: Record<string, unknown> = {},
): CallToolResult {
  if (bytes(summary) > MODEL_BUDGET) throw new Error("summary over the model budget");
  const fits = (n: number) =>
    bytes({ ...extra, rows: rows.slice(0, n), truncated: true, nextCursor: "x".repeat(64) }) <= UI_BUDGET;
  let low = 0;
  let high = rows.length;
  while (low < high) {                 // binary search on the row count
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid; else high = mid - 1;
  }
  const truncated = low < rows.length;
  return {
    content: [{ type: "text", text: summary }],
    structuredContent: {
      ...extra,
      rows: rows.slice(0, low),
      truncated,
      ...(truncated ? { nextCursor: makeCursor(low) } : {}),
    },
  };
}
```

## Measurable check

- **Model half.** A test asserts `Buffer.byteLength(text)` is within the model
  budget for the largest fixture.
- **UI half.** The same test asserts `JSON.stringify(structuredContent)` is
  within the UI budget, and that `nextCursor` is present whenever `truncated` is
  true.
- **Neither leaks.** Capture one run in your host: the model's tool result
  holds the summary only, and the app receives the rows.
- **Tokens.** Compare the input tokens of the next model turn with and without
  `structuredContent` in the result. When the host keeps the split, they match.

## Pitfalls

- **This departs from a core-spec SHOULD, on purpose.** The core spec says a
  tool that returns structured content SHOULD also return the serialized JSON
  in a text block.[^mcp-spec-tools] A summary is not that JSON. A client that
  reads only `content` gets the summary, which is the point; say so in the
  tool's description.
- **Counting from a cut page.** The length of a page that was cut to fit is
  not the collection's size. Quote the vendor's `total` only when the vendor
  sent one.
- **`structuredContent` with no schema.** Without `outputSchema`, nothing
  catches a renamed field before the app breaks.
- **A host smaller than your UI budget.** A host may take less than you
  send. Size the UI half to the smallest host you target, and rely on the
  cursor beyond it.
- **Middleware in front of the model.** If you adopt
  `@ag-ui/mcp-apps-middleware`, check what it sends the model for app tools, or
  you pay for the rows twice.

## Related

- [Text fallback](/patterns/text-fallback.md): what the model half must say.
- [List, filter, drill](/patterns/list-filter-drill.md): how the cursor is used.
- [MCP Apps middleware](/ag-ui/mcp-apps-middleware.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Data Passing", Best Practices for `content`, `structuredContent` and `_meta`. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-spec-tools]: MCP specification 2025-11-25, Tools: "Structured Content" (a tool returning structured content SHOULD also return the serialized JSON in a TextContent block) and "Output Schema" (servers MUST conform; clients SHOULD validate). https://modelcontextprotocol.io/specification/2025-11-25/server/tools
[^ag-ui-mcp-apps-middleware]: `dist/index.mjs` of @ag-ui/mcp-apps-middleware 0.1.2: with `structuredContent` present, the tool result the model reads is `JSON.stringify({content, structuredContent})`. https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
