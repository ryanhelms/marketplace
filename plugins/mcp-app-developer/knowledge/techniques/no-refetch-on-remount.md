---
type: Technique
title: No re-fetch on remount
description: Keep an app's HTML, its tool result and its state across theme changes, scrolling and reopened threads, so a remount costs no resources/read and no tool call.
tags: [mcp-apps, technique, caching, performance, host, persistence, copilotkit]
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
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# No re-fetch on remount

**An app that has already rendered should not cost another round trip to come
back.** The host caches the HTML, keeps the stored tool result, and tells live
frames about theme or size changes instead of rebuilding them. The app draws
from the result it is given. Fresh data comes only when the person presses
Refresh.

## Why

- **Remounts are common.** A theme toggle, a resized panel, a transcript that
  unmounts off-screen messages, and every reopened thread can rebuild the
  frame.
- **The built-in renderer reads the HTML again.** CopilotKit 1.71.2's
  `MCPAppsActivityRenderer` creates a new iframe in an effect that depends on
  the agent and on the activity's `resourceUri`, `serverHash` and `serverId`;
  its cleanup removes the iframe.[^copilotkit-react-core-1-71-2] Each setup
  sends a fresh `resources/read` through the agent, with no
  cache.[^copilotkit-mcp-apps-renderer-1-71-2] It does resend the stored tool
  input and result, so the tool itself does not run again.
- **A rebuilt frame loses its state.** Scroll position, an open drawer and a
  chosen filter are gone, and the app may call its tools again.
- **The spec allows caching.** A host MAY prefetch and cache UI resource
  content, and the template is meant to be static.[^mcp-apps-spec-2026-01-26]

## How

| Where | Do this |
|---|---|
| Host | Cache the HTML by server, `resourceUri` and a content hash or server version. Share one in-flight read per key |
| Host | Send theme, locale and size changes to live frames as `ui/notifications/host-context-changed`.[^mcp-apps-spec-2026-01-26] Do not remount them |
| Host | On a reopened thread, give the app the stored result and the time it was fetched |
| App | Draw from the tool result it is sent. Do not call tools on mount to "refresh" |
| App | Keep view state in memory, keyed per render, such as by the `viewUUID` the ext-apps guide puts in the result's `_meta`[^ext-apps-patterns-1-7-5] |
| App | Show "as of <time>" for stored data, with a Refresh button that makes one app-only call |

```ts
// Host side: one cached, single-flight read per server, URI and version.
import type { ReadResourceResult } from "@modelcontextprotocol/sdk/types.js";

const htmlCache = new Map<string, Promise<ReadResourceResult>>();

export function readUiResource(
  system: string, uri: string, version: string,
  read: () => Promise<ReadResourceResult>,
): Promise<ReadResourceResult> {
  const key = `${system}\u0000${uri}\u0000${version}`;
  let hit = htmlCache.get(key);
  if (!hit) {
    hit = read().catch((err) => { htmlCache.delete(key); throw err; }); // do not cache failures
    htmlCache.set(key, hit);
  }
  return hit;
}
```

```ts
// App side: draw from the result; fetch only on Refresh.
import { App } from "@modelcontextprotocol/ext-apps";

type Saved = { filter: Record<string, unknown>; scrollTop: number };
const app = new App({ name: "Submittal register", version: "1.0.0" });
const memory = new Map<string, Saved>(); // lives as long as this frame
let viewKey: string | undefined;

app.addEventListener("toolresult", (result) => {
  viewKey = typeof result._meta?.viewUUID === "string" ? result._meta.viewUUID : undefined;
  render(result.structuredContent, load());           // no tool call here
});

export async function refresh(filter: Record<string, unknown>) {
  const fresh = await app.callServerTool({ name: "procore_submittal_page", arguments: filter });
  if (!fresh.isError) render(fresh.structuredContent, load());
}

export function save(state: Saved) {
  if (!viewKey) return;
  memory.set(viewKey, state);
  try { localStorage.setItem(viewKey, JSON.stringify(state)); } catch { /* opaque origin: no storage */ }
}

function load(): Saved | undefined {
  if (!viewKey) return undefined;
  const kept = memory.get(viewKey);
  if (kept) return kept;
  try { return JSON.parse(localStorage.getItem(viewKey) ?? "null") ?? undefined; } catch { return undefined; }
}

await app.connect();
// render is this app's own function; procore_submittal_page is a sketch name.
```

In React, `useApp` deliberately does not reconnect when its options change and
does not close the `App` on unmount, to survive Strict Mode's double
mount.[^ext-apps-1-7-5] Create the `App` once per frame, not once per render.

## Measurable check

With the network panel open, after the first render:

- toggle the theme: **zero** `resources/read` and **zero** tool calls;
- scroll the message away and back: zero of each;
- reopen the thread: zero tool calls, one cached or zero `resources/read`, and
  the app shows "as of <time>";
- press Refresh: exactly one app-only tool call.

## Pitfalls

- **Caching by URI alone.** A server update that keeps the URI (a bug fix)
  never reaches people. Include a content hash or the server's version in the
  key (see [versioned resource URIs](/techniques/versioned-resource-uris.md)).
- **Caching failures.** A 401 cached for the session keeps the frame blank
  after the person signs in again. Drop failed reads from the cache.
- **`localStorage` may not be there.** Storage depends on the host's
  sandbox. basic-host 1.7.5 gives its inner frame
  `allow-scripts allow-same-origin allow-forms`, so storage works
  there.[^ext-apps-basic-host-1-7-5] A host that leaves out
  `allow-same-origin` makes the guide's `localStorage` recipe fail, which is
  why the sketch keeps state in memory and catches the error. A test in
  basic-host does not prove another host. For state that must survive the
  frame, the guide suggests saving it on the server with an app-only
  tool.[^ext-apps-patterns-1-7-5]
- **Stale data presented as live.** A stored result must say when it was
  fetched.
- **Remounting on host-context changes.** Rebuilding the frame for a theme
  toggle defeats every cache above.

## Related

- [Host context and theming](/spec/host-context-and-theming.md).
- [App bridge](/sdk/app-bridge.md) and
  [built-in MCP Apps renderer](/copilotkit/builtin-mcp-apps-renderer.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: "Resource Discovery", Behavior and Benefits (prefetch and cache; static template); `ui/notifications/host-context-changed` under "MCP Apps Specific Messages", Notifications (Host → View). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `useApp` in `dist/src/react/useApp.d.ts`: "intentionally does NOT re-run when options change … the `App` instance is NOT closed on unmount". https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps `docs/patterns.md` at v1.7.5, "Persisting view state" (`viewUUID` in `CallToolResult._meta` as the `localStorage` key; server-side state through app-only tools). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
[^ext-apps-basic-host-1-7-5]: `examples/basic-host/src/sandbox.ts` at v1.7.5: the inner iframe's `sandbox` is `allow-scripts allow-same-origin allow-forms`. https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
[^copilotkit-react-core-1-71-2]: `MCPAppsActivityRenderer` in `dist/copilotkit-qK-Q3rmE.mjs` of @copilotkit/react-core 1.71.2: effect dependencies `[agent, copilotkit, content.resourceUri, content.serverHash, content.serverId]`; the cleanup removes the iframe; the stored `toolInput` and `result` are resent. https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp` in `dist/session.mjs`: `fetchResource` sends `resources/read` as `forwardedProps.__proxiedMCPRequest` on every setup. https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
