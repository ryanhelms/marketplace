---
type: Technique
title: Streaming tool input into skeletons
description: Use ui/notifications/tool-input-partial, when a host sends it, to fill a content-shaped skeleton before the tool result arrives, and never act on partial arguments.
tags: [mcp-apps, technique, streaming, loading-states, perceived-latency]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-11-03T15:28:08Z"
stale_after: "2027-10-28T22:58:43Z"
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
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# Streaming tool input into skeletons

**Draw a skeleton in the shape of the answer the moment the app loads, and let
streamed arguments fill in its labels.** A host MAY send partial tool arguments
while the model is still writing them. Use them to show the project's name or
the date range early. Act only on the complete input and the result.

## Why

The app often loads before the tool finishes. The spec lets the host stream
the model's arguments to it as `ui/notifications/tool-input-partial`:[^mcp-apps-spec-2026-01-26]

- it may arrive zero or more times, before `ui/notifications/tool-input`, and
  the host MUST stop sending it once the complete input is sent;
- its arguments are recovered from incomplete JSON: the host closes open
  brackets, so the last item may be cut short;
- the app MAY ignore it or render progressive states, MUST NOT rely on it for
  critical operations, and SHOULD cope with fields that appear, change or go
  missing.

Showing the right title and layout early makes a slow vendor call feel faster.
The ext-apps guide lists this as "Lowering perceived latency".[^ext-apps-patterns-1-7-5]

In 1.7.5 the app hears it as the `toolinputpartial` event, and a host sends it
with `AppBridge.sendToolInputPartial`.[^ext-apps-1-7-5]

## How

Use three states, never a spinner and never a blank box:

| State | Shows | Driven by |
|---|---|---|
| Loading | A static skeleton in the shape of the content, labelled from partial or complete input | `toolinputpartial`, then `toolinput` |
| Ready | The data | `toolresult` without `isError` |
| Failed | The tool's own text and a retry | `toolresult` with `isError`, or `toolcancelled` |

Register the listeners before `connect()`. In 1.7.5 the input, partial input,
result and cancel events are one-shot: the first listener registered after the
handshake logs a warning (or throws with `strict: true`), because the
notification may already be gone.[^ext-apps-repo] If you pass an options
object such as `{ strict: true }`, it replaces the default
`{ autoResize: true }`, so add `autoResize: true` as well.[^ext-apps-repo] The `on…` setters are
deprecated in favour of `addEventListener`.[^ext-apps-1-7-5]

```ts
import { App } from "@modelcontextprotocol/ext-apps";

type Args = { projectName?: string; from?: string; to?: string };
const app = new App({ name: "Daily log calendar", version: "1.0.0" });

let complete = false;

app.addEventListener("toolinputpartial", ({ arguments: partial }) => {
  if (complete) return; // the spec says partials stop, but do not depend on it
  const args = (partial ?? {}) as Args;
  skeleton.setTitle(typeof args.projectName === "string" ? args.projectName : "");
  skeleton.setRange(typeof args.from === "string" ? args.from : undefined,
                    typeof args.to === "string" ? args.to : undefined);
});

app.addEventListener("toolinput", ({ arguments: args }) => {
  complete = true;
  skeleton.setTitle(String((args as Args)?.projectName ?? ""));
});

app.addEventListener("toolresult", (result) => {
  if (result.isError) return failed.show(result.content);
  calendar.render(result.structuredContent);
});

app.addEventListener("toolcancelled", ({ reason }) => failed.show(reason));

skeleton.show(); // static, content-shaped, drawn before any data
await app.connect();
// skeleton, calendar and failed are this app's own components.
```

## Measurable check

- **Time to first useful paint.** Record when the app shows the project's name
  and when it shows data. With partials the first comes well before the
  second; without them, the skeleton must still appear at once.
- **Works with no partials.** Neither CopilotKit 1.71.2's built-in renderer nor
  ext-apps basic-host 1.7.5 sends `tool-input-partial`. They send only the
  complete input and the result.[^copilotkit-mcp-apps-renderer-1-71-2][^ext-apps-basic-host-1-7-5]
  The app must look right in both.
- **Survives bad partials.** An app test sends partials with a truncated
  string, a missing field and a field whose type changes. The app does not
  throw and makes no tool call.
- **No tool call on partial input.** In the network panel, no app call happens
  before the complete input arrives.

## Pitfalls

- **Calling tools with partial arguments.** A half-typed project id fetches the
  wrong project and spends the vendor's rate limit.
- **Trusting types.** Recovered JSON can turn an unfinished number or string
  into something else. Check each field's type before you use it.
- **A spinner in place of a skeleton.** It hides the layout and makes the final
  render jump.
- **Testing only in a host that never streams.** To see partials, drive the
  app from a harness that calls `AppBridge.sendToolInputPartial` before
  `sendToolInput` (see [dev loop](/techniques/dev-loop.md)).

## Related

- [Loading states](/techniques/loading-states.md): the skeleton itself, the
  status line and real progress.
- [Host-to-view notifications](/spec/host-to-view-notifications.md) and
  [lifecycle](/spec/lifecycle.md).
- [App class](/sdk/app-class.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "MCP Apps Specific Messages", Notifications (Host → View): `ui/notifications/tool-input-partial`, its host and view behaviour. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `AppEventMap` (`toolinput`, `toolinputpartial`, `toolresult`, `toolcancelled`, `hostcontextchanged`), `AppOptions.strict` and the `@deprecated` notes on the `on…` setters in `dist/src/app.d.ts`; `AppBridge.sendToolInputPartial` in `dist/src/app-bridge.d.ts`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: `src/app.ts` at v1.7.5: `App.ONE_SHOT_EVENTS` and `_assertHandlerTiming` (warn, or throw under `strict`, when the first handler for a one-shot event is registered after the handshake); the constructor's `options` default `{ autoResize: true }`, which applies only when no options object is passed, and `connect()` starts auto-resize only if `options.autoResize` is set. The `@default true` on `AppOptions.autoResize` in the published types does not say this. https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps `docs/patterns.md` at v1.7.5, "Lowering perceived latency". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
[^ext-apps-basic-host-1-7-5]: `examples/basic-host/src/implementation.ts` at v1.7.5 calls `sendToolInput` and `sendToolResult` only. https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp` in `dist/session.mjs` flushes `sendToolInput` and `sendToolResult` only. https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
