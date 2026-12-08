---
type: Example
title: "CxAlloy commissioning readiness"
description: A worked, read-only MCP App view design over CxAlloy data that shows how ready a project is for commissioning (checklists, functional tests, open issues) and drills down from building to equipment to one asset's tests and issues, reusing the server's existing read tools as the view's drill-down calls.
tags: [example, cxalloy, commissioning, drill-down, read-only, app-only-tools]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:54:05Z"
stale_after: "2027-01-26T22:54:05Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
---

# CxAlloy commissioning readiness

**A worked design, not a runnable project.** Check every CxAlloy resource and field name against CxAlloy's own API reference before you build it.

**The app shows how ready a project is for commissioning.** It puts a view on a project-status tool and drills down through checklist progress, tests, the location tree and equipment with calls from the view. It is a good first app for a server that already has read tools: every drill step can reuse a tool the model already calls.

## The ask

> How ready is Demo Tower for commissioning? Where are we behind?

## Server and resource

- **Server:** a CxAlloy MCP server that reads CxAlloy for the signed-in person and refuses a project that person is not a member of.
- **Resource:** `ui://cxalloy/commissioning-readiness/v1`.

## Tools

| Tool | Visibility | What it returns |
|---|---|---|
| `project_status` | gains `_meta.ui.resourceUri`; model and app | issue totals, open and closed, open by discipline and priority; checklists by status; tests by status; a `truncated` flag per entity |
| `checklist_progress` | omitted | checklist counts by status and by type, with optional filters |
| `location_tree` | omitted | buildings with their floors, zones, spaces and systems |
| `list_equipment` | omitted | a capped page of equipment plus a status breakdown; filters by status, building, discipline and type |
| `list_tests` | omitted | a capped page of tests plus a status breakdown; filters by status, discipline and asset |
| `list_issues` | omitted | a capped page of issues; can add an asset's issues to the last drill level |

**The drill-down tools need no visibility change.** An omitted visibility means `["model", "app"]`, so the view may call them and the model keeps them.[^mcp-apps-spec-2026-01-26] Marking them `["app"]` would hide them from the model. See [tool visibility](/spec/visibility.md).

Mark every one of these tools `readOnlyHint: true`, so a host can tell they only read.

### Readiness by discipline and by system

If the server only counts checklists by type, and no tool counts by system, there are two choices:

- the server adds a by-discipline and by-system breakdown; or
- the view computes it from the equipment and test lists, with app-only calls.

The first is cheaper for the view and gives the model the same numbers.

## structuredContent

A sketch, not a contract:

```ts
type ReadinessData = {
  project: { id: string; name: string; phase: string };
  asOf: string;
  issues: { total: number; open: number; openByDiscipline: Record<string, number>; truncated: boolean };
  checklists: { total: number; byStatus: Record<string, number>; truncated: boolean };
  tests: { total: number; byStatus: Record<string, number>; truncated: boolean };
  byDiscipline?: Array<{                 // filled by calls from the view
    discipline: string;
    checklistsDone: number;
    checklistsTotal: number;
    testsPassed: number;
    testsTotal: number;
    openIssues: number;
  }>;
};

type DrillLevel =
  | { level: "building"; buildings: Array<{ id: string; name: string; systems: number }> }
  | { level: "equipment"; building: string; rows: Array<{ id: string; name: string; status: string; discipline: string }> }
  | { level: "asset"; asset: string; tests: Array<{ id: string; name: string; status: string }>; issues: Array<{ id: string; name: string; status: string }> };
```

Status names (such as "Not Started") are CxAlloy's own and can differ per project. The view shows them as they come.

## Text fallback

```text
Demo Tower commissioning (phase: Construction), as of 28 Oct:
Checklists: 412 of 1,180 complete (35%). Functional tests: 38 of 260 passed (15%).
Open issues: 74 (Mechanical 41, Electrical 22, Plumbing 11).
Behind: Mechanical tests (9 of 140 passed).
```

## View

- **Summary:** three meters (checklists, tests, open issues), each with its numbers in text.
- **By discipline:** one row per discipline, filled by view calls as they return.
- **Drill:** building → equipment → one asset's tests and issues. A breadcrumb leads back.
- **Filters:** equipment by building; tests by asset; issues by asset.
- **Ask about this:** on any level, a `ui/message` such as "Why are the Mechanical tests behind?"[^mcp-apps-spec-2026-01-26]
- **Selection:** choosing equipment sends `ui/update-model-context` with its names.[^mcp-apps-spec-2026-01-26]

## Loading, empty and error states

- **Loading:** the summary renders from the tool result; discipline rows and drill levels show skeletons while their calls run.
- **Empty:** a building with no equipment, or an asset with no tests, says so.
- **Truncated:** each `truncated` flag is shown in the view, never hidden.
- **Not a member:** the server's refusal, in words, not an empty board.

## CSP

No `connectDomains` or `resourceDomains`; the host's default CSP then blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.** If the server ever adds a write tool, it should state `readOnlyHint: false` and register only when writes are switched on.

## Constraints

| Constraint | Effect |
|---|---|
| row caps on list tools | show the cap and the `truncated` flag; narrow with filters |
| CxAlloy's rate limits are not documented | send drill calls one at a time; retry a 429 once, honouring `Retry-After` ([vendor rate limits](/techniques/vendor-rate-limits.md)) |
| exact-match filters | building, discipline and status filters use CxAlloy's exact names, taken from earlier results |

## Tests

1. Ask for readiness. The app renders inline, with the same numbers as the text.
2. Drill down to one asset. Each level makes one call from the view and starts no model turn.
3. Send "Ask about this". One user message and one answer appear.
4. A request to an undeclared domain from the view is blocked by its CSP.
5. A person who is not on the project gets the server's refusal, not data.

## Related

- [List, filter, drill pattern](/patterns/list-filter-drill.md)
- [Tool visibility](/spec/visibility.md)
- [CxAlloy functional test reviewer](/examples/cxalloy-functional-test-reviewer.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `_meta.ui.visibility` and its default, `ui/message`, `ui/update-model-context`, and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
