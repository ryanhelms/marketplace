---
type: SDK Reference
title: Server helpers (@modelcontextprotocol/ext-apps/server)
description: registerAppTool, registerAppResource and getUiCapability wrap the base MCP server API so a tool and its ui:// view are registered with the UI metadata and MIME type a host looks for.
tags: [mcp-apps, sdk, server, registerAppTool, registerAppResource, typescript]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:55:49Z"
stale_after: "2027-01-26T22:55:49Z"
sources:
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
---

# Server helpers

**Import from `@modelcontextprotocol/ext-apps/server`, and use `registerAppTool` and `registerAppResource` instead of the base SDK's `registerTool` and `registerResource`.** `registerAppTool` writes the UI metadata in both the current and the legacy form. `registerAppResource` defaults the MIME type.[^ext-apps-repo]

## Exports (1.7.5)

| Export | Kind | Purpose |
|---|---|---|
| `registerAppTool(server, name, config, cb)` | function | Registers a tool whose `config._meta` names its view |
| `registerAppResource(server, name, uri, config, readCallback)` | function | Registers a `ui://` resource with the MIME type defaulted |
| `getUiCapability(clientCapabilities)` | function | Returns the client's `io.modelcontextprotocol/ui` settings, or `undefined` |
| `EXTENSION_ID` | const | `"io.modelcontextprotocol/ui"` |
| `RESOURCE_MIME_TYPE` | const | `"text/html;profile=mcp-app"` |
| `RESOURCE_URI_META_KEY` | const | `"ui/resourceUri"`, the deprecated flat key |
| `ToolConfig`, `McpUiAppToolConfig`, `McpUiAppResourceConfig` | types | Config shapes |
| `McpUiReadResourceCallback` (alias `ReadResourceCallback`), `McpUiReadResourceResult` | types | The read callback and its result |
| `ResourceMetadata`, `ToolCallback` | types | Re-exported from `@modelcontextprotocol/sdk/server/mcp.js` |

All names are in `dist/src/server/index.d.ts`.[^ext-apps-1-7-5]

## Signatures

```ts
function registerAppTool<
  OutputArgs extends ZodRawShapeCompat | StandardSchemaWithJSON,
  InputArgs extends undefined | ZodRawShapeCompat | StandardSchemaWithJSON = undefined,
>(
  server: Pick<McpServer, "registerTool">,
  name: string,
  config: McpUiAppToolConfig & { inputSchema?: InputArgs; outputSchema?: OutputArgs },
  cb: ToolCallback<InputArgs extends undefined | ZodRawShapeCompat | AnySchema ? InputArgs : AnySchema>,
): RegisteredTool;

function registerAppResource(
  server: Pick<McpServer, "registerResource">,
  name: string, // human-readable name
  uri: string,  // the ui:// URI the tool points at
  config: McpUiAppResourceConfig,
  readCallback: McpUiReadResourceCallback,
): RegisteredResource;

function getUiCapability(
  clientCapabilities: (ClientCapabilities & { extensions?: Record<string, unknown> }) | null | undefined,
): McpUiClientCapabilities | undefined; // { mimeTypes?: string[] }
```

`config` takes `title`, `description`, `inputSchema`, `outputSchema`, `annotations` and a required `_meta`.[^ext-apps-1-7-5] `McpServer`, `RegisteredTool` and `ToolCallback` come from `@modelcontextprotocol/sdk/server/mcp.js`. The SDK is a peer dependency at `^1.29.0`; this bundle describes 1.30.0.[^ext-apps-1-7-5]

**Use zod for the schemas in 1.7.5.** The types also accept a Standard Schema with JSON Schema support. But a comment in `registerAppTool` says `McpServer` in SDK 1.x still calls zod internals at runtime, so a schema that is not zod fails there.[^ext-apps-repo]

## Minimal server

```ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  registerAppTool,
  registerAppResource,
  RESOURCE_MIME_TYPE,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";

type Rfi = { id: string; subject: string; daysOpen: number };
type LoadOpenRfis = (projectId: string, cursor?: string) =>
  Promise<{ rows: Rfi[]; next?: string }>;

// Change the major version in the URI when an old cached copy of the view would break.
const VIEW_URI = "ui://procore/rfi-aging/v1";

/** `html` is the built single-file view, for example dist/rfi-aging.html read at startup. */
export function registerRfiAging(server: McpServer, html: string, load: LoadOpenRfis): void {
  // Opens the view. Visibility is omitted, so the model sees it and the view may call it.
  registerAppTool(server, "rfi_aging", {
    title: "RFI aging",
    description: "Open RFIs for a project, grouped by days open.",
    inputSchema: { projectId: z.string() },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: VIEW_URI } },
  }, async ({ projectId }) => {
    const page = await load(projectId);
    const oldest = page.rows.reduce((max, r) => Math.max(max, r.daysOpen), 0);
    return {
      // For the model, and for hosts without MCP Apps.
      content: [{ type: "text", text: `${page.rows.length} open RFIs; oldest ${oldest} days.` }],
      // For the view.
      structuredContent: { projectId, ...page },
    };
  });

  // Paging. Only the view may call it; the model never sees it.
  registerAppTool(server, "rfi_aging_page", {
    description: "Next page of the RFI aging list.",
    inputSchema: { projectId: z.string(), cursor: z.string() },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: VIEW_URI, visibility: ["app"] } },
  }, async ({ projectId, cursor }) => {
    const page = await load(projectId, cursor);
    return {
      content: [{ type: "text", text: `${page.rows.length} more RFIs.` }],
      structuredContent: { projectId, ...page },
    };
  });

  registerAppResource(server, "RFI aging view", VIEW_URI, {
    description: "Table of open RFIs by age",
  }, async () => ({
    contents: [{
      uri: VIEW_URI,
      mimeType: RESOURCE_MIME_TYPE,
      text: html,
      // CSP, domain and border go on the contents item.
      _meta: { ui: { prefersBorder: true } },
    }],
  }));
}
```

The shape follows the v1.7.5 quickstart's `server.ts`: one tool, one resource, and the built HTML returned as the resource `text`.[^ext-apps-repo]

This snippet was type-checked with TypeScript 5.9.3 (`strict`, `skipLibCheck`) against `@modelcontextprotocol/ext-apps` 1.7.5, `@modelcontextprotocol/sdk` 1.30.0 and zod 4.6.7, in an empty directory.

## Gotchas

- **Both metadata keys are written.** If only `_meta.ui.resourceUri` is set, `registerAppTool` also sets the legacy `_meta["ui/resourceUri"]`. If only the legacy key is set, it fills in `_meta.ui.resourceUri`. This is for older hosts, so do not remove the duplicate on the wire.[^ext-apps-repo]
- **`name` is a display name.** `registerAppResource`'s second argument is the human-readable name; the URI is the third. The v1.7.5 quickstart passes the URI as both. That works, but a host then shows a URI as the name.[^ext-apps-repo]
- **The default MIME type is for the listing.** `registerAppResource` puts `mimeType: RESOURCE_MIME_TYPE` on the registered resource, before your `config`, so `config` can override it. It does not touch what your read callback returns, so set `mimeType` on each contents item yourself.[^ext-apps-repo]
- **Put `_meta.ui` on the contents item.** `config._meta.ui` appears on the `resources/list` entry and is only a fallback; the contents item's `_meta.ui` takes precedence. The v1.7.5 CSP and CORS guide says to set `csp` and `domain` on the contents items, not in the config.[^ext-apps-repo] See [UI resource](/spec/ui-resource.md).
- **Always return `content`.** Tools MUST return a meaningful content array even when a UI is available.[^mcp-apps-spec-2026-01-26]
- **Mark reads as reads.** Set `readOnlyHint: true` on a tool that only reads. A host can use it to decide what a view may call, as the [App bridge](/sdk/app-bridge.md) example does.
- **Capability checks need a hook.** The `getUiCapability` example in the 1.7.5 source calls it inside `server.server.oninitialized`, because the client's capabilities are unknown before it initializes.[^ext-apps-repo] Read [Capability negotiation](/spec/capability-negotiation.md) before you register different tools per host.
- **zod.** `dist/src/server/index.js` imports `zod/v4` at runtime, so the server needs a zod that provides that subpath. The peer range is `^3.25.0 || ^4.0.0`.[^ext-apps-1-7-5]

[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/server/index.d.ts` (exports and signatures), `dist/src/server/index.js` (runtime imports), `package.json` (`peerDependencies`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/server/index.ts` (`registerAppTool` metadata normalisation and its comment on non-zod schemas, `registerAppResource`, `McpUiAppResourceConfig`, the `getUiCapability` example), `docs/quickstart.md` ("Register the tool and UI resource"), `docs/csp-cors.md`. https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Client<>Server Capability Negotiation", "Server Behavior", Graceful Degradation. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
