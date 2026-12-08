---
type: Pattern
title: Native override
description: The host draws a known resourceUri with its own native component, falls back to the sandboxed app, and falls back again to the tool's text.
tags: [mcp-apps, pattern, host, copilotkit, design-system, chain-of-responsibility]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:06:10Z"
stale_after: "2027-10-28T23:06:10Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
---

# Native override

**One tool result, up to three ways to draw it, tried in a fixed order.** The
host first looks for a native component registered for the result's exact
`resourceUri`. If there is none, or it cannot draw this data, the host renders
the sandboxed MCP App. If that fails, it shows the tool's own text. The server
does not change, and every other host still renders the app.

## Problem

Some connector results matter enough to look exactly like the rest of the
host. A sandboxed app can come close through host style variables, but it is
still an iframe, with its own fonts, focus order and loading. Other results
have no native card and should still render.

Writing this as an `if` chain in the renderer adds a branch per connector and
ties the renderer to every native card.

## Solution

Treat the three surfaces as a chain of handlers. Each one either draws the
activity or passes it on: the **Chain of Responsibility** design pattern, in
the fixed order native card, then the app, then the text.

| Order | Handler | Draws when | Otherwise |
|---|---|---|---|
| 1 | Native card | A component is registered for the exact `resourceUri`, and `structuredContent` passes that component's schema | Passes on |
| 2 | Sandboxed app | The host can render MCP Apps and the resource loads | Passes on |
| 3 | Text | Always | Nothing to pass to |

Key the native map by the **exact, versioned** URI, such as
`ui://procore/rfi-aging/v1`. A card written for `v1` data must not receive
`v2` data. A new major version falls through to the app until someone updates
the card (see [versioned resource URIs](/techniques/versioned-resource-uris.md)).

The text handler always has something to show, because the spec requires the
tool to return meaningful `content` even when a UI exists.[^mcp-apps-spec-2026-01-26]

## Structure

- **Activity content.** CopilotKit's `mcp-apps` activity carries
  `resourceUri`, `serverHash`, an optional `serverId`, optional `toolInput`,
  and a `result` with optional `content`, `structuredContent` and
  `isError`.[^copilotkit-mcp-apps-renderer-1-71-2]
- **One registered renderer.** The host registers its own renderer for the
  `mcp-apps` activity type. CopilotKit lists the app's renderers before its
  built-in ones and takes the first match, so this replaces the built-in
  renderer.[^copilotkit-react-core-1-71-2] Add a test that fails if your
  `mcp-apps` renderer is not registered.
- **The chain.** An ordered array of handlers. A test pins the order.
- **Native cards.** The host's own components, one per `resourceUri`.

## When not to use

- **The app is the product.** A view whose value is its own interaction, such
  as a Planner board with drag and drop, should stay an app unless the native
  card can do everything the app does.
- **You would copy vendor logic into the host.** The native card draws
  `structuredContent`; it does not call the vendor. If it needs more data, it
  calls the same app-only tools through the host's own routes.
- **You want it in every host.** A native card exists only in your host. Other
  hosts keep rendering the app, which is fine.

## Sketch

```tsx
// resolveSurface.tsx
import type { ReactNode } from "react";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { McpAppActivity } from "./McpAppActivity.js";
import { ToolText } from "./ToolText.js";

export type McpAppsActivity = {
  resourceUri: string;
  serverHash: string;
  serverId?: string;
  toolInput?: Record<string, unknown>;
  result: Partial<Pick<CallToolResult, "content" | "structuredContent" | "isError">>;
};

export type SurfaceEnv = { canRenderApps: boolean };
type Handler = (activity: McpAppsActivity, env: SurfaceEnv) => ReactNode | undefined;

type NativeCard = {
  accepts: (data: unknown) => boolean; // for example a JSON Schema validator
  render: (data: unknown, activity: McpAppsActivity) => ReactNode;
};
const nativeCards = new Map<string, NativeCard>(); // exact versioned URI -> card

export function registerNativeCard(resourceUri: string, card: NativeCard) {
  nativeCards.set(resourceUri, card);
}

const native: Handler = (a) => {
  const card = nativeCards.get(a.resourceUri);
  const data = a.result.structuredContent;
  return card && !a.result.isError && card.accepts(data) ? card.render(data, a) : undefined;
};

const sandboxed: Handler = (a, env) =>
  env.canRenderApps ? <McpAppActivity activity={a} fallback={<ToolText activity={a} />} /> : undefined;

const text: Handler = (a) => <ToolText activity={a} />;

/** Order is part of the contract; a test pins it. */
export const HANDLERS: readonly Handler[] = [native, sandboxed, text];

export function resolveSurface(activity: McpAppsActivity, env: SurfaceEnv): ReactNode {
  for (const handle of HANDLERS) {
    const drawn = handle(activity, env);
    if (drawn !== undefined) return drawn;
  }
  return null; // unreachable: the text handler always draws
}
```

`McpAppActivity` and `ToolText` stand for the host's own components: the
mediator that wires the iframe, and a plain renderer for `result.content`.

## Checks

- **Order is pinned.** A test asserts `HANDLERS` is `[native, sandboxed,
  text]`. Swap two entries; the test fails.
- **A version bump falls through.** Render a `v2` activity for a URI that has
  only a `v1` card. The sandboxed app draws it.
- **Bad data falls through.** Render the `v1` URI with `structuredContent`
  that fails the card's schema. The app draws it, not a broken card.
- **The text is never empty.** Render with apps switched off. The tool's text
  appears.
- **Other hosts are untouched.** The same tool, called from ext-apps
  basic-host, renders the app.

## Related

- [Text fallback](/patterns/text-fallback.md): what the last handler shows.
- [Overriding the renderer](/copilotkit/overriding-the-renderer.md) and
  [renderers](/copilotkit/renderers.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Client<>Server Capability Negotiation", "Graceful Degradation": "Tools MUST return meaningful content array even when UI is available": https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^copilotkit-mcp-apps-renderer-1-71-2]: `MCPAppsActivityContentSchema` in `dist/content-schema.mjs`, @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^copilotkit-react-core-1-71-2]: @copilotkit/react-core 1.71.2, `dist/copilotkit-qK-Q3rmE.mjs`: `CopilotKitProvider` builds `[...renderActivityMessagesList, ...builtInActivityRenderers]`, and `useRenderActivityMessage`'s `findRenderer` takes the first renderer whose `activityType` matches: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
