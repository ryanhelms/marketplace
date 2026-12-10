---
type: Pattern
title: "Pattern: a small dialog pane"
description: "A pane opened with focus, closeOnEscape, holdToasts and a fixed size for settings or a welcome screen, with a Close button, as compact-adviser, show-your-work and claude-carbon do."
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
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: community-show-your-work
    resource: https://github.com/iamumeransari/claude-show-your-work
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a small dialog pane

For a settings screen, a welcome card or an update note, community mods open a pane that behaves like a dialog: it takes the keyboard, closes on Escape and has a fixed size.

## The open

`$.ui.open` takes the dialog manners directly:[^cc-2-1-337-types]

- `focus: true` asks for the keyboard. It is a request: text in the prompt or another dialog refuses it.
- `closeOnEscape: true` makes Escape close the pane as the person's own close does.
- `holdToasts: true` keeps toasts waiting until the pane closes.
- `rows` and `columns` ask for a size.

## How the mods differ

- **show-your-work** opens its Settings and Updates screens with all four manners, about 70 columns by 9 or 10 rows. Each has a Close button and, on the welcome screen, a "Take a tour" button that closes this pane and then opens the tour.[^community-show-your-work]
- **compact-adviser** opens a 12-row settings pane with `focus` and `closeOnEscape`. Every row is a plain Button, so the arrow keys move through them. After a redraw it calls `$.ui.focus` to put the ring back on the row it was on.[^community-compact-adviser]
- **claude-carbon** opens its detail pane with `closeOnEscape` only. It is a panel to look at, not a form.[^community-claude-carbon]

## Limits

- On surfaces other than the terminal, compact-adviser draws one line of usage text instead of the menu.[^community-compact-adviser] Check `e.surface` if your dialog depends on keys.
- A `$.ui.ask` inside a dialog can hand the keys back to the prompt. compact-adviser opens its pane again afterwards to win them back.
- Keep dialogs small and rare. A pane that grabs focus on its own interrupts typing.

## Builds on

- [Pane: a region beside the chat](/ui/pane.md)
- [Pane layout and scrolling](/ui/pane-layout.md)
- [Input events](/ui/input-events.md)

[^community-compact-adviser]: compact-adviser at 26bbe42e, `packages/claude-mod/hooks/register.ts`, read 2026-12-09.
[^community-show-your-work]: claude-show-your-work at a4e2f55c, `hooks/onboarding.tsx` and `hooks/register.tsx`, read 2026-12-09.
[^community-claude-carbon]: claude-carbon at ffeb97f5, `hooks/mod/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `PaneOpenArgs` (`focus`, `closeOnEscape`, `holdToasts`, `rows`, `columns`), `ui.focus`.
