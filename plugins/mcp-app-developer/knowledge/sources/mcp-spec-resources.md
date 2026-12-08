---
type: Reference
title: "MCP specification 2025-11-25: Resources"
description: "The core MCP specification's page on resources, at the revision the installed SDK implements."
resource: https://modelcontextprotocol.io/specification/2025-11-25/server/resources
tags: [source, mcp, spec, resources]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:12:03Z"
stale_after: "2027-01-26T23:12:03Z"
---

# MCP specification 2025-11-25: Resources

The core MCP page on resources, at protocol revision 2025-11-25.

- **Why this revision:** it is the newest one `@modelcontextprotocol/sdk` 1.30.0 implements.
- **Authoritative for:** `resources/list`, `resources/read` and the contents item (`uri`, `mimeType`, `text` or `blob`, `_meta`), on which MCP Apps builds its `ui://` resources. A resource that is not found is error `-32002` in this revision.
- **Newer revision:** 2026-07-28 makes not-found `-32602`, and says clients SHOULD also accept `-32002`.
