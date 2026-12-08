---
type: Integration Guide
title: AG-UI events and the mcp-apps activity
description: In AG-UI 0.0.59 an MCP App reaches the frontend as an activity message of type "mcp-apps", which carries the tool's input, result and resource URI but not its HTML; the frontend decides how to draw it.
tags: [ag-ui, activity, ACTIVITY_SNAPSHOT, ACTIVITY_DELTA, RunAgentInput, mcp-apps]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: ag-ui-core-0-0-59
    resource: https://www.npmjs.com/package/@ag-ui/core/v/0.0.59
    title: "@ag-ui/core 0.0.59"
  - id: ag-ui-client-0-0-59
    resource: https://www.npmjs.com/package/@ag-ui/client/v/0.0.59
    title: "@ag-ui/client 0.0.59"
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# AG-UI events and the `mcp-apps` activity

**An MCP App reaches the browser as an AG-UI *activity message* with `activityType: "mcp-apps"`.** AG-UI 0.0.59 lets `activityType` be any string and `content` any object, so the protocol carries the data and the frontend decides how to draw it.[^ag-ui-core-0-0-59]

So there are two separate questions:

- **How does the app's data reach the browser?** As an AG-UI activity (this page).
- **How is it drawn?** By a frontend renderer: CopilotKit's [built-in renderer](/copilotkit/builtin-mcp-apps-renderer.md), or one the host registers itself ([overriding the renderer](/copilotkit/overriding-the-renderer.md)).

## What a run carries

A run is one HTTP request with a `RunAgentInput` body, answered by a stream of events.[^ag-ui-core-0-0-59]

| `RunAgentInput` field | What it carries | MCP Apps use |
|---|---|---|
| `threadId`, `runId`, `parentRunId?` | which conversation and which run | the thread an app belongs to |
| `messages` | the conversation so far | `HttpAgent` leaves activity messages out of what it sends (see below) |
| `state` | the agent's shared state | not used |
| `tools` | frontend tools the agent may call | not used |
| `context` | `[{description, value}]`, both strings | one possible carrier for what an app reports with `ui/update-model-context` ([model context updates](/techniques/model-context-updates.md)) |
| `forwardedProps` | anything else the client passes through | CopilotKit's `__proxiedMCPRequest` ([proxied requests](/ag-ui/proxied-requests.md)) |
| `resume?` | answers to interrupts from the last run | not used |

**The client does not send activity messages back.** `@ag-ui/client` 0.0.59 keeps them in `agent.messages`, but `prepareRunAgentInput` filters out every message whose role is `activity` before the request is built. An agent never sees an app's activity in its next run's `messages`.[^ag-ui-client-0-0-59]

**An agent backend need not read every field.** Check which fields yours reads before relying on `context` or `forwardedProps` to carry app data.

The `EventType` enum in `@ag-ui/core` 0.0.59 includes `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR`, `TEXT_MESSAGE_*`, `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END`, `TOOL_CALL_RESULT`, `STATE_SNAPSHOT`, `STATE_DELTA`, `MESSAGES_SNAPSHOT`, `ACTIVITY_SNAPSHOT`, `ACTIVITY_DELTA`, `CUSTOM` and `RAW`, plus reasoning, step and subagent events.[^ag-ui-core-0-0-59]

`RUN_FINISHED` has an optional `result` of any type and an optional `outcome`: `{type: "success"}`, or `{type: "interrupt", interrupts}`. `HttpAgent.runAgent()` resolves to `{result, newMessages}`. `result` is the `RUN_FINISHED.result` of a run that did not end in an interrupt.[^ag-ui-client-0-0-59] CopilotKit's proxied MCP requests read their answer from this field.

## The two activity events

An activity is UI state that the agent sends and the frontend draws. It is not chat text. Both events exist in 0.0.59.[^ag-ui-core-0-0-59]

| Event | Fields | Effect on the client |
|---|---|---|
| `ACTIVITY_SNAPSHOT` | `messageId`, `activityType`, `content` (an object), `replace` (defaults to `true`), optional `subagentRunId` | adds an activity message with id `messageId`; if one exists, replaces its content when `replace` is `true` and leaves it alone when `false` |
| `ACTIVITY_DELTA` | `messageId`, `activityType`, `patch` (an array of JSON Patch operations), optional `subagentRunId` | patches the content of an existing activity message; a delta for an unknown id is ignored |

