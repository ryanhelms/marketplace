---
type: Example
title: "Procore daily log calendar"
description: A worked MCP App view design over Procore's daily logs that shows a range of days as a heatmap of manpower, weather and delays, and opens one day's full log through an app-only tool, queued under the vendor's rate limit.
tags: [example, procore, daily-logs, calendar, heatmap, read-only]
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

# Procore daily log calendar

**A worked design, not a runnable project.** Check every Procore resource and field name against Procore's own API reference before you build it.

**The calendar shows a range of days as a heatmap of manpower, weather and delays, drawn from Procore's daily logs.** Clicking a day opens that day's full log through an app-only tool.

## The ask

> What did site activity look like on Demo Tower over the last four weeks? Any weather delays?

## Server and resource

- **Server:** a Procore MCP server that calls Procore as the signed-in person, as for the [RFI aging board](/examples/procore-rfi-aging.md).
- **Resource:** `ui://procore/daily-log-calendar/v1`.

## Tools

| Tool | Visibility | What it does |
|---|---|---|
| `daily_log_calendar` | `["model", "app"]` | reads the logs for a date range and totals them per day |
| `daily_log_day` | `["app"]` | for one day, reads each daily log type |

Procore keeps daily logs as several types, such as manpower, weather, delay, notes, deliveries and safety. The heatmap needs manpower, weather and delays for a range; the day panel needs every type for one date.

**Decide before you build:** whether one log type already carries manpower, weather and delays, or the heatmap reads three. Also the fields for worker count, hours, conditions and the delay flag.

## structuredContent

A sketch, not a contract:

```ts
type DailyLogCalendarData = {
  project: { id: number; name: string };
  range: { start: string; end: string };     // ISO dates
  asOf: string;
  days: Array<{
    date: string;
    manpower: { workers: number; hours: number } | null;
    weather: { conditions: string; delayed: boolean } | null;
    delays: number;                          // count of delay entries
    hasLog: boolean;
  }>;
  truncated: boolean;
};

type DailyLogDayDetail = {
  date: string;
  sections: Array<{
    type: string;                            // e.g. "manpower"
    title: string;                           // e.g. "Manpower"
    entries: Array<Record<string, string | number | null>>;
  }>;
};
```

## Text fallback

```text
Demo Tower daily logs, 30 Sep to 27 Oct (as of 28 Oct):
Logs on 19 of 20 working days. Average 42 workers a day; peak 61 on 15 Oct.
Weather delays on 3 days (2, 9 and 21 Oct); 7 delay entries in total.
No log on 12 Oct.
```

## View

- **Calendar grid:** one cell per day. A switch chooses the heatmap: manpower, weather or delays. Each cell also carries a text value, so colour is never the only signal.
- **Legend:** with the scale's values.
- **Day panel:** clicking a day opens a drawer with a section per log type that has entries.
- **Range:** the person can move the range by a week. Each move is one app-only call.
- **Ask about this:** on a day, a `ui/message` such as "What caused the delay on 9 Oct?"[^mcp-apps-spec-2026-01-26]

## Loading, empty and error states

- **Loading:** the grid renders from the tool result; day-panel sections load as they arrive, each with a skeleton ([loading states](/techniques/loading-states.md)).
- **Empty:** a day with no log shows "No log", not zero workers.
- **Truncated:** when `truncated` is true, the view says so and offers a shorter range.
- **Rate limited:** the wait shows in the section that is waiting; other sections keep their data.

## CSP

No `connectDomains` or `resourceDomains`; the host's default CSP then blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.**

## Constraints

| Constraint | Effect |
|---|---|
| Procore's rate limit | a day's full log is one read per log type; send them through a small queue under the limit, and cache each day ([vendor rate limits](/techniques/vendor-rate-limits.md)) |
| a small result for the model | the model gets totals and notable days, never the entries |
| range size | a long range may need several pages per type |

## Tests

1. A four-week range renders inline, and the model's result stays short.
2. Clicking a day shows its full log within the rate limit.
3. Clicking the same day again makes no new calls.
4. Each heat cell has a readable text value with enough contrast.
5. A rate-limit answer shows the wait in the day panel, and the other sections keep their data.

## Related

- [Vendor rate limits](/techniques/vendor-rate-limits.md)
- [Streaming input](/techniques/streaming-input.md)
- [Record viewer pattern](/patterns/record-viewer.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `ui/message` and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
