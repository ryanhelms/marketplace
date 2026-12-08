---
type: Integration Guide
title: CopilotKit v2 renderers
description: CopilotKit 1.71.2 draws tool calls, activity messages and interrupts through registered renderers, and an MCP App arrives as an activity message of type "mcp-apps".
tags: [copilotkit, renderers, defineToolCallRenderer, useRenderToolCall, useRenderActivityMessage, useInterrupt]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
---

# CopilotKit v2 renderers

**CopilotKit 1.71.2 draws three kinds of thing in a chat, each through a registered renderer:** tool calls (matched by tool name), activity messages (matched by activity type) and interrupts (matched by a predicate).[^copilotkit-react-core-1-71-2] An MCP App is an activity message with `activityType: "mcp-apps"`. All the names below come from `@copilotkit/react-core/v2`.

## Pick the renderer by where the UI comes from

| The UI is… | Use | Example |
|---|---|---|
| the arguments of a tool the model called | a tool-call renderer | a `render_table` display tool |
| state the server emits during a run | an activity renderer | citations, progress |
| a question the run needs answered before it continues | an interrupt | a confirmation question |
| an interface an MCP server ships | the `mcp-apps` activity renderer | the [example apps](/examples/index.md) |

## Tool-call renderers

Define one with `defineToolCallRenderer({name, args, render, agentId?})`. It returns a `ReactToolCallRenderer`.[^copilotkit-react-core-1-71-2]

```tsx
import { defineToolCallRenderer, ToolCallStatus } from "@copilotkit/react-core/v2";
import { z } from "zod";

export const tableRenderer = defineToolCallRenderer({
  name: "render_table",   // or "*" for a wildcard, which needs no args
  args: z.object({ title: z.string(), rows: z.array(z.array(z.string())) }),
  render: ({ args, status }) =>
    status === ToolCallStatus.Complete ? <Table title={args.title} rows={args.rows} /> : <TableSkeleton />,
  // agentId: "my-agent", // optional; see the resolution rules below
});
```

`render` receives `{name, toolCallId, args, status, result}`, a union narrowed by `status`:

- `status` is `ToolCallStatus.InProgress` (`"inProgress"`), `Executing` (`"executing"`) or `Complete` (`"complete"`). `ToolCallStatus` is a string enum from `@copilotkit/core`, re-exported by `react-core/v2`; compare with the enum, not a string literal.
- While in progress, `args` is a `Partial`, parsed from partial JSON as the call streams.
- `Executing` appears only while CopilotKit runs a frontend tool's handler for that call.
- `result` is the tool message's `content` string, present only when complete.

`useRenderToolCall()` returns a function that takes `{toolCall, toolMessage}`. It picks a renderer in this order: same name and the current agent id; same name and no `agentId`; any of the same name; then `"*"`.[^copilotkit-react-core-1-71-2]

## Activity renderers

An activity renderer is a `ReactActivityMessageRenderer<T>`:[^copilotkit-react-core-1-71-2]

```ts
interface ReactActivityMessageRenderer<T> {
  activityType: string;          // "*" matches any type
  agentId?: string;
  content: StandardSchemaV1<any, T>;
  render: React.ComponentType<{
    activityType: string;
    content: T;                  // validated content
    message: ActivityMessage;
    agent: AbstractAgent | undefined;
  }>;
}
```

`useRenderActivityMessage()` returns `{renderActivityMessage, findRenderer}`. For each activity message, `renderActivityMessage` does three things:

1. **Finds a renderer.** The first of that `activityType` whose `agentId` equals the current agent id; then the first of that type with no `agentId`; then a `"*"` renderer.
2. **Validates the content synchronously.** An async schema or a failed validation logs a warning and renders nothing.
3. **Renders it** with the agent `copilotkit.getAgent(agentId)`.

The current agent id comes from the chat configuration (`useCopilotChatConfiguration()`), and falls back to `"default"`. With no chat configuration it is always `"default"`.[^copilotkit-react-core-1-71-2]

### Built-in activity renderers

`CopilotKitProvider` appends built-in renderers after yours, so yours are checked first:[^copilotkit-react-core-1-71-2]

| Built-in | When registered |
|---|---|
| `mcp-apps` (`MCPAppsActivityRenderer`) | always |
| `open-generative-ui` | when the runtime enables Open Generative UI, or the `openGenerativeUI` prop is set |
| `a2ui-surface` | when the runtime enables A2UI, or `a2ui.catalog` is set; placed first among the built-ins |

`renderActivityMessages` must be a stable array; CopilotKit warns otherwise. A module constant works.[^copilotkit-react-core-1-71-2]

## Interrupts

`useInterrupt({render, handler?, enabled?, agentId?, renderInChat?})` handles a run that ends with `RUN_FINISHED` and `outcome: {type: "interrupt", interrupts}`. It also accepts the legacy `on_interrupt` custom event. `render` receives `interrupt`, `interrupts`, `resolve`, `cancel`, the legacy `event`, and `result` from `handler`. `resolve` sends the answer as the next run's `resume`. With `renderInChat: false` the hook returns the element for you to place.[^copilotkit-react-core-1-71-2]

To draw MCP Apps with your own component instead of the built-in one, see [overriding the renderer](/copilotkit/overriding-the-renderer.md).

## Related

- [CopilotKit's built-in MCP Apps renderer](/copilotkit/builtin-mcp-apps-renderer.md)
- [Native override pattern](/patterns/native-override.md)
- [AG-UI events and the mcp-apps activity](/ag-ui/events-and-activities.md)

[^copilotkit-react-core-1-71-2]: `@copilotkit/react-core` 1.71.2 — `defineToolCallRenderer`, `ReactToolCallRenderer`, `useRenderToolCall`, `ReactActivityMessageRenderer`, `useRenderActivityMessage`, `CopilotKitProvider` (`builtInActivityRenderers`, `allActivityRenderers`, `useStableArrayProp`), `useInterrupt` and `UseInterruptConfig`, in `dist/v2/index.d.mts` and the source map's `src/v2/`; `ToolCallStatus` comes from `@copilotkit/core`. https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
