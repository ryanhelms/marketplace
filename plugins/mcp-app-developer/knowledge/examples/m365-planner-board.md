---
type: Example
title: "Microsoft 365 Planner board"
description: A worked MCP App view design over Microsoft Graph Planner that shows tasks by bucket, assignee or due date and lets the person move, reassign and re-date them, each change a write the host may hold for confirmation, with the task's ETag sent on every update and a stale ETag handled as a visible failure.
tags: [example, m365, microsoft-graph, planner, board, writes-from-apps, held-write]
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

# Microsoft 365 Planner board

**A worked design, not a runnable project.** Check every Graph endpoint, permission and field against Microsoft's Graph reference before you build it.

**The board shows Planner tasks by bucket, assignee or due date.** The person can drag cards between buckets, reassign them and set due dates. Each change is a write that the host may hold for the person's confirmation, as in the [meeting slot finder](/examples/m365-meeting-slot-finder.md).

## The ask

> Show me the Demo Tower close-out plan in Planner. Move the three inspection tasks to "Ready".

## Server and resource

- **Server:** a Microsoft 365 MCP server that calls Microsoft Graph on behalf of the signed-in person.
- **Resource:** `ui://m365/planner-board/v1`.

## Tools

| Tool | Graph call | Kind |
|---|---|---|
| `planner_board` | the plan, its buckets and its tasks | the UI tool, `["model", "app"]`; read |
| `list_my_planner_tasks` | `GET /me/planner/tasks` | read: the person's own tasks |
| `get_planner_plan` | `GET /planner/plans/{id}` | read |
| `list_plan_buckets` | `GET /planner/plans/{id}/buckets` | read |
| `list_plan_tasks` | `GET /planner/plans/{id}/tasks` | read |
| `get_planner_task` | `GET /planner/tasks/{id}` | read; the response carries the task's `@odata.etag` |
| `update_planner_task` | `PATCH /planner/tasks/{id}` | write; **needs `If-Match` with the task's ETag, or Graph answers 412 Precondition Failed** |

- The view may call the reads with visibility omitted, since the default is `["model", "app"]`.[^mcp-apps-spec-2026-01-26] The write tool must also allow `"app"`. A host may apply a stricter rule of its own to writes from a view; check its documentation.
- If the server has no tool that lists the person's plans, the view starts from a plan the person names, or from their own tasks.

## structuredContent

A sketch, not a contract:

```ts
type PlannerBoardData = {
  plan: { id: string; title: string; owner: string };   // owner: the group that owns it
  asOf: string;
  groupBy: "bucket" | "assignee" | "due";
  buckets: Array<{ id: string; name: string; orderHint: string }>;
  tasks: Array<{
    id: string;
    title: string;
    bucketId: string;
    assignees: Array<{ id: string; name: string }>;
    dueDate: string | null;
    percentComplete: number;
    priority: number;                 // 0-10, lower is more urgent; check Graph's plannerTask reference
    etag: string;                     // sent as If-Match with an update
  }>;
};
```

## Text fallback

```text
"Close-out" plan (Demo Tower group), as of 28 Oct:
To do 14 · In progress 9 · Ready 3 · Done 22.
6 tasks are past due; 4 have no assignee.
Nothing has been changed.
```

## View

- **Board:** columns by bucket; a switch to assignee or due date.
- **Cards:** title, assignees, due date, and priority in text.
- **Drag:** moving a card between buckets calls `update_planner_task` with the new `bucketId` and the task's ETag.
- **Reassign / due date:** from the card's menu; each calls `update_planner_task`.
- **Pending state:** a moved card shows "Waiting for confirmation" until its call returns. It snaps back on an error.

## The writes

The specification lets a host block a view's messages or "subject them to further user approval".[^mcp-apps-spec-2026-01-26] So in any host, each move may wait on a confirmation the host draws. In a host you build, the bundle's rule is that it does: an app's write is confirm or blocked, never direct, even when the person wants moves "saved straight away". See the [held-write confirmation pattern](/patterns/held-write-confirmation.md).

1. Each change sends its own `tools/call` for `update_planner_task`, with the ETag the view holds for that task.
2. Each held call returns its own result or error. The view settles each card on its own.
3. A host may group several quick changes on one confirmation. The view must not assume it does: it treats every call as independent.

### A stale ETag

The ETag sent is the one the view read. If the task changed since, Graph answers 412. Retrying the same call fails again. The view should show the card as failed, re-read the task to get its current state and ETag, and ask the person to make the move again.

## Loading, empty and error states

- **Loading:** column skeletons until the tool result arrives.
- **Empty:** a bucket with no tasks shows "None"; a plan with no buckets says so.
- **No access:** a plan the person is not a member of returns Graph's refusal, in words.
- **Write states:** waiting, done, snapped back on cancel, failed with the reason.

## CSP

No `connectDomains` or `resourceDomains`; the host's default CSP then blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Constraints

| Constraint | Effect |
|---|---|
| confirmation is the host's | no move lands before the person confirms, where the host asks |
| ETag on every update | the view keeps each task's ETag and sends it with the call |
| other people's plans | the server should refuse tasks in plans the person is not a member of |

## Tests

1. The board renders a plan the person belongs to.
2. Dragging three cards quickly makes three calls, and Planner is unchanged until they are confirmed.
3. Confirming two and cancelling one moves two cards; the third snaps back.
4. A forced failure on one change shows that card as failed and the others as done.
5. A task changed in Planner after it was read fails with a message, not silently.
6. A task in a plan the person does not belong to cannot be changed.

## Related

- [Held-write confirmation pattern](/patterns/held-write-confirmation.md)
- [Microsoft 365 meeting slot finder](/examples/m365-meeting-slot-finder.md)
- [Tool visibility](/spec/visibility.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `_meta.ui.visibility` and its default, the host's right to block or ask approval for a view's messages, and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
