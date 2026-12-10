---
type: Pattern
title: "Pattern: a dashboard refreshed on a timer"
description: "A view that reads its data on a $.clock.every timer and calls $.ui.invalidate only when the data changed, as agent-standup-band, ribbon and storybloq do."
tags: [mods, community, views, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-agent-standup-band
    resource: https://github.com/Atoll92/agent-standup
  - id: community-ribbon
    resource: https://github.com/robonuggets/ribbon
  - id: community-storybloq
    resource: https://github.com/Storybloq/storybloq
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a dashboard refreshed on a timer

A render hook only draws. Something else must tell the engine to draw again. Many community dashboards start one `$.clock.every` timer at `session.start`, read their data on each tick, and call `$.ui.invalidate("ui.render")` when the picture should change.[^cc-2-1-337-types]

## How it works

1. At `session.start`, start one timer. `$.clock.every(ms, fn)` returns a function that stops it.
2. On each tick, read the data into module variables or a `$.state` atom.
3. Compare the new data with the old. Call `$.ui.invalidate("ui.render")` only when it differs.
4. The render hook reads the stored data and draws. It never fetches.

The engine folds redraws: at most ten a second, or thirty for a shown terminal pane.[^cc-2-1-337-types]

## How the mods differ

- **agent-standup-band** looks every 4 seconds at the status files other sessions write, then compares a JSON copy of the list before it invalidates. Each look gets a sequence number, so a slow look that ends after a newer one is dropped and the band never goes back in time.[^community-agent-standup-band]
- **ribbon** keeps its figures in atoms that events fill. Its 30-second timer only invalidates, because the render works out countdowns from `$.clock.now()` at draw time.[^community-ribbon]
- **storybloq** runs one fast timer for the module's whole life. Each tick drains a chunk of a long scan, plays a short intro animation, and every few ticks checks four file times for outside changes. It explains why: a second timer would cost a dispatch on every tick.[^community-storybloq]

## Limits

- A timer runs until you stop it. Two code paths that each start one leave two timers running, so start it once and guard with a flag, as storybloq does.
- Do not invalidate on every tick. An unchanged dashboard should cost nothing.
- agent-standup-band reads Claude Code's private session files. That data source can change in any release; the timer pattern does not depend on it.

## Builds on

- [The ui.render hook](/ui/render-hook.md)
- [Pattern: a live view of long work](/ui/pattern-live-view.md)
- [Clock](/api/clock.md)

[^community-agent-standup-band]: agent-standup at 42f4b555, `plugin-band/hooks/register.tsx`, read 2026-12-09.
[^community-ribbon]: ribbon at eecb8f9e, `hooks/register.tsx`, read 2026-12-09.
[^community-storybloq]: storybloq at e735cfe3, `plugins/storybloq/hooks/sidebar.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `clock.every`, `ui.invalidate`.
