---
type: Pattern
title: "Pattern: layout that follows width and placement"
description: "Choosing a wide, stacked or tight layout from bodyColumns, and a sidebar or strip layout from the Pane's placement, as ribbon, storybloq and lot-map do."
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
  - id: community-ribbon
    resource: https://github.com/robonuggets/ribbon
  - id: community-storybloq
    resource: https://github.com/Storybloq/storybloq
  - id: community-lot-map
    resource: https://github.com/alexeyw/lot-map
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: layout that follows width and placement

A mod does not choose where its pane sits or how wide the band is. The surface does. Good community views read the room they were given on every render and pick a layout to fit.

## Read the room

- `e.props.bodyColumns` on `AbovePrompt` and `Pane`: the cells the tree is laid out in. Size to this, not to `e.viewport.columns`.[^cc-2-1-337-types]
- `e.props.scroll.bodyRows` on a pane: the rows visible.
- `e.props.placement` on `Pane`: where the surface seated it, such as `dock`, `inline` or `widget`.[^cc-2-1-337-types]

## How the mods differ

- **ribbon** sorts the band width into three kinds. Wide puts each usage window on one row. Stacked turns each window into a three-line block. Tight also uses fewer dots per bar.[^community-ribbon]
- **storybloq** lays out by placement. A docked pane is a tall sidebar no wider than about 90 columns, so its three columns always stack. An inline pane is a strip above the prompt, with the columns side by side once wide enough. Text colour follows too: a docked pane gets a colour for the theme, an inline one keeps the terminal's default.[^community-storybloq]
- **lot-map** treats a desktop pane as docked unless its placement says `inline` or `widget`, and keeps its oldest rows at the bottom so the surface cuts those first.[^community-lot-map]

## Limits

- A surface that reports no placement should get the width rule alone, as storybloq does.
- A placed pane keeps its seat when the window shrinks. Re-read the sizes each render; do not cache them.

## Builds on

- [Pane layout and scrolling](/ui/pane-layout.md)
- [Box and Text](/ui/box-and-text.md)
- [AbovePrompt](/ui/above-prompt.md)

[^community-ribbon]: ribbon at eecb8f9e, `hooks/register.tsx`, read 2026-12-09.
[^community-storybloq]: storybloq at e735cfe3, `plugins/storybloq/hooks/sidebar.ts`, read 2026-12-09.
[^community-lot-map]: lot-map at 55768fe6, `hooks/pane.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `AbovePrompt` and `Pane` props `bodyColumns`, `scroll`, `placement`.
