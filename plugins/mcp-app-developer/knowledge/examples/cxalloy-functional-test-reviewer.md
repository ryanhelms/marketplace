---
type: Example
title: "CxAlloy functional test reviewer"
description: A worked, read-only MCP App view design over CxAlloy data that shows one functional test as a step-by-step script with failed lines highlighted, compares attempts side by side, and opens linked files through freshly fetched signed URLs with ui/open-link, never embedding or keeping them.
tags: [example, cxalloy, functional-tests, record-viewer, signed-urls, read-only]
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

# CxAlloy functional test reviewer

**A worked design, not a runnable project.** Check every CxAlloy resource and field name against CxAlloy's own API reference before you build it.

**The reviewer shows one functional test as a step-by-step script, with failed lines highlighted.** It shows attempts side by side and opens linked issues and files. **File links are signed and expire, so the view fetches a fresh one on each click, opens it through `ui/open-link`, and never embeds it.**

## The ask

> Show me functional test FT-AHU-03 on Demo Tower. What failed on the last attempt, and what changed since the first?

## Server and resource

- **Server:** a CxAlloy MCP server that reads CxAlloy for the signed-in person, as for [commissioning readiness](/examples/cxalloy-commissioning-readiness.md).
- **Resource:** `ui://cxalloy/functional-test-reviewer/v1`.

## Tools

| Tool | Visibility | What it does |
|---|---|---|
| `get_test` | gains `_meta.ui.resourceUri`; model and app | one test by id, with its attempts and their lines |
| `list_tests` | omitted | finds a test by status, discipline or asset; each row has the test's id and number |
| `get_issue` | omitted | one issue by id, with its comments |
| `list_files` | omitted | the project's files, with an optional name filter; each URL is pre-signed and expires |

An omitted visibility means `["model", "app"]`, so the view may call the three helpers as they are.[^mcp-apps-spec-2026-01-26] See [tool visibility](/spec/visibility.md).

If the vendor has no lookup by test number, a question by number ("FT-AHU-03") needs `list_tests` first, then `get_test` by id.

**Decide before you build:** the shape of an attempt and its lines, which line field marks a failure, and how a test links to its issues and files. If there is no explicit link, matching may have to go by asset name.

## structuredContent

A sketch, not a contract:

```ts
type TestReviewData = {
  project: { id: string; name: string };
  test: {
    id: string;
    number: string;
    name: string;
    status: string;
    asset: string;
    discipline: string;
    assigned: string;
  };
  attempts: Array<{
    index: number;                 // 1 = first attempt
    date: string | null;
    result: string;                // CxAlloy's own status name
    lines: Array<{
      step: string;                // e.g. "4.2"
      text: string;
      expected: string | null;
      actual: string | null;
      outcome: "pass" | "fail" | "n/a" | "blank";
    }>;
  }>;
  linkedIssues: Array<{ id: string; name: string; status: string }>;
  linkedFiles: Array<{ id: string; name: string; isImage: boolean }>;  // no URLs held
};
```

`linkedFiles` holds **no URLs**. When the person clicks a file, the view asks `list_files` for a fresh signed URL and opens it at once.

## Text fallback

```text
FT-AHU-03 "AHU-3 supply fan sequence" (Demo Tower), 3 attempts:
Attempt 3 on 23 Oct: failed 2 of 38 lines (step 4.2 low-limit trip, step 6.1 economiser).
Attempt 1 failed 9 lines; 7 of those now pass.
Open linked issues: 2. Linked files: 3 (open them from the app; links expire).
```

## View

- **Script:** each attempt's lines as a numbered list. Failed lines are marked in text as well as colour.
- **Compare:** two attempts side by side, with the lines that changed outcome highlighted.
- **Linked issues:** open in a drawer through `get_issue`.
- **Linked files:** a list of names. Clicking one fetches a fresh signed URL and opens it with `ui/open-link`.[^mcp-apps-spec-2026-01-26] Images are never embedded.
- **Ask about this:** on a failed line, a `ui/message` such as "What usually causes a low-limit trip at step 4.2?"

## Loading, empty and error states

- **Loading:** a script skeleton until the tool result arrives; the issue drawer has its own.
- **One attempt:** the compare control is hidden.
- **Not found:** if the test cannot be found, show the tool's error, including whether the search was cut short.
- **Link failed:** if a fresh URL cannot be fetched, say so beside the file; never fall back to an old URL.

## CSP

No `connectDomains` or `resourceDomains`. An `<img>` or `<iframe>` pointing at a signed URL would be blocked by the host's default CSP anyway.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.**

## Constraints

| Constraint | Effect |
|---|---|
| signed URLs expire | fetch on click, open at once, never embed and never keep; a live link works as a capability while it lasts |
| the host may refuse to open some links | `ui/open-link` returns an error if denied; show it ([opening a link fails](/playbooks/open-link-fails.md)) |
| a test lookup may scan many pages | fetch each test once per view; do not re-scan on remount ([no re-fetch on remount](/techniques/no-refetch-on-remount.md)) |
| CxAlloy's rate limits are not documented | one call at a time; retry a 429 once |

## Tests

1. Asking for a test by number renders the script with failed lines marked.
2. Comparing attempts 1 and 3 highlights the lines that changed.
3. Clicking a file opens it in a new tab through a freshly fetched URL. The frame contains no `<img>` or `<iframe>` pointing at a signed URL.
4. Clicking a file a day later still works, because each click fetches a new URL.
5. Nothing the view stores or sends as model context holds a signed URL.
6. A test that cannot be found shows the tool's error.

## Related

- [Record viewer pattern](/patterns/record-viewer.md)
- [CxAlloy commissioning readiness](/examples/cxalloy-commissioning-readiness.md)
- [View-to-host requests](/spec/view-to-host-requests.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `_meta.ui.visibility` and its default, `ui/open-link`, and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
