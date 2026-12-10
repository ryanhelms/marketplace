---
type: Pattern
title: "Pattern: one command that opens or closes a pane"
description: "A slash command that asks $.ui.panes() whether its pane is up, then closes or opens it and reports isPlaced, as lot-map, claude-kit, claude-carbon and claude-council do."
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
  - id: community-lot-map
    resource: https://github.com/alexeyw/lot-map
  - id: community-claude-kit
    resource: https://github.com/JohnnyVizz/claude-kit
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: community-claude-council
    resource: https://github.com/hex/claude-council
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: one command that opens or closes a pane

Several mods give their pane one command that works as a switch. The command asks the engine, not the module, whether the pane is up.

## How it works

1. In the `command.run` hook, call `$.ui.panes()`. It lists this plugin's open panes with `isShown`, `isFocused` and `isPlaced`, and it survives a module reload.[^cc-2-1-337-types]
2. If the pane is in the list, call `$.ui.close({ id })` and say so.
3. Otherwise call `$.ui.open(...)`. Read `isPlaced` from the result and tell the person if it is waiting, with the `reason`.

A small example built from the types:

```ts
const up = (await $.ui.panes()).some(p => p.id === "map" && p.isShown)
if (up) { await $.ui.close({ id: "map" }); return { text: "Map closed" } }
const r = await $.ui.open({ id: "map", title: "Map" })
return { text: r.isPlaced ? "Map open" : `Map waits: ${r.reason}` }
```

## How the mods differ

- **lot-map** counts the pane as up only when it is shown, not just open behind another tab. It also takes `on` and `off` words.[^community-lot-map]
- **claude-kit** treats any open pane as up and closes it.[^community-claude-kit]
- **claude-carbon** stops its animation before closing and shows a toast when the open is not placed.[^community-claude-carbon]
- **claude-council** checks `isPlaced` and `isShown` together before it tells a background run that the person can see the answers.[^community-claude-council]

## Limits

- A command the person types counts as their input, so its open is placed at any width. The same open from a timer is not.[^cc-2-1-337-types]
- `$.ui.panes()` lists only this plugin's panes. Another plugin's pane with the same id is refused at open.

## Builds on

- [Pane: a region beside the chat](/ui/pane.md)
- [Panes in the API](/api/ui-panes.md)
- [Command](/api/command.md)

[^community-lot-map]: lot-map at 55768fe6, `hooks/register.tsx`, read 2026-12-09.
[^community-claude-kit]: claude-kit at c871c153, `plugins/savvy-progress/hooks/register.tsx`, read 2026-12-09.
[^community-claude-carbon]: claude-carbon at ffeb97f5, `hooks/mod/register.tsx`, read 2026-12-09.
[^community-claude-council]: claude-council at b074a914, `mods/council-pane/hooks/pane.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.panes`, `UiPane`, `ui.open`, `ui.close`.
