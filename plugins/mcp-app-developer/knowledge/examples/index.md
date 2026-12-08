# Examples

Ten worked MCP App view designs over real construction and office vendor APIs. **They are designs, not runnable projects.** Each shows one view's purpose, its data shape, which tools the model sees and which only the view calls, its `ui://` URI, CSP, loading, empty and error states, text fallback, and tests. Check vendor endpoint and field names against each vendor's own API reference before you build.

Each returns short text for the model and `structuredContent` for the view, under a versioned `ui://<server>/<app>/v1`. Paging and drill-down use calls from the view. The Procore, ACC and CxAlloy views are read-only. The two Microsoft 365 views write, and show how a view handles a write the host holds for confirmation.

## Procore

- [RFI aging board](/examples/procore-rfi-aging.md): overdue RFIs by age bucket and ball-in-court, with a detail drawer.
- [Submittal register and risk timeline](/examples/procore-submittal-register.md): submittals by spec section, required-on-site date against status, overdue reviewers.
- [Change-event to change-order lineage](/examples/procore-change-lineage.md): change event → PCOs → CO package → budget lines, expanded lazily.
- [Daily log calendar](/examples/procore-daily-log-calendar.md): a heatmap of manpower, weather and delays; a day opens its full log.

## Autodesk Construction Cloud (ACC)

- [Issues triage board](/examples/acc-issues-triage.md): issues in columns by status, with type, location and assignee filters; read-only.
- [Model properties inspector](/examples/acc-model-properties.md): object tree and property search with counts per category, paged by subtree; no 3D viewer.

## Microsoft 365

- [Meeting slot finder](/examples/m365-meeting-slot-finder.md): a free/busy grid; Book is a write the host may hold for confirmation.
- [Planner board](/examples/m365-planner-board.md): a board by bucket, assignee and due date; each move is a held write carrying the task's ETag.

## CxAlloy

- [Commissioning readiness](/examples/cxalloy-commissioning-readiness.md): a view on a project-status tool, drilling down through the server's existing read tools. A good first app.
- [Functional test reviewer](/examples/cxalloy-functional-test-reviewer.md): a test's script with failed lines highlighted, attempts side by side, files opened through fresh signed links.
