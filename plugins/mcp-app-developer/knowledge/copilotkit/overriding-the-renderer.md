---
type: Integration Guide
title: Overriding CopilotKit's MCP Apps renderer
description: Register your own "mcp-apps" activity renderer without an agentId and it replaces CopilotKit 1.71.2's built-in one, because your renderers are checked first and the resolver takes the first match.
tags: [copilotkit, mcp-apps, renderer, override, renderActivityMessages, agentId]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# Overriding CopilotKit's MCP Apps renderer

**Add your own renderer for `activityType: "mcp-apps"` to `renderActivityMessages`, and leave `agentId` out.** It then replaces the built-in one.[^copilotkit-react-core-1-71-2] Two facts make this work:

1. `CopilotKitProvider` puts your renderers before its built-ins: `[...renderActivityMessagesList, ...builtInActivityRenderers]`.
2. For a given type, the resolver takes the first renderer whose `agentId` equals the current agent id, then the first with no `agentId`, then a `"*"` renderer. The built-in `mcp-apps` renderer has no `agentId`.

1.71.2 has no switch that removes the built-in renderer; it is always registered. Overriding is the supported route. The built-in loads `@copilotkit/mcp-apps-renderer` with a dynamic `import()` only when it renders, so with an override that bundle is never loaded.

## Do not set `agentId`

| Your renderer's `agentId` | Current agent id with no chat configuration | Result |
|---|---|---|
| left out | `"default"` | **yours wins**: it is the first with no `agentId` |
| `"default"` | `"default"` | yours wins, but only while nothing names another agent |
| `"my-agent"` | `"default"` | **skipped**: the built-in is the first with no `agentId`, and it draws the app |

With no chat configuration, every activity resolves with the agent id `"default"`.[^copilotkit-react-core-1-71-2] A renderer scoped to another agent id then never matches.

## Registering it

Add the renderer to the array you pass as `renderActivityMessages`. Keep that array stable, for example as a module constant. A sketch, not built; the component and module names are illustrative:

```tsx
// mcpAppsRenderer.tsx — sketch
import {
  MCPAppsActivityContentSchema,
  type MCPAppsActivityContent,
  type ReactActivityMessageRenderer,
} from "@copilotkit/react-core/v2";
import { McpAppActivity } from "./McpAppActivity"; // the host's own component

export const mcpAppsRenderer: ReactActivityMessageRenderer<MCPAppsActivityContent> = {
  activityType: "mcp-apps",
  // no agentId, on purpose
  content: MCPAppsActivityContentSchema,
  render: ({ content, message }) => <McpAppActivity content={content} messageId={message.id} />,
};
```

```ts
const ACTIVITY_RENDERERS = [
  /* … your other activity renderers … */
  mcpAppsRenderer,
];
// <CopilotKitProvider renderActivityMessages={ACTIVITY_RENDERERS} … />
```

Notes on the sketch:

- **`render` ignores the `agent` prop.** It may be an agent without the person's token ([HttpAgent](/ag-ui/http-agent.md)). Have your component call the host's own app routes instead.
- **The content schema must be a Standard Schema**, validated synchronously. A failed or async validation logs a warning and renders nothing.[^copilotkit-react-core-1-71-2] `@copilotkit/react-core/v2` re-exports CopilotKit's zod `MCPAppsActivityContentSchema` and the `MCPAppsActivityContent` type. Their source is `@copilotkit/mcp-apps-renderer/activity`, an entry point that does not load the bridge.[^copilotkit-mcp-apps-renderer-1-71-2] If your app depends on `react-core` but not on `mcp-apps-renderer`, import from `react-core/v2`.
- **Keep the schema no stricter than what your backend emits.** An activity that fails validation simply disappears.

## What the replacement should do

These close the gaps listed in [the built-in renderer](/copilotkit/builtin-mcp-apps-renderer.md#what-this-means-for-a-host):

| Duty | Why |
|---|---|
| load the sandbox proxy page by `src` from a separate origin, never `srcdoc` | a `srcdoc` frame with `allow-same-origin` runs on the page's origin |
| accept messages only from its own frame's window and the sandbox origin; post only to that origin, never `"*"` | the built-in relays with `"*"` and never checks an origin |
| construct `AppBridge` with a `null` client and wire each handler by hand | the bridge then forwards nothing you did not choose |
| send app reads and writes to the host's own routes, never through the agent | see [proxied requests](/ag-ui/proxied-requests.md) |
| build the app's CSP from `_meta.ui.csp`, never wider than the host allows | see [CSP and permissions](/spec/csp-and-permissions.md) |
| send `ui/message` as `role: "user"`; hold `ui/update-model-context` for the next run | the built-in accepts any `role` and ignores model context |
| handle size changes, display mode and teardown; refuse every other method | the built-in leaves these out |

See [native override](/patterns/native-override.md) for drawing a known `resourceUri` with a design-system component.

## Checks

- **Pin the order.** A renderer test renders an `mcp-apps` activity through `useRenderActivityMessage`, asserts that your component drew it, and asserts that no element has `data-testid="mcp-app-iframe"`, the built-in's marker.[^copilotkit-mcp-apps-renderer-1-71-2]
- **Watch it go red.** Add an `agentId` to the renderer, confirm the test fails, then remove it.
- **Stored activities validate.** If you store activities, a test restores one and asserts it renders.

## Related

- [CopilotKit v2 renderers](/copilotkit/renderers.md)
- [CopilotKit's built-in renderer](/copilotkit/builtin-mcp-apps-renderer.md)
- [Text fallback pattern](/patterns/text-fallback.md)

[^copilotkit-react-core-1-71-2]: `@copilotkit/react-core` 1.71.2 — `CopilotKitProvider` (`builtInActivityRenderers`, `allActivityRenderers = [...renderActivityMessagesList, ...builtInActivityRenderers]`), `useRenderActivityMessage` (`findRenderer`, the `~standard.validate` call, `DEFAULT_AGENT_ID`), and the `dist/v2/index.d.mts` exports. https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^copilotkit-mcp-apps-renderer-1-71-2]: `@copilotkit/mcp-apps-renderer` 1.71.2 — `package.json` export `./activity`, `dist/activity.mjs`, and `dist/session.mjs` (`data-testid="mcp-app-iframe"`). https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
