---
type: Example
title: "ACC issues triage board"
description: A worked, read-only MCP App view design over Autodesk Construction Cloud issues that lays out a project's issues in columns by status, with type, location and assignee filters and due-date warnings, loading comments and attachments per issue through an app-only tool.
tags: [example, acc, autodesk, issues, board, read-only, app-only-tools]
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

# ACC issues triage board

**A worked design, not a runnable project.** Check every ACC endpoint, filter and field name against Autodesk's own API reference before you build it.

**The board lays out a project's ACC issues in columns by status.** The person filters by type, location and assignee, and sees warnings for issues near or past their due date. Comments and the attachment list load per issue, through an app-only tool. **It is read-only.**

## The ask

> Triage the open issues on the Demo Tower ACC project. What is overdue on level 3?

## Server and resource

- **Server:** an ACC MCP server that calls Autodesk Platform Services as the signed-in person, with that person's own Autodesk access.
- **Resource:** `ui://acc/issues-triage/v1`.

## Tools

| Tool | Visibility | What it does |
|---|---|---|
| `issues_triage` | `["model", "app"]` | the UI tool: reads the project's issues with the person's filters, plus issue types and the location tree for labels |
| `issues_triage_page` | `["app"]` | pages the issue list; reads one issue's comments and attachments |

What the view needs from the ACC Issues API: an issue list that filters by status, assignee, type, location and due date and pages by offset; one issue's comments and attachments; the issue types; and the project's location tree. Assignee names may need the project's user list.

## structuredContent

A sketch, not a contract:

```ts
type IssuesTriageData = {
  project: { id: string; name: string };
  asOf: string;
  columns: Array<{ status: string; count: number }>;
  types: Array<{ id: string; title: string }>;
  locations: Array<{ id: string; name: string; parentId: string | null }>;
  issues: Array<{
    id: string;                      // GUID
    displayId: number;
    title: string;
    status: string;
    issueTypeId: string;
    issueSubtypeId: string | null;
    locationId: string | null;
    assignedTo: { id: string; name: string } | null;
    dueDate: string | null;
    due: "overdue" | "due-soon" | "ok" | "no-date";
    commentCount: number | null;
    webUrl: string;
  }>;
  page: { offset: number; limit: number; total: number };
};
```

**Decide before you build:** the exact ACC response fields, and how assignee names are resolved.

## Text fallback

```text
Demo Tower (ACC) has 57 open issues (as of 28 Oct, 14:05):
Open 31 · In review 14 · Answered 12.
9 are overdue, 4 of them on Level 3 (all Quality type).
Oldest overdue: #214 "Fire-stopping missing at riser", due 2 Oct.
```

## View

- **Columns:** one per status, with counts.
- **Cards:** title, display id, type, location, assignee, and a due-date warning in text as well as colour.
- **Filters:** type, location (from the location tree), assignee and a search box. Filters run on the server through `issues_triage_page`.
- **Detail:** opening a card loads its comments and attachment list. Attachments open in ACC through `ui/open-link`; they are not embedded.[^mcp-apps-spec-2026-01-26]
- **Ask about this** and selection to model context work as on the [RFI aging board](/examples/procore-rfi-aging.md).

## Loading, empty and error states

- **Loading:** column skeletons; a card's detail has its own skeleton.
- **Empty:** a column with no issues shows "None"; a filter with no match says which filter emptied it.
- **Rate limited:** back off and say so; keep the cards already shown.
- **No access:** Autodesk's refusal, in words.

## CSP

No `connectDomains` or `resourceDomains`. Attachments are opened, not embedded, so no image or file host needs declaring. The host's default CSP then blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.** The ACC Issues API can create and update issues and add comments, but this design leaves them out. Moving a card between columns would be a status change, so the board shows no drag and no write control. To add writes later, follow the [held-write confirmation pattern](/patterns/held-write-confirmation.md).

## Constraints

| Constraint | Effect |
|---|---|
| a small result for the model | the model gets column counts and the overdue few; the view gets the rows |
| Autodesk's rate limit | back off when the remaining quota runs low; do not guess a reset time ([vendor rate limits](/techniques/vendor-rate-limits.md)) |
| offset paging | the view keeps `offset` and `limit` per filter set |
| read-only | no write controls |

## Tests

1. The board renders inline, with column counts that match the text.
2. Choosing a location filters on the server, with one app-only call.
3. Opening a card loads its comments. Attachments open in ACC in a new tab.
4. No control on the board can change an issue.
5. A person without access to the project sees a refusal, not data.
6. Offset paging reaches the last issue of a large project.

## Related

- [List, filter, drill pattern](/patterns/list-filter-drill.md)
- [App-only tools](/techniques/app-only-tools.md)
- [ACC model properties inspector](/examples/acc-model-properties.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `ui/open-link` and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