The client stores the result as an `ActivityMessage`: `{id, role: "activity", activityType, content}`, with optional `subagentRunId` and `metadata`. Snapshots and deltas with the same `id` update one message.[^ag-ui-client-0-0-59]

## The content of an `mcp-apps` activity

**The tool's HTML is not in the activity.** The activity names the resource, and the frontend fetches the HTML with `resources/read`. It carries the tool call's input and result, so the view can draw without calling the tool again.

The shape comes from the AG-UI middleware, which emits it.[^ag-ui-mcp-apps-middleware] CopilotKit 1.71.2 validates it with `MCPAppsActivityContentSchema`, which its comment calls the "middleware 0.0.2 format".[^copilotkit-mcp-apps-renderer-1-71-2]

| Field | Required | What it holds |
|---|---|---|
| `result` | yes | the MCP `CallToolResult`: `content?` (array), `structuredContent?`, `isError?` |
| `resourceUri` | yes | the tool's `_meta.ui.resourceUri`, a `ui://` URI |
| `serverHash` | yes | a stable reference to the server; the middleware uses the MD5 hash of the JSON `{type, url}` |
| `serverId` | no | a stable server name; the middleware looks it up before the hash |
| `toolInput` | no | the arguments the tool was called with |

```ts
/** The content of an AG-UI activity with activityType "mcp-apps". */
type McpAppsActivityContent = {
  result: {
    content?: unknown[];          // MCP content blocks
    structuredContent?: unknown;  // validated by the tool's outputSchema
    isError?: boolean;
  };
  resourceUri: string;            // "ui://<server>/<app>/v1"
  serverHash: string;
  serverId?: string;
  toolInput?: Record<string, unknown>;
};
```

The middleware emits the snapshot right after the tool's `TOOL_CALL_RESULT`, only for a tool that has a resource URI. It uses a random UUID as `messageId` and sets `replace: true`.[^ag-ui-mcp-apps-middleware]

### Emitting the activity from your own backend

A backend that does not use the middleware can emit the same content itself, after a tool result whose tool declares `_meta.ui.resourceUri`. Keeping the middleware's shape means CopilotKit's `MCPAppsActivityContentSchema` still validates it.[^copilotkit-mcp-apps-renderer-1-71-2]

## Related

- [The AG-UI MCP Apps middleware](/ag-ui/mcp-apps-middleware.md)
- [Proxied MCP requests](/ag-ui/proxied-requests.md)
- [HttpAgent without a CopilotKit runtime](/ag-ui/http-agent.md)
- [MCP Apps lifecycle](/spec/lifecycle.md)

[^ag-ui-core-0-0-59]: `@ag-ui/core` 0.0.59, `dist/index.d.ts` and `dist/index.mjs` — `EventType`, `ActivitySnapshotEventSchema` (`replace` defaults to `true`), `ActivityDeltaEventSchema`, `ActivityMessageSchema`, `RunAgentInputSchema`, `ContextSchema`, `RunFinishedEventSchema`, `RunFinishedOutcomeSchema`. https://www.npmjs.com/package/@ag-ui/core/v/0.0.59
[^ag-ui-client-0-0-59]: `@ag-ui/client` 0.0.59, `dist/index.mjs` — `AbstractAgent.prepareRunAgentInput` (drops `role: "activity"`), `runAgent` (`{result, newMessages}`, `result` set from `onRunFinishedEvent` when the outcome is `success`), and the event reducer's `ACTIVITY_SNAPSHOT` and `ACTIVITY_DELTA` cases. https://www.npmjs.com/package/@ag-ui/client/v/0.0.59
[^ag-ui-mcp-apps-middleware]: `@ag-ui/mcp-apps-middleware` 0.1.2, `src/index.ts` in the package's source map — `MCPAppsActivityType`, `getServerHash`, `processStream`, `handleProxiedMCPRequest`. https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
[^copilotkit-mcp-apps-renderer-1-71-2]: `@copilotkit/mcp-apps-renderer` 1.71.2, `dist/content-schema.mjs` — `MCPAppsActivityContentSchema`. https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
