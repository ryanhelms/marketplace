---
type: Pattern
title: "Pattern: usage figures pushed by session.measure"
description: "Seeds context, cost and rate-limit figures with $.session.usage at session.start, then updates them only from session.measure filtered on e.changed; used by Ribbon, Shunt, Habblaud and Claude Flightdeck."
tags: [mods, community, sessions, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-ribbon
    resource: https://github.com/robonuggets/ribbon
  - id: community-shunt
    resource: https://github.com/pleaseai/shunt
  - id: community-habblaud
    resource: https://github.com/marmottajr/habblaud
  - id: community-flightdeck
    resource: https://github.com/scasella/claude-flightdeck
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: usage figures pushed by session.measure

To show context fill, cost or plan limits, do not poll. Read the figures once at the start, then let `session.measure` push changes. This is the most common way community mods track usage. Ribbon[^community-ribbon], Shunt[^community-shunt], Habblaud[^community-habblaud] and Claude Flightdeck[^community-flightdeck] all do it.

## How it works

1. At `session.start`, call `$.session.usage()` once and store what you need (in `$.state` if a view draws it).[^cc-2-1-337-types]
2. Hook `session.measure`. It fires after each main-thread turn and when a rate-limit window moves a whole point.[^cc-2-1-337-types]
3. Look at `e.changed`. Update only the units it names: `context`, `rateLimits`, `cost` or `promptCache`.
4. Return `next(e)`. The hook only observes; a different return changes nothing.

```ts
on("session.measure", async ($, e, next) => {
  if (e.changed.includes("rateLimits")) await $.state.set(LIMITS, e.rateLimits)
  if (e.changed.includes("context")) await $.state.set(FILL, e.context.percent ?? null)
  return next(e)
})
```

## How the mods differ

- **Ribbon** and **Shunt** keep the rate-limit windows for a band above the prompt. Ribbon also keeps the context token count for its prompt-cache display.[^community-ribbon][^community-shunt]
- **Habblaud** writes the five-hour and seven-day windows to a file per account, so a local dashboard sees every session. It skips a write when nothing changed in the last ten seconds.[^community-habblaud]
- **Claude Flightdeck** stores fill, window, cost and limits together. It asks for the costly context breakdown only once per model window, not on every measurement.[^community-flightdeck]

## Limits

- `rateLimits` is empty off a subscription and before the first response. `cost` is an estimate, not the bill, and may be absent where the host keeps no ledger.[^cc-2-1-337-types]
- Measurements fold: a burst of changes can arrive as one event.
- The event never carries `breakdown`. Call `$.session.usage({ breakdown })` for it, and remember `"full"` sends token-count requests.

## Builds on

- [$.session](/api/session.md): `usage()`.
- [Session state](/state/session-state.md) for keeping the figures a view draws.

[^community-ribbon]: Ribbon, commit eecb8f9e384e, `hooks/register.tsx`.
[^community-shunt]: Shunt, commit 3b2badce8521, `plugins/shunt/hooks/register.tsx`.
[^community-habblaud]: Habblaud, commit 17d4cf151140, `mod/habblaud/hooks/register.ts`.
[^community-flightdeck]: Claude Flightdeck, commit 626cc0b46d41, `hooks/register.tsx`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `session.measure`, `SessionMeasureInput`, `SessionUsage`.
