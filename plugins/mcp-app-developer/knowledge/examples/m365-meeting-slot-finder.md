---
type: Example
title: "Microsoft 365 meeting slot finder"
description: A worked MCP App view design over Microsoft Graph calendars that draws a free/busy grid per attendee, lets the person pick a slot and press Book, and handles the booking as a write the host may hold for the person's confirmation, showing waiting, booked and cancelled states.
tags: [example, m365, microsoft-graph, calendar, writes-from-apps, held-write]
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

# Microsoft 365 meeting slot finder

**A worked design, not a runnable project.** Check every Graph endpoint, permission and field against Microsoft's Graph reference before you build it.

**The app draws a free/busy grid per attendee.** The person picks a slot and presses Book. The booking is a write: the view calls the booking tool, the host may hold that call until the person confirms, and the view then shows the event booked or nothing booked. It works on the person's own calendar only.

## The ask

> Find an hour next week for me, the site lead and the MEP coordinator to review the level 3 ductwork.

## Server and resource

- **Server:** a Microsoft 365 MCP server that calls Microsoft Graph on behalf of the signed-in person.
- **Resource:** `ui://m365/meeting-slot-finder/v1`.

## Tools

| Tool | Graph call | Visibility | Kind |
|---|---|---|---|
| `meeting_slot_finder` | `findMeetingTimes` and `getSchedule` | `["model", "app"]`, with `_meta.ui.resourceUri` | the UI tool; read |
| `find_meeting_times` | `POST /me/findMeetingTimes` | omitted | read |
| `get_schedule` | `POST /me/calendar/getSchedule` | omitted | read |
| `create_calendar_event` | `POST /me/events` | must include `"app"` | write |

- Both reads are POST requests. Mark them `readOnlyHint: true` so a host does not treat them as writes. Mark the booking tool `readOnlyHint: false`.
- The view may call a tool whose visibility is omitted, because the default is `["model", "app"]`; a host must reject a view's call to a tool whose visibility lacks `"app"`.[^mcp-apps-spec-2026-01-26] So do not mark the booking tool `["model"]`. A host may still apply a stricter rule of its own to writes from a view; check the host's documentation. See [tool visibility](/spec/visibility.md).

## structuredContent

A sketch, not a contract:

```ts
type SlotFinderData = {
  organizer: { name: string; email: string };
  attendees: Array<{ name: string; email: string; external: boolean }>;
  window: { start: string; end: string; timeZone: string };   // the person's time zone
  durationMinutes: number;
  schedules: Array<{
    email: string;
    slots: Array<{ start: string; end: string; status: "free" | "tentative" | "busy" | "oof" | "unknown" }>;
  }>;
  suggestions: Array<{
    start: string;
    end: string;
    confidence: number;               // from findMeetingTimes
    attendeeAvailability: Array<{ email: string; availability: string }>;
  }>;
  booked?: { eventId: string; webLink: string; start: string; end: string };
};
```

## Text fallback

```text
3 slots next week suit all three attendees (times in America/Toronto):
Tue 3 Nov 10:00-11:00 · Wed 4 Nov 14:00-15:00 · Thu 5 Nov 09:00-10:00.
The MEP coordinator is tentative on Wednesday afternoon.
Nothing has been booked.
```

The last line matters: the model must never read the suggestions as a booking.

## View

- **Grid:** one row per attendee, one column per half hour, over the window. Status is shown in text and pattern, not colour alone.
- **Suggestions:** a short list above the grid, best first.
- **Pick and Book:** choosing a suggestion or a free cell enables **Book**.
- **After Book:** the view shows "Waiting for your confirmation". Its `tools/call` stays open.
- **Booked:** when the call returns a result, the view shows the event with a link to Outlook, opened through `ui/open-link`.
- **Not booked:** when the call returns an error (cancelled, expired or failed), the view says nothing was booked.

## The write

The specification lets a host "decide to block some messages or subject them to further user approval".[^mcp-apps-spec-2026-01-26] So a careful host holds a write from a view until the person confirms it in the host's own UI, not in the view. To the view this is a slow `tools/call`. See the [held-write confirmation pattern](/patterns/held-write-confirmation.md).

What the view does:

1. Sends `tools/call` for `create_calendar_event` with the chosen slot, subject and attendees.
2. Shows the waiting state, and does not draw a confirm button of its own.
3. Sets a request timeout long enough for a person to decide. If it runs out, says the booking may still be waiting for confirmation in the chat, rather than "failed".
4. On a result, shows the booked event. On an error, shows that nothing was booked.

Keep the booking tool on the person's own calendar (`/me/events`). A tool that books on another user's calendar is a different, riskier tool.

## Loading, empty and error states

- **Loading:** a grid skeleton until the tool result arrives.
- **Empty:** "No slot suits everyone in this window", with a control to widen it.
- **Unknown availability:** an attendee whose schedule Graph does not return (for example, outside the organisation) shows "unknown", not "free".
- **Write states:** waiting, booked and not booked, as above.

## CSP

No `connectDomains` or `resourceDomains`; the host's default CSP then blocks external connections.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Constraints

| Constraint | Effect |
|---|---|
| confirmation is the host's | nothing is booked before the person confirms, where the host asks |
| own calendar only | `/me/events` |
| Graph often sends no rate-limit headers | treat absent as unknown, not as zero ([vendor rate limits](/techniques/vendor-rate-limits.md)) |
| time zones | show times in the host context's `timeZone`; send ISO times with the zone to Graph ([host context](/spec/host-context-and-theming.md)) |

## Tests

1. Pick a slot and press Book. Nothing is booked until the person confirms in the host.
2. Confirm it. The event exists in Outlook exactly once, and the view shows it booked.
3. Cancel a second one. The view shows nothing was booked, and Outlook has no event.
4. A held call that outlives the view's timeout shows "may still be waiting", not "failed".
5. An attendee with unknown availability is never shown as free.
6. In a host that does not render apps, the text says nothing has been booked.

## Related

- [Held-write confirmation pattern](/patterns/held-write-confirmation.md)
- [Tool visibility](/spec/visibility.md)
- [Microsoft 365 Planner board](/examples/m365-planner-board.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `_meta.ui.visibility` and its default, the host's right to block or ask approval for a view's messages, and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
