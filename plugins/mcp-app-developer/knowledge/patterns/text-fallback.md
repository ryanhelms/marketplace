---
type: Pattern
title: Text fallback
description: Every tool that declares a UI also returns a complete, compact text answer, so terminal hosts, failed renders and the model all get something useful.
tags: [mcp-apps, pattern, graceful-degradation, text, model-context]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:06:10Z"
stale_after: "2027-10-28T23:06:10Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: mcp-spec-tools
    resource: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
    title: "MCP specification 2025-11-25: Tools"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
---

# Text fallback

**Write the text answer first, as if no UI existed.** Then add
`structuredContent` for the view. The text is what the model reads, what a
terminal client prints, and what the host shows when the iframe fails. It must
answer the question on its own.

## Problem

A UI tool is called in many places that never show its view:

- **Hosts without MCP Apps.** The spec says such a host treats the tool as a
  standard tool, a "text-only fallback".[^mcp-apps-spec-2026-01-26] A terminal
  client is one.
- **The model, always.** `structuredContent` is "not added to model context";
  the model works from `content`.[^mcp-apps-spec-2026-01-26]
- **Failed renders.** A blocked script, a 401 on the resource or a timeout
  leaves the host with only the text. A host's renderer chain should end
  with the text for that reason (see [native override](/patterns/native-override.md)).
- **Servers that cannot tell who is asking.** The spec says servers SHOULD
  check the client's UI capability before registering UI tools, with
  `getUiCapability`.[^mcp-apps-spec-2026-01-26] A server that cannot see the
  client's capabilities, for example because the client sent none, has to
  decide without them. If it registers its UI tools anyway, the text must
  carry the answer.

The spec puts it plainly: tools "MUST return meaningful content array even
when UI is available".[^mcp-apps-spec-2026-01-26]

## Solution

Every UI tool returns both halves from one handler:

| Half | Audience | Shape | Budget |
|---|---|---|---|
| `content` text | The model, terminal hosts, the failed state | Lead with the answer; then counts, the top few items with ids, and what the person can ask next | Your model budget, for example 8 KB |
| `structuredContent` | The view, and a native card | Validates against `outputSchema` | The UI budget (see [dual budget](/techniques/dual-budget.md)) |

The MCP tools specification says a tool that returns structured content
SHOULD also return the serialised JSON in a text block, for backwards
compatibility.[^mcp-spec-tools] For a UI tool this pattern departs from that on
purpose: write a summary rather than a JSON dump. The view already has the
data, and the model reads a summary faster and more cheaply.

Good text has these parts:

- the answer in the first line ("14 RFIs are overdue on Tower B; 5 are more
  than 30 days late");
- the figures, taken from the vendor's `total`, never counted from a cut page;
- the top items, each with its id, so a follow-up can name one;
- a hint of what else the view shows, so a terminal reader knows to ask.

## Structure

One function builds the result, so no tool can return only one half.

## When not to use

There is no UI tool this does not apply to. Two cases change the text, not the
rule:

- **App-only tools.** The model never sees them, so their text can be a short
  label ("25 RFIs"). Do not leave it empty: hosts log it, and some show it on
  error.
- **Errors.** Return `isError: true` with text that says what failed and what
  to do next. Do not return an empty `content` with an error flag.

## Sketch

```ts
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

const MODEL_BUDGET_BYTES = 8 * 1024; // your own budget

/** The only way a UI tool builds its result. */
export function uiResult<T extends Record<string, unknown>>(summary: string, data: T): CallToolResult {
  const text = summary.trim();
  if (text.length === 0) throw new Error("A UI tool must return a text summary.");
  if (Buffer.byteLength(text, "utf8") > MODEL_BUDGET_BYTES) {
    throw new Error("The summary is over the 8 KB model budget; shorten it, do not cut it.");
  }
  return { content: [{ type: "text", text }], structuredContent: data };
}

// In a tool handler:
// return uiResult(
//   `${overdue.total} RFIs are overdue on ${project.name}; ${over30} are more than 30 days late.\n` +
//     top5.map((r) => `- #${r.number} ${r.subject} (${r.daysOverdue} days, ${r.ballInCourt})`).join("\n") +
//     "\nThe board groups them by age and ball-in-court.",
//   { rows, facets, nextCursor },
// );
```

A test walks every tool that declares a `resourceUri`:

```ts
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getToolUiResourceUri } from "@modelcontextprotocol/ext-apps/app-bridge";
import { connectInProcess } from "./helpers.js"; // your own in-memory SDK client

test("every UI tool answers in text on its own", async () => {
  const client = await connectInProcess();
  const { tools } = await client.listTools();
  for (const tool of tools.filter((t) => getToolUiResourceUri(t))) {
    const result = await client.callTool({ name: tool.name, arguments: fixtureArgs(tool.name) });
    const text = (result.content as Array<{ type: string; text?: string }>)
      .filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
    assert.ok(text.trim().length > 0, `${tool.name} returned no text`);
    assert.ok(Buffer.byteLength(text) <= 8 * 1024, `${tool.name} text is over 8 KB`);
  }
});
// fixtureArgs is your own lookup of example arguments per tool.
```

`getToolUiResourceUri` returns the tool's `ui://` URI, reading the deprecated
flat `_meta["ui/resourceUri"]` key too, and throws on a value that is not a
`ui://` URI.[^ext-apps-1-7-5]

## Checks

- **The test above passes** for every UI tool, and fails when one handler
  returns only `structuredContent`. Watch it fail once.
- **A terminal client answers the question.** Call the tool from a client with
  no MCP Apps support. The printed text answers it without the view.
- **The failed state is useful.** Block the resource (for example, stop
  serving it). The host shows the tool's text, not a spinner or a blank box.
- **Figures match the vendor.** For a cut page, the text quotes the vendor's
  `total`, not the number of rows on the page.

## Related

- [Dual budget](/techniques/dual-budget.md): the size of each half.
- [Native override](/patterns/native-override.md): the text is its last
  handler.
- [Capability negotiation](/spec/capability-negotiation.md) and
  [tool metadata](/spec/tool-metadata.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: "Resource Discovery", "Behavior" ("text-only fallback"); "Data Passing", "Best Practices"; and "Client<>Server Capability Negotiation", "Server Behavior" and "Graceful Degradation": https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-spec-tools]: MCP specification 2025-11-25, Tools, "Structured Content": a tool returning structured content SHOULD also return the serialised JSON in a TextContent block: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
[^ext-apps-1-7-5]: `getToolUiResourceUri` in `dist/src/app-bridge.d.ts`, @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
