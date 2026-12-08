---
okf_version: "0.2"
---

# MCP Apps knowledge bundle

What a TypeScript developer needs to build MCP servers that ship interactive views, the views themselves, and the hosts that render them. Start with the [MCP Apps overview](/spec/overview.md).

The bundle follows the Open Knowledge Format, version 0.2: one concept per markdown file, its path is its ID, and every folder has an `index.md`. Every concept is a `draft` written by a process and checked against the sources it cites; none is verified by a person yet. Versions: the MCP Apps specification 2026-01-26, `@modelcontextprotocol/ext-apps` 1.7.5, CopilotKit 1.71.2 and AG-UI 0.0.59.

## Protocol and SDK

- [Specification](/spec/index.md) - what the MCP Apps extension (stable 2026-01-26) requires of servers, views and hosts, and where ext-apps 1.7.5 differs from it.
- [SDK](/sdk/index.md) - `@modelcontextprotocol/ext-apps` 1.7.5: server helpers, the `App` class, React hooks, `AppBridge` and the single-file build.

## Hosting on AG-UI and CopilotKit

- [AG-UI](/ag-ui/index.md) - AG-UI 0.0.59 events and activities, the MCP Apps middleware, proxied requests and the HTTP agent.
- [CopilotKit](/copilotkit/index.md) - CopilotKit 1.71.2 renderers, its built-in MCP Apps renderer and when a host replaces it, versions, and overriding the renderer.
- [A2UI](/a2ui/index.md) - when A2UI is worth considering instead of, or beside, MCP Apps.

## Building views

- [Patterns](/patterns/index.md) - reusable shapes for a view, such as list-filter-drill, record viewer and held-write confirmation.
- [Techniques](/techniques/index.md) - specific methods: size budgets, versioned resource URIs, app-only tools, model context updates, streaming input, loading states and the dev loop.
- [Examples](/examples/index.md) - the ten planned views for Procore, Autodesk Construction Cloud, Microsoft 365 and CxAlloy.
- [Playbooks](/playbooks/index.md) - what to do when a view is blank, fills in only when its result lands seconds later, is blocked by CSP, gets a 401, re-asks a question, stops resizing, mismatches the theme, does nothing when clicked, or fails to open a link.

## Provenance

- [Sources](/sources/index.md) - every source this bundle cites, with the version or commit read and what it is authoritative for.
- [Change log](/log.md) - what changed in this bundle, newest first.
