---
type: Example
title: "Procore RFI aging board"
description: A worked MCP App view design over Procore's RFI data that answers "overdue RFIs on project X" with age buckets, ball-in-court and a detail drawer, paging through an app-only tool so the model gets a short summary, debouncing filters for the vendor's rate limit, and staying read-only.
tags: [example, procore, rfis, list-filter-drill, read-only, app-only-tools]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:54:05Z"
stale_after: "2027-01-26T22:54:05Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
---

# Procore RFI aging board

**A worked design, not a runnable project.** It shows how one MCP App view over Procore's API could be laid out. Check every Procore resource and field name against Procore's own API reference before you build it.

**The board answers "overdue RFIs on project X".** It groups overdue RFIs into age buckets, shows who has the ball, and opens a detail drawer with the replies. The model gets a short text summary; the view pages through the full list with an app-only tool. Filter changes are debounced to respect Procore's rate limit. The board is read-only.

## The ask

> Which RFIs are overdue on Demo Tower, and who are they waiting on?

## Server and resource

- **Server:** a Procore MCP server that calls Procore as the signed-in person, with that person's own Procore access.
- **Resource:** `ui://procore/rfi-aging/v1`, MIME type `text/html;profile=mcp-app`.[^mcp-apps-spec-2026-01-26] The version in the URI lets you change the view without breaking threads that show the old one ([versioned resource URIs](/techniques/versioned-resource-uris.md)).
- **Registration:** with the ext-apps server helpers, the UI tool is registered with `registerAppTool` and the view with `registerAppResource`.[^ext-apps-repo] See [server helpers](/sdk/server-helpers.md).

## Tools

| Tool | Visibility | What it does |
|---|---|---|
| `rfi_aging` | `["model", "app"]` | the UI tool: reads the project's RFIs, buckets the overdue ones, returns short text for the model and `structuredContent` for the view |
| `rfi_aging_page` | `["app"]` | pages and filters the RFI list, opens one RFI, lists its replies; nothing else |

A tool whose visibility lacks `"model"` is not shown to the model, and a host must reject a view's call to a tool whose visibility lacks `"app"`.[^mcp-apps-spec-2026-01-26] See [tool visibility](/spec/visibility.md) and [app-only tools](/techniques/app-only-tools.md).

What the view needs from Procore's API: an RFI list for the project that can filter by status, assignee and due date and pages through results; one RFI by id; and one RFI's replies.

## structuredContent

A sketch, not a contract. The view reads its data from `structuredContent`, which the specification says is not added to model context.[^mcp-apps-spec-2026-01-26]

```ts
type AgeBucket = "0-7" | "8-14" | "15-30" | "30+";   // "30+" read as more than 30 days

type RfiAgingData = {
  project: { id: number; name: string };
  asOf: string;                                  // ISO time of the read
  buckets: Array<{ key: AgeBucket; count: number }>;
  ballInCourt: Array<{ party: string; count: number }>;
  rows: Array<{
    id: number;
    number: string;
    subject: string;
    status: string;
    dueDate: string | null;
    daysOverdue: number;
    bucket: AgeBucket;
    assignees: string[];
    ballInCourt: string[];
    webUrl: string;                              // for "Open in Procore"
  }>;
  page: { page: number; perPage: number; hasMore: boolean };
};
```

**Decide before you build:** whether age counts days overdue (from the due date) or days open, and which Procore response fields carry ball-in-court and assignees.

## Text fallback

The model gets only this text. A host that does not render apps shows it alone, so it must answer the question by itself ([text fallback](/patterns/text-fallback.md)).

```text
14 RFIs are overdue on Demo Tower (as of 28 Oct, 14:05).
By days overdue: 0-7: 5 · 8-14: 4 · 15-30: 3 · over 30: 2.
Ball in court: Architect 6, MEP engineer 5, Owner 3.
Oldest: RFI 112 "Level 3 slab penetrations", 41 days overdue.
```

## View

- **Header:** project name, "as of" time, total overdue.
- **Bucket strip:** four counts. Clicking one filters the list.
- **Filters:** assignee, status and age. Changes are debounced and sent as one `rfi_aging_page` call.
- **List:** number, subject, days overdue, ball-in-court, assignees. It pages by page number.
- **Detail drawer:** one RFI with its replies, through `rfi_aging_page`.
- **Open in Procore:** `ui/open-link` with the RFI's web URL. The host should open it in a new tab or the default browser.[^mcp-apps-spec-2026-01-26]
- **Ask about this:** `ui/message`, such as "Summarise the replies on RFI 112". It leads to a follow-up from the model.[^mcp-apps-spec-2026-01-26]
- **Selection:** choosing rows sends `ui/update-model-context`. It does not start a model turn.[^mcp-apps-spec-2026-01-26] See [view-to-host requests](/spec/view-to-host-requests.md).

## Loading, empty and error states

- **Loading:** a skeleton list until the tool result arrives ([loading states](/techniques/loading-states.md)).
- **Empty:** "No overdue RFIs on Demo Tower" with the "as of" time. That is an answer, not an error.
- **Rate limited:** a wait message in the list, keeping the rows already shown.
- **No access:** Procore's refusal, in words. Never show data the person cannot see in Procore.

## CSP

The view declares no `connectDomains` or `resourceDomains`. All data comes through the server's tools, and Procore pages open through `ui/open-link`. With nothing declared, the host's default CSP blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.** The design has no write tool and no write control. Procore's API does allow RFI updates and replies, but answering an RFI is a decision for the person in Procore, not for a board.

## Constraints

| Constraint | Effect on the design |
|---|---|
| a small result for the model | the model gets the summary text; the view reads whole pages through the app-only tool ([dual budget](/techniques/dual-budget.md)) |
| Procore's rate limit, shared by everything on the account | debounce filter changes; cache pages per filter; never re-fetch on remount ([vendor rate limits](/techniques/vendor-rate-limits.md), [no re-fetch on remount](/techniques/no-refetch-on-remount.md)) |
| one server's data | cross-system views stay out of this app ([one server, one app](/patterns/one-server-one-app.md)) |
| read-only | no write tool and no write control |

## Tests

1. The board shows every overdue RFI, past the first page, and its count matches Procore's own.
2. The model's tool result stays short, and the bucket counts in the view match the text.
3. Changing three filters quickly makes one app-only call and starts no model turn.
4. The detail drawer shows the replies for one RFI.
5. "Open in Procore" opens the RFI's page in a new tab.
6. A Procore rate-limit answer shows a wait message, not a blank board.
7. A person without Procore access to the project sees a refusal, not data.
8. In a host that does not render apps, the text alone answers the question.

## Related

- [List, filter, drill pattern](/patterns/list-filter-drill.md)
- [Vendor rate limits](/techniques/vendor-rate-limits.md)
- [Server helpers](/sdk/server-helpers.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: the `ui://` resource and its MIME type, `_meta.ui.visibility`, `structuredContent` not added to model context, `ui/open-link`, `ui/message`, `ui/update-model-context`, and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-repo]: `@modelcontextprotocol/ext-apps` at v1.7.5, `src/server`: `registerAppTool` and `registerAppResource`. https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
