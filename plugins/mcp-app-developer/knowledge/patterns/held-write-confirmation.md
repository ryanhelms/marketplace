---
type: Pattern
title: Held-write confirmation
description: An app's write call is stored as a proposal and held open until the person confirms it on a card the host draws outside the iframe, and then the host runs exactly the stored call.
tags: [mcp-apps, pattern, writes, security, confirmation, policy]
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
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: mcp-sdk-1-30-0
    resource: https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
    title: "@modelcontextprotocol/sdk 1.30.0"
---

# Held-write confirmation

**When an app asks to write, the host stores the call, draws its own
confirmation card, and keeps the app's request open.** The write runs only
when the person confirms on that card. What runs is the call the host stored,
never anything the browser sends later. To the app it is a slow `tools/call`.

## Problem

An app can call any tool on its own server that lists `"app"`. Some of those
tools write: book a meeting, move a task. If the host simply forwards such a
call, two things go wrong:

- The view is untrusted vendor code. It can draw a convincing "Confirm" button
  of its own, and call the tool with other arguments.
- Any write policy the host applies to the model's tool calls is skipped,
  because the call starts in the iframe instead.

## Solution

The spec lets a host hold the call: a host "MAY decide to block some messages
or subject them to further user approval".[^mcp-apps-spec-2026-01-26] Turn an
app's write into a stored proposal:

1. The app sends `tools/call` for a write tool.
2. The host checks the call: the app's own server, a tool that lists `"app"`
   in its visibility, and arguments that match `inputSchema`. Treat a tool not
   marked `readOnlyHint: true` as a write.
3. The host applies the same write policy it uses for the model's calls, and
   stores the call with its arguments and the app it came from.
4. The policy decides:
   - **blocked**: nothing runs, and the app receives `isError` with the reason;
   - **confirm**: nothing runs yet. The host draws a confirmation card from
     the stored call, never from the arguments the frame sent.

   There is no third answer for an app. A tool the model may run directly
   still needs a card when an app calls it, because the view is untrusted
   code and the person has not seen what it sent. The specification lets a
   host require that approval.[^mcp-apps-spec-2026-01-26] "Save straight
   away" for an app's write is a confirm with a quick card, never a direct
   write.
5. The person confirms on the card. The host runs the stored call and answers
   the app's open request with the real result, or with an error for a
   cancel, an expiry or a failure.

Why the frame cannot confirm:

- It runs sandboxed, on another origin, and holds no credentials.
- The host's bridge forwards only the MCP methods it handles. Confirming is
  not one of them.
- A frame cannot paint outside its own box, so the app cannot draw over the
  card.

## The held request and its timeout

The MCP SDK cancels a request after 60 seconds by default
(`DEFAULT_REQUEST_TIMEOUT_MSEC = 60000`). A caller can pass `timeout`,
`resetTimeoutOnProgress` and `maxTotalTimeout` per request.[^mcp-sdk-1-30-0]
When the view's timeout runs out, the SDK sends `notifications/cancelled` for
that request and rejects it with a `RequestTimeout` error.[^mcp-sdk-1-30-0]

`App.callServerTool` takes those request options as its second
argument.[^ext-apps-1-7-5] In 1.7.5 it already sets an empty `onprogress` and
`resetTimeoutOnProgress: true` before your options, so a host that sends
progress notifications can keep the request alive.[^ext-apps-repo]

So:

- A held write passes its own timeout, longer than 60 seconds.
- If that timeout runs out, the view says the change is waiting for
  confirmation, and reads the stored outcome later. Store the action, not the
  request, so the outcome is never lost.
- A request held in a tab dies with the tab. A reopened app reads the outcome
  from the stored action.

## Structure

- **Write policy per system.** It decides blocked or confirm for each tool an app calls; never direct.
- **The stored action.** It runs later exactly as stored, once.
- **The app's open request.** The host matches it to the stored action by id.
- **Idempotency.** A second confirm of the same action runs nothing, and an
  expired proposal never runs.

## When not to use

- **Reads.** A read runs at once. Holding it adds a click for nothing.
- **Writes the policy blocks.** Do not offer the button. Hide the action in the
  view when the tool is absent.
