---
type: Technique
title: Versioned, immutable resource URIs
description: A convention, not a spec rule - put the app's major version in its ui:// URI, never change what a published major means, and give anything that caches the HTML a key that changes with its content.
tags: [mcp-apps, technique, caching, versioning, resources, persistence]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:58:43Z"
stale_after: "2027-10-28T22:58:43Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
---

# Versioned, immutable resource URIs

**Name each app `ui://<server>/<app>/v<major>`, and treat a published major as
a contract.** A change the stored data can still drive keeps the URI. A change
that needs a new data shape gets `v2`, and the server keeps serving `v1` for
threads saved with it. This is a convention. The spec does not ask for it.

## Why

- **The spec fixes only the scheme.** A UI resource URI MUST start with
  `ui://`.[^mcp-apps-spec-2026-01-26] Nothing in the spec mentions versions,
  immutability or a path format. Its own examples are
  `ui://weather-server/dashboard-template` and `ui://weather-dashboard`. The
  ext-apps examples name files instead, such as `ui://get-time/mcp-app.html`
  and `ui://dashboard/view.html`.[^ext-apps-repo] So the version in the path
  is ours to choose and to enforce.
- **Hosts may cache.** A host "MAY prefetch and cache UI resource content",
  and the spec separates the static template from the dynamic data so that it
  can.[^mcp-apps-spec-2026-01-26] The spec says nothing about when a cached copy
  goes stale. A URI whose meaning never changes makes that question safe.
- **Stored threads may point at URIs.** CopilotKit's activity content keeps
  `resourceUri`, `serverId`, `serverHash`, `toolInput` and `result`
  together.[^copilotkit-mcp-apps-renderer-1-71-2] A host that stores it and
  shows it again when a thread is reopened needs the URI to still resolve to
  an app that understands the stored result.

## How

| Change | URI | What else |
|---|---|---|
| Style, copy or a bug fix that reads the same data | Same URI | New content hash, so caches refresh |
| A new optional field the app shows when present | Same URI | The app still works without the field |
| A renamed or removed field, or a new required one | New major: `/v2` | Keep registering `/v1` while stored activities use it |
| A different app entirely | New app name | |

The server registers each live major as its own resource. Its tools point at
the newest major.

```ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAppResource, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/** Every major still served. v1 stays while stored threads reference it. */
const MAJORS = [1, 2] as const;
const APP = "issue-list";
export const ISSUE_LIST_URI = `ui://tracker/${APP}/v${MAJORS[MAJORS.length - 1]}`;

export function registerIssueListApps(server: McpServer) {
  for (const major of MAJORS) {
    const uri = `ui://tracker/${APP}/v${major}`;
    const html = readFileSync(`dist/views/${APP}-v${major}/index.html`, "utf8"); // read once
    const hash = createHash("sha256").update(html).digest("hex").slice(0, 16);
    registerAppResource(server, `Issue list v${major}`, uri, {
      mimeType: RESOURCE_MIME_TYPE,
      _meta: { contentHash: hash }, // our own key, for hosts and tests; not a spec field
    }, async () => ({
      contents: [{ uri, mimeType: RESOURCE_MIME_TYPE, text: html,
        _meta: { ui: { prefersBorder: true } } }],
    }));
  }
}
```

`_meta.contentHash` is a convention of this sketch, not part of the spec.
`registerAppResource`'s config accepts extra `_meta` keys.[^ext-apps-1-7-5]

A host that caches HTML needs a key that changes when the content does. The
`serverHash` in CopilotKit's activity content does not.[^copilotkit-mcp-apps-renderer-1-71-2]
The AG-UI middleware computes it as an MD5 of the server's type and
URL,[^ag-ui-mcp-apps-middleware] so it names the server, not the app's HTML. Use
server, URI and a content hash or a server version.

## Measurable check

- **Format.** A test asserts every `resourceUri` on the server matches
  `^ui://[a-z0-9-]+/[a-z0-9-]+/v[0-9]+$`.
- **Nothing published disappears.** The repo keeps a list of every URI it has
  shipped. A test asserts each still answers `resources/read` with `mimeType`
  `text/html;profile=mcp-app`. Delete a major from `MAJORS`; the test fails.
- **Old data still renders.** An app test feeds each major the oldest stored
  result fixture for that major.

## Pitfalls

- **Same URI, breaking change.** A host serving cached `v1` HTML then draws new
  data with old code, or old stored data with new code. Both fail quietly.
- **Version in the file name only.** `ui://x/view.html` with a `?v=2` query, or
  a hash in the bundle's file name, does not tell a host or a reader that the
  data contract changed.
- **The deprecated flat key.** Write `_meta.ui.resourceUri`, not
  `_meta["ui/resourceUri"]`, which the spec deprecates and will remove before
  GA.[^mcp-apps-spec-2026-01-26] `registerAppTool` fills in the legacy key for
  older hosts by itself.[^ext-apps-1-7-5]
- **Removing a major too early.** A reopened thread that still references it
  loses its app. Retire a major only when no stored activity uses it.

## Related

- [UI resource](/spec/ui-resource.md) and [tool metadata](/spec/tool-metadata.md).
- [No re-fetch on remount](/techniques/no-refetch-on-remount.md): the cache
  this makes safe.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: `UIResource.uri` and "Content Requirements" (`ui://` scheme); "Resource Discovery", Behavior ("Host MAY prefetch and cache UI resource content") and Benefits ("Separate template (static) from data (dynamic)"); the deprecation notice for `_meta["ui/resourceUri"]`. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-repo]: ext-apps at v1.7.5: `docs/quickstart.md` and `examples/quickstart/server.ts` (`ui://get-time/mcp-app.html`), `docs/csp-cors.md` (`ui://dashboard/view.html`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-1-7-5]: `McpUiAppResourceConfig` and `registerAppTool` in `dist/src/server/index.d.ts`: extra `_meta` keys are allowed, and "if `_meta.ui.resourceUri` is set, the legacy `_meta["ui/resourceUri"]` key is also populated". https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^copilotkit-mcp-apps-renderer-1-71-2]: `MCPAppsActivityContentSchema` (`result`, `resourceUri`, `serverHash`, `serverId`, `toolInput`) in `dist/content-schema.mjs`. https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^ag-ui-mcp-apps-middleware]: `dist/index.mjs` of @ag-ui/mcp-apps-middleware 0.1.2: `serverHash` is `md5(JSON.stringify({type, url}))` of the server configuration. https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
