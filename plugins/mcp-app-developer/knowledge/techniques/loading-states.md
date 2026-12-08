---
type: Technique
title: "Loading states: a static skeleton, a status line and real progress"
description: While a view has its input and no result, draw a static skeleton in the shape of the content and a status line; show a determinate bar only where a real total is known; fill in as pages arrive; keep loading, empty, failed and preparing distinct; keep old content during a refresh; never loop.
tags: [mcp-apps, technique, loading-states, skeleton, progress, perceived-latency, no-animation]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-11-03T15:28:08Z"
stale_after: "2027-11-03T15:28:08Z"
sources:
  - id: mcp-spec-progress
    resource: https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/progress
    title: "MCP specification 2025-11-25: Progress"
  - id: mcp-sdk-1-30-0
    resource: https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
    title: "@modelcontextprotocol/sdk 1.30.0"
---

# Loading states: a static skeleton, a status line and real progress

**While the view has its input and no result, draw a static skeleton in the
shape of the content, and let a status line say what is happening. Draw a bar
only when a real total is known. Nothing on screen loops.** Fill the view in as
rows arrive, keep loading, empty and failed as different pictures, and keep the
old content on screen while a refresh reads.

This is a recommended convention for MCP App views. The MCP Apps specification
does not require it.

## Why

- **The frame can appear before the result.** A host may mount the view as
  soon as the tool call starts and send the result into the same frame later.
  Vendor calls can take many seconds. Until the result lands, the frame shows
  only what the view draws.
- **A blank region says nothing.** Loading, empty and failed look the same
  when the region is blank. A skeleton in the content's shape says "still
  coming", and it holds the layout, so the content lands without a jump.
- **A status line says what is happening.** Whether the host or the view
  draws it, a line such as "Reading RFIs" tells the person what they are
  waiting for. The skeleton's job is the shape of what is coming.

## Why nothing loops

- A spinner beside text that already says what is happening adds nothing, and
  nor does a shimmering skeleton: the shape is the message.
- A loop cannot tell the person whether the work is moving. A status line that
  changes, or a bar that steps with a real total, can.
- Check every component the view ships, not only the ones on screen: a busy
  button or a pulsing badge carries its loop in the view's CSS.

## The states

| State | When | Draw |
|---|---|---|
| Loading | no input yet, or input and no result | a static skeleton in the content's shape, in a region named for a screen reader ("Loading RFIs") |
| Reading more | the first page is drawn and more pages are due | the rows read so far, skeleton rows for the next page, and a status line ("Read 200 of 1,088"); a bar only with a total |
| Ready | the result has rows | the content |
| Empty | the result arrived with no rows | a sentence that says so; never the skeleton |
| Failed | the call failed, or a page failed | the failure text and Try again; after a failed page, keep the rows already read |
| Preparing | the vendor answers that the data is not ready yet | its own state: a status line, a retry the view runs itself at an interval, and a visible count of attempts; not failed, and no loop |
| Refreshing | the view reads again, for Refresh or a new search | the old content stays in place under a status line, marked busy; never a blank or a skeleton |

Some hosts draw no frame at all for a failed call; others send the error
result into the view. Handle both: the view's failed state also covers a
failed page or refresh.

Each retry in the preparing state is an app call against the vendor's rate
limit, so cap the attempts and then offer Try again
([vendor rate limits](/techniques/vendor-rate-limits.md)).

A refresh that blanks the view makes the page jump and hides what the person
was reading. Keep the old content until the new content arrives.

## How

- **Drive the picture from the phase.** Track three facts: has the input
  arrived, has the result arrived, and did it fail. Loading covers both "no
  input" and "input, no result".
- **Mark the skeleton for a screen reader.** Put it in a `role="status"`
  region named by what is loading, with `aria-busy`, and hide the bones with
  `aria-hidden`.
