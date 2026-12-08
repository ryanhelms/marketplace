---
type: Specification
title: UI resource (ui:// and text/html;profile=mcp-app)
description: A view is an MCP resource with a ui:// URI and MIME type text/html;profile=mcp-app whose content is one HTML5 document plus optional _meta.ui settings.
tags: [mcp-apps, spec, resources, ui-scheme, mime-type]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:53:28Z"
stale_after: "2027-01-26T22:53:28Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: mcp-apps-spec-draft
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/07cda2513b0b691ac261ac69c856062c9afb2824/specification/draft/apps.mdx
    title: "MCP Apps specification, draft (read at 07cda25)"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: mcp-spec-resources
    resource: https://modelcontextprotocol.io/specification/2025-11-25/server/resources
    title: "MCP specification 2025-11-25: Resources"
---

# UI resource

**A view is an ordinary MCP resource with two fixed conventions: a `ui://` URI and the MIME type `text/html;profile=mcp-app`.** The host reads it with `resources/read` and loads the HTML into a sandbox.[^mcp-apps-spec-2026-01-26]

## Content requirements

The specification sets four rules for the resource content:[^mcp-apps-spec-2026-01-26]

1. The URI MUST start with `ui://`.
2. `mimeType` MUST be `text/html;profile=mcp-app`. Other types are reserved for future extensions.
3. Content MUST come as either `text` (a string) or `blob` (base64).
4. Content MUST be a valid HTML5 document.

The SDK exports the MIME type as `RESOURCE_MIME_TYPE`.[^ext-apps-1-7-5]

## Declaration and contents

The resource appears in two places, like any MCP resource:[^mcp-apps-spec-2026-01-26][^mcp-spec-resources]

| Shape | Where it appears | Fields |
|---|---|---|
| Declaration | `resources/list` | `uri`, `name`, `description?`, `mimeType`, `_meta?.ui` |
| Contents item | `resources/read` result `contents[]` | `uri`, `mimeType`, `text` or `blob`, `_meta?.ui` |

On the declaration the specification says `mimeType` SHOULD be `text/html;profile=mcp-app`; on the contents item it MUST be.[^mcp-apps-spec-2026-01-26] `_meta.ui` holds `csp`, `permissions`, `domain` and `prefersBorder`. See [CSP and permissions](/spec/csp-and-permissions.md).

```json
{
  "contents": [{
    "uri": "ui://procore/rfi-aging/v1",
    "mimeType": "text/html;profile=mcp-app",
    "text": "<!DOCTYPE html><html>…</html>",
    "_meta": {
      "ui": {
        "prefersBorder": true
      }
    }
  }]
}
```

## Where to put `_meta.ui`

**Put it on the contents item returned by `resources/read`.** Every reading agrees on that location:

- The 2026-01-26 text shows `_meta.ui` on both the declaration and the contents item, but states no rule for which one wins. Its CSP construction example reads the contents item.[^mcp-apps-spec-2026-01-26]
- The draft specification adds the rule: hosts MUST check both places, prefer the contents item, and fall back to the declaration. The draft is not normative.[^mcp-apps-spec-draft]
- In 1.7.5, `_meta.ui` on the `registerAppResource` config goes on the `resources/list` entry as a listing-level fallback, and the contents-item value wins when both exist.[^ext-apps-1-7-5] The CSP and CORS guide says to set `csp` and `domain` in the read callback's `contents[]`, not in the config.[^ext-apps-repo]

A host built only to the stable text may read only the contents item, so do not rely on the listing fallback.

## Why resources are predeclared

The specification chose predeclared resources over HTML embedded in each tool result. The reasons it gives:[^mcp-apps-spec-2026-01-26]

- The host can prefetch the template before the tool runs.
- Presentation (static template) is separate from data (tool result), which helps caching.
- The host can review templates.
- It matches MCP's resource discovery pattern.

So the HTML should be the same for every call. Data reaches the view through the tool result, not through the HTML. See [Host-to-view notifications](/spec/host-to-view-notifications.md).

## What this means for a server

- Serve one built HTML file per view, with scripts and styles inlined. See [Single-file build](/sdk/single-file-build.md) and the CSP caveat for fonts in [CSP and permissions](/spec/csp-and-permissions.md).
- Use `registerAppResource` from `@modelcontextprotocol/ext-apps/server`. It defaults `mimeType` on the `resources/list` entry only. Set `mimeType: RESOURCE_MIME_TYPE` on each contents item your read callback returns.[^ext-apps-1-7-5]
- If the resource does not exist, return a JSON-RPC error. The 2025-11-25 core specification uses `-32002` for resource not found.[^mcp-spec-resources]

## What this means for a host

- Fetch with `resources/read`, check the MIME type, and take `_meta.ui` from the contents item.
- Accept `text` or `blob`. Decode `blob` from base64.
- You MAY prefetch and cache the content.[^mcp-apps-spec-2026-01-26] That is why servers version their URIs ([Versioned resource URIs](/techniques/versioned-resource-uris.md)).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "UI Resource Format" (`UIResource`, the `resources/read` response, Content Requirements), "Resource Discovery" (Behavior), "Design Decisions" §1, "Content Security Policy Enforcement". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^mcp-apps-spec-draft]: MCP Apps specification, draft — "UI Resource Format", "Metadata Location". https://github.com/modelcontextprotocol/ext-apps/blob/07cda2513b0b691ac261ac69c856062c9afb2824/specification/draft/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/app.d.ts` (`RESOURCE_MIME_TYPE`), `dist/src/server/index.d.ts` (`McpUiAppResourceConfig`, `registerAppResource`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `docs/csp-cors.md` ("CSP & CORS"). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/csp-cors.md
[^mcp-spec-resources]: MCP specification 2025-11-25, Resources — "Data Types" (Resource, Resource Contents), "Error Handling". https://modelcontextprotocol.io/specification/2025-11-25/server/resources
