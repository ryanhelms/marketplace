---
type: Pattern
title: "Pattern: a band while the pane is parked"
description: "When a pane waits undrawn on a narrow terminal, draw its numbers as one band line and ask for the pane again at the person's next prompt, as storybloq does; remctl shows its band only while its pane is closed."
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
  - id: community-storybloq
    resource: https://github.com/Storybloq/storybloq
  - id: community-remctl
    resource: https://github.com/viticci/remctl
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a band while the pane is parked

A pane a plugin opens on its own waits undrawn below 144 terminal columns (110 once the person has asked for it). An open that answers the person's own input is placed at any width.[^cc-2-1-337-types] storybloq turns that rule into a fallback: while the pane is parked, the band carries its numbers; at the person's next prompt, it asks for the pane again.[^community-storybloq]

## How it works

1. At `session.start`, open the pane and keep two flags: *open* (asked for and not closed) and *drawn* (the `Pane` hook ran).
2. In the `Pane` render hook, set *drawn*.
3. In the `AbovePrompt` hook, if the pane is open but not drawn, draw one short line with the key numbers. Otherwise pass.
4. In a `prompt.submit` hook, if the pane is open but not drawn, call `$.ui.open` again without awaiting it, then return `next(e)` unchanged. This open answers the person's prompt, so the engine places it.
5. In a `ui.close` hook, clear both flags, so a pane the person closed stays closed.

storybloq also re-asks once when the terminal grows past its docking width, and checks the flags again on a microtask so a close that lands in between wins.[^community-storybloq]

## A simpler cousin

remctl draws its band only while its pane is not open, using a `$.state` atom it sets from the `$.ui.open` result and clears in `ui.close`. The band and the pane never show the same list twice.[^community-remctl]

## Pitfalls

- Never await the open in `prompt.submit`. A slow or refused open must not delay the turn.
- Read the pane's id from `e.id` in `ui.close`.[^cc-2-1-337-types] storybloq's close hook compares `e.requestId`, a field the 2.1.337 types do not give `ui.close`, so its check may never match; remctl reads `e.id`.
- `$.ui.panes()` reports `isPlaced` too, and it survives a module reload. Prefer it over module flags when you can.

## Builds on

- [Pane: a region beside the chat](/ui/pane.md)
- [Pattern: a pane, a band fallback and a sign-off dialog](/ui/pattern-multi-view-pane.md)
- [AbovePrompt](/ui/above-prompt.md)

[^community-storybloq]: storybloq at e735cfe3, `plugins/storybloq/hooks/sidebar.ts`, read 2026-12-09.
[^community-remctl]: remctl at b183f017, `plugins/claude-code/hooks/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.open` (`PaneOpenArgs`, `UiOpenResult`), `PaneCloseInput`, `UiPane`.