- **Page through app-only tools.** Draw the first page from the tool result,
  then read the rest one page per app call, appending rows as pages land. Keep
  a `total` only when the result or a page says it. Stop after a fixed number
  of pages and say so. See [dual budget](/techniques/dual-budget.md) and
  [app-only tools](/techniques/app-only-tools.md).

## Real progress, from the server

When a tool does several reads (pages, one call per attendee, sections), it can
report each step through MCP progress notifications:

- The caller puts a `progressToken` in the request's `_meta`. The server may
  then send `notifications/progress` with that token, a `progress` value that
  rises with every notification, and an optional `total` and `message`. The
  `total` may be left out when it is unknown.[^mcp-spec-progress]
- In the TypeScript SDK, a tool handler's second argument carries the
  request's `_meta` and a `sendNotification` tied to the
  request.[^mcp-sdk-1-30-0]
- What the host does with progress is up to the host. A host that draws a bar
  should draw one only when a `total` arrives.

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod/v4";

export function registerRfiScan(server: McpServer) {
  server.registerTool(
    "rfi_scan",
    { description: "Reads every RFI on a project.", inputSchema: { project_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ project_id }, extra) => {
      const token = extra._meta?.progressToken;
      const pages = await countPages(project_id);
      const rows: unknown[] = [];
      for (let page = 1; page <= pages; page += 1) {
        rows.push(...(await readPage(project_id, page)));
        if (token !== undefined) {
          await extra.sendNotification({
            method: "notifications/progress",
            params: { progressToken: token, progress: page, total: pages, message: `Read page ${page} of ${pages}` },
          });
        }
      }
      return summarise(rows);
    },
  );
}
// countPages, readPage and summarise are this server's own.
```

If a framework wraps your handler and does not pass the request's extra
through, the tool cannot send progress. Then the status line stands alone,
which is correct.

Send nothing for a single slow call with nothing to count. Never invent a
total.

## Measurable check

- **A view test holds the result.** From a harness (see
  [dev loop](/techniques/dev-loop.md)), send the input and hold the result.
  The view shows a skeleton inside a named `role="status"` region, and nothing
  animates. Release the result: the content shows in the same place. Send a
  failure: the failed state shows, not a skeleton. On `@ryanhelms/mcp-kit`,
  `host.holdResult(input)` then `checkPendingSkeleton(root, viewName)` from
  `testing/host` does this.
- **No animation in the bundle.** A test scans the built view's CSS for
  `animation` and `transition` on loading elements. Watch it fail once on a
  view that breaks it. This plugin's `lint_app` runs the same rule as its
  `no-animation` check, and its `skeleton` check looks for the skeleton mark;
  run both on the built view.
- **Paging counts real rows.** A test that releases pages one at a time sees
  the row count rise by a page each time, a bar only when the total is known,
  and the rows kept after a failed page.
- **A refresh keeps the rows.** While a refresh reads, the old rows are still
  in the DOM, and a status line says what is being read.

## Pitfalls

- **A spinner or a shimmer**, including a busy button or an animated badge.
- **A skeleton for empty or failed.** A skeleton that never ends reads as
  "still loading" forever.
- **An indeterminate bar, or a guessed total.** Without a total, the status
  line alone is right.
- **Blanking the view on refresh.**
- **A large first result.** Hosts may cut a large result. Send the first page
  in the result and let the view read the rest page by page.

## Related

- [Streaming tool input into skeletons](/techniques/streaming-input.md): label
  the skeleton from partial input while the model writes the call.
- [App-only tools](/techniques/app-only-tools.md) and
  [dual budget](/techniques/dual-budget.md): the paging this builds on.

[^mcp-spec-progress]: MCP specification 2025-11-25, "Progress": "Progress Flow" and "Behavior Requirements". https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/progress
[^mcp-sdk-1-30-0]: `RequestHandlerExtra` in `dist/esm/shared/protocol.d.ts`: `_meta?: RequestMeta` and `sendNotification`, "Sends a notification that relates to the current request being handled". https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
