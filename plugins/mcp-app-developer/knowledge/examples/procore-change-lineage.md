---
type: Example
title: "Procore change-event to change-order lineage"
description: A worked MCP App view design over Procore's change-management data that traces one change event through its potential change orders and change order packages to the budget lines it moved, expanding one level per app-only call and handing a node back to the conversation with "Explain this variance".
tags: [example, procore, change-events, change-orders, lineage, lazy-loading, read-only]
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

# Procore change-event to change-order lineage

**A worked design, not a runnable project.** Check every Procore resource and field name against Procore's own API reference before you build it.

**The app traces one change event to the money it moved.** It shows the change event, then its potential change orders (PCOs), the change order package and the budget lines. Each node shows its amount and a tone, and expands only when the person opens it. "Explain this variance" hands a node back to the conversation.

## The ask

> How did change event 47 on Demo Tower end up in the budget?

## Server and resource

- **Server:** a Procore MCP server that calls Procore as the signed-in person, as for the [RFI aging board](/examples/procore-rfi-aging.md).
- **Resource:** `ui://procore/change-lineage/v1`.

## Tools

| Tool | Visibility | What it does |
|---|---|---|
| `change_lineage` | `["model", "app"]` | reads one change event and the first level below it |
| `change_lineage_expand` | `["app"]` | expands one node: its PCOs, its change order packages, or the budget lines it touches |

What the view needs from Procore's API: one change event; the PCOs and change order packages of a project, each list and by id; and the budget line items of a budget view.

**Decide before you build:** how a change event links to its PCOs in Procore's API. If the link lives in change-event line items, the server needs those reads before the view can expand that level.

## structuredContent

A sketch, not a contract:

```ts
type LineageNode = {
  id: string;                                  // "change_event:47", "pco:310", …
  kind: "change_event" | "pco" | "co_package" | "budget_line";
  number: string;
  title: string;
  status: string;
  amount: { value: number; currency: string } | null;
  tone: "ok" | "warn" | "crit";                // the app's own scale
  childCount: number | null;                   // null until expanded
  webUrl: string;
};

type ChangeLineageData = {
  project: { id: number; name: string };
  asOf: string;
  root: LineageNode;
  children: Record<string, LineageNode[]>;     // filled as nodes are expanded
};
```

## Text fallback

```text
Change event 47 "Owner-requested lobby finishes" (Demo Tower, as of 28 Oct):
2 PCOs (PCO 310 approved, PCO 314 pending) → CO package 12, approved.
Approved amount CAD 184,300; budget line 09-6000 Flooring moved by CAD 121,000.
PCO 314 (CAD 22,500) is still pending and not yet in a package.
```

## View

- **Tree, left to right:** change event → PCOs → CO packages → budget lines.
- **Each node:** number, title, status, amount and tone. Tone is shown in text as well as colour.
- **Expand:** loads that node's children with one app-only call.
- **Explain this variance:** on a node, sends `ui/message`, such as "Explain the variance between PCO 314 and CO package 12". It leads to a follow-up from the model.[^mcp-apps-spec-2026-01-26]
- **Open in Procore:** per node, through `ui/open-link`.

## Loading, empty and error states

- **Loading:** the root renders from the tool result; an expanding node shows a skeleton row.
- **Empty:** a change event with no PCOs says so, and has no expand control.
- **Error:** a failed expand shows the error on that node with Retry; the rest of the tree stays.

## CSP

No `connectDomains` or `resourceDomains`; the host's default CSP then blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.**

## Constraints

| Constraint | Effect |
|---|---|
| Procore's rate limit | expand one level at a time; never prefetch the whole tree |
| a small result for the model | the model gets the root, the totals and the open items; the tree stays in the view |
| node identity | node ids carry their kind, so an expanded node is fetched once and cached ([no re-fetch on remount](/techniques/no-refetch-on-remount.md)) |

## Tests

1. The first level renders with the change event's totals, and the model's result stays short.
2. Expanding a PCO makes one app-only call and shows its packages.
3. Collapsing and re-expanding a node makes no new call.
4. "Explain this variance" adds one user message and one model answer.
5. Amounts match Procore for a known fixture project.

## Related

- [Native override pattern](/patterns/native-override.md)
- [Model context updates](/techniques/model-context-updates.md)
- [No re-fetch on remount](/techniques/no-refetch-on-remount.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `ui/message` and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