- **Changes that need the model's judgement.** Send a follow-up with
  `ui/message` and let the model propose the write. It meets the same policy
  and the same card.

## Sketch

The view's side is an ordinary tool call with a longer timeout. The tool name
`m365_book_slot` is illustrative; `showPending`, `showNotDone`, `showBooked`
and `showWaitingInChat` are the view's own functions.

```ts
import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Meeting slot finder", version: "1.0.0" });
const HOLD_MS = 10 * 60 * 1000; // longer than the SDK's 60 s default

export async function book(slot: { start: string; end: string }, attendees: string[]) {
  showPending("Confirm the booking on the card below this view.");
  try {
    const result = await app.callServerTool(
      { name: "m365_book_slot", arguments: { ...slot, attendees } },
      { timeout: HOLD_MS },
    );
    if (result.isError) return showNotDone(result.content); // blocked, cancelled, expired or failed
    showBooked(result.structuredContent);
  } catch {
    // Timed out or lost. The proposal is still stored: say so, and read its outcome later.
    showWaitingInChat();
  }
}

await app.connect();
```

The host's side. Construct `AppBridge` with a `null` client and set
`oncalltool` yourself, so every view call passes through your
handler.[^ext-apps-1-7-5] `postAppCall` and `waitForActionOutcome` stand for
the host's own gateway functions; they are not SDK names.

```ts
import { AppBridge } from "@modelcontextprotocol/ext-apps/app-bridge";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { postAppCall, waitForActionOutcome } from "./gateway.js";

export function wireCalls(bridge: AppBridge, activity: { system: string; resourceUri: string }) {
  bridge.oncalltool = async (params, extra): Promise<CallToolResult> => {
    const answer = await postAppCall(activity.system, {
      name: params.name,
      arguments: params.arguments ?? {},
      resourceUri: activity.resourceUri,
    });
    if (answer.kind === "result") return answer.result; // a read
    if (answer.kind === "blocked") {
      return { isError: true, content: [{ type: "text", text: answer.reason }] };
    }
    // kind === "pending": the host draws its confirmation card from answer.card.
    // extra.signal aborts if the view gives up; that ends the request, not the proposal.
    const outcome = await waitForActionOutcome(answer.actionId, extra.signal);
    return outcome.status === "succeeded"
      ? outcome.result
      : { isError: true, content: [{ type: "text", text: `Not done: ${outcome.status}` }] };
  };
}
```

## Checks

- **Nothing runs before the click.** A `confirm` write returns no result, and
  a fake vendor server records no call until the confirm.
- **The stored call wins.** Send different arguments from the frame after the
  proposal. The confirm still runs the stored arguments.
- **Cancel and expiry answer the app** with an error.
- **A confirm runs once.** Confirm one action twice. The second runs nothing.
- **Refusals reach no server**: a blocked policy, and a write whose tool does
  not list `"app"`.
- **The frame cannot confirm.** Nothing the frame sends can mark the action
  confirmed.

## Related

- [Security model](/spec/security-model.md).
- [M365 meeting slot finder](/examples/m365-meeting-slot-finder.md) and
  [M365 Planner board](/examples/m365-planner-board.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Sandbox proxy", item 8: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `App.callServerTool(params, options?: RequestOptions)` in `dist/src/app.d.ts`, and the `AppBridge` constructor's `null` client and `oncalltool` in `dist/src/app-bridge.d.ts`, @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: `src/app.ts`, `App.callServerTool`: `onprogress: () => {}` and `resetTimeoutOnProgress: true`, then `...options`: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/app.ts
[^mcp-sdk-1-30-0]: `DEFAULT_REQUEST_TIMEOUT_MSEC` and `RequestOptions` (`timeout`, `resetTimeoutOnProgress`, `maxTotalTimeout`) in `dist/esm/shared/protocol.d.ts`; `Protocol.request`'s `cancel`, which sends `notifications/cancelled` and rejects with `RequestTimeout`, in `dist/esm/shared/protocol.js`: https://www.npmjs.com/package/@modelcontextprotocol/sdk/v/1.30.0
