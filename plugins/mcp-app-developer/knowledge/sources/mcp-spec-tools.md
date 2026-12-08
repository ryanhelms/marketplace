---
type: Reference
title: "MCP specification 2025-11-25: Tools"
description: "The core MCP specification's page on tools, at the revision the installed SDK implements."
resource: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
tags: [source, mcp, spec, tools]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:12:03Z"
stale_after: "2027-01-26T23:12:03Z"
---

# MCP specification 2025-11-25: Tools

The core MCP page on tools, at protocol revision 2025-11-25.

- **Why this revision:** `@modelcontextprotocol/sdk` 1.30.0, the version this bundle describes, names 2025-11-25 as its `LATEST_PROTOCOL_VERSION`. The site's `latest` pointed at revision 2026-07-28 on 2026-10-28.
- **Authoritative for:** the `Tool` and `CallToolResult` shapes MCP Apps reuses (`inputSchema`, `outputSchema`, `annotations`, `content`, `structuredContent`, `isError`, `_meta`), and the rule that a tool returning structured content SHOULD also return the serialized JSON in a text block.
- **Newer revision:** 2026-07-28 adds that the `tools/list` set MUST NOT vary per connection, though it MAY vary by the authorization on the request. 2025-11-25 has no such rule.
