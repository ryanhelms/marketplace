---
type: Reference
title: "MCP specification 2025-11-25: Progress"
description: "The core MCP specification's page on progress notifications, at the revision the installed SDK implements."
resource: https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/progress
tags: [source, mcp, spec, progress]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-11-03T15:28:08Z"
stale_after: "2027-02-01T15:28:08Z"
---

# MCP specification 2025-11-25: Progress

The core MCP page on progress tracking, at protocol revision 2025-11-25, read on 2026-11-03.

- **Why this revision:** `@modelcontextprotocol/sdk` 1.30.0, the version this bundle describes, names 2025-11-25 as its `LATEST_PROTOCOL_VERSION`.
- **Authoritative for:** the `progressToken` a requester puts in the request's `_meta`, the `notifications/progress` parameters (`progressToken`, `progress`, optional `total` and `message`), and the rules on them: `progress` increases with every notification, `total` may be omitted when unknown, and notifications stop when the operation completes.
