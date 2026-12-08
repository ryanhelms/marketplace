---
type: Example
title: "Procore submittal register and risk timeline"
description: A worked MCP App view design over Procore's submittal data that groups a project's submittals by spec section, plots each required-on-site date against status on a timeline, flags overdue reviewers, and loads approvers through an app-only tool only when a submittal is opened.
tags: [example, procore, submittals, timeline, read-only, app-only-tools]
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

# Procore submittal register and risk timeline

**A worked design, not a runnable project.** Check every Procore resource and field name against Procore's own API reference before you build it.

**The register groups a project's submittals by spec section and shows, on a timeline, each required-on-site date against the submittal's status.** Overdue reviewers are highlighted. Detail and approvers load through an app-only tool, only when the person opens a submittal.

## The ask

> Show me the submittal register for Demo Tower. Which ones are at risk of holding up the site?

## Server and resource

- **Server:** a Procore MCP server that calls Procore as the signed-in person, as for the [RFI aging board](/examples/procore-rfi-aging.md).
- **Resource:** `ui://procore/submittal-register/v1`.

## Tools

| Tool | Visibility | What it does |
|---|---|---|
| `submittal_register` | `["model", "app"]` | the UI tool: reads the project's submittals and spec sections, groups and scores the rows |
| `submittal_register_page` | `["app"]` | pages and filters the submittal list; opens one submittal with its approvers |

What the view needs from Procore's API: a submittal list that filters by status, spec section and due date; the project's specification sections; and one submittal with its approver workflow.

## structuredContent

A sketch, not a contract:

```ts
type SubmittalRegisterData = {
  project: { id: number; name: string };
  asOf: string;
  sections: Array<{
    specSectionId: number;
    number: string;                 // e.g. "08 71 00"
    title: string;
    counts: { total: number; open: number; atRisk: number };
  }>;
  rows: Array<{
    id: number;
    number: string;
    title: string;
    specSectionId: number;
    status: string;
    dueDate: string | null;
    requiredOnSiteDate: string | null;
    risk: "late" | "at-risk" | "on-track" | "no-date";
    reviewerOverdue: boolean;
    webUrl: string;
  }>;
  page: { page: number; perPage: number; hasMore: boolean };
};
```

**Decide before you build:** which Procore fields carry the required-on-site date and the approver workflow, and the rule that scores `risk`. For example, "at risk" when the required-on-site date falls inside the submittal's remaining review time.

## Text fallback

```text
Demo Tower has 86 submittals in 23 spec sections (as of 28 Oct, 14:05).
9 are at risk of missing their required-on-site date; 3 are already late.
Most at risk: 08 71 00 Door hardware (4), 23 31 13 Ductwork (2).
5 submittals wait on a reviewer who is past due.
```

## View

- **Left:** spec sections with counts and an at-risk badge. Clicking one filters the list.
- **Centre:** a timeline per submittal, with today, the due date and the required-on-site date. Status is shown in text as well as colour.
- **Highlight:** rows whose current reviewer is past due.
- **Detail:** opening a row loads one submittal with its approvers and their dates.
- **Open in Procore**, **Ask about this** and selection to model context work as on the [RFI aging board](/examples/procore-rfi-aging.md).

## Loading, empty and error states

- **Loading:** section list and timeline skeletons; the detail panel has its own skeleton.
- **Empty:** "No submittals on this project" or "No submittals in this section".
- **Missing dates:** a row with no required-on-site date shows "no date" and is scored `no-date`, never as on track.
- **Error:** a vendor error or rate-limit wait shown in the panel that failed; the rest keeps its data.

## CSP

No `connectDomains` or `resourceDomains`: data comes through tools and Procore pages open through `ui/open-link`. The host's default CSP then blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.** The register has no write tool and no write control.

## Constraints

| Constraint | Effect |
|---|---|
| a small result for the model | the model gets section counts and the riskiest few; the view gets rows through the app-only tool |
| Procore's rate limit | approvers load per row on demand, never for the whole list |
| large registers | page by page number; filter by section on the server |

## Tests

1. The register renders inline, and the model's result stays short.
2. Section counts in the view match the text.
3. Opening one submittal makes one app-only call and shows its approvers.
4. Rows whose reviewer is past due are marked with text as well as colour.
5. A section filter makes one app-only call and starts no model turn.
6. In dark mode the timeline follows the host's style variables ([host style variables](/techniques/host-style-variables.md)).

## Related

- [Procore RFI aging board](/examples/procore-rfi-aging.md)
- [Record viewer pattern](/patterns/record-viewer.md)
- [Host style variables](/techniques/host-style-variables.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: the default-deny CSP built from `_meta.ui.csp`. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
