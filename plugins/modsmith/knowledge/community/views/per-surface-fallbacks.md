---
type: Pattern
title: "Pattern: a different drawing for each surface"
description: "Branching on e.surface and $.session.surfaces() so the terminal gets text or Raster and the apps get Svg, and waiting for session.attach when no surface is there yet, as ribbon, terminal-browser, lot-map, compact-adviser and claude-carbon do."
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
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-lot-map
    resource: https://github.com/alexeyw/lot-map
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a different drawing for each surface

One session can draw on the terminal, the desktop app, VS Code and mobile at once. Each render hook call names its surface in `e.surface`, and `$.ui.resolve(e)` gives that surface's elements.[^cc-2-1-337-types] Community mods use three levels of fallback.

## 1. Per drawing: read e.surface

- **ribbon** draws its cache card as `Svg` on every surface except the terminal, which gets a coloured text chip. It checks `e.surface`, not the element table, because the terminal's table still lists `Svg`.[^community-ribbon]
- **compact-adviser** draws a full keyboard menu on the terminal and one line of usage text elsewhere.[^community-compact-adviser]
- **claude-carbon** draws its band only on the terminal and uses a side pane on the desktop app.[^community-claude-carbon]
- **lot-map** shapes its pane per surface: a docked desktop pane, a terminal pane with a meter and a map, a smaller view when VS Code minimises it.[^community-lot-map]

## 2. Per feature: read $.session.surfaces()

**terminal-browser** needs `$.ui.blit`, which is terminal only. At `session.start` it asks `$.session.surfaces()` and registers its command and tools only if the list includes `terminal`. Its pane hook returns an empty Box on any other surface.[^community-terminal-browser]

## 3. Per moment: wait for a surface

The desktop app can start a session before any surface attaches. An open then has nowhere to go. **lot-map** opens its pane at `session.start` only when `$.session.surfaces()` is not empty, and opens it again from a `session.attach` hook when a surface joins.[^community-lot-map]

## Limits

- `e.surface` is null in a `-p` run or the SDK, where nothing draws. Return `next(e)` there.
- Test each surface you claim to support. A tree a surface refuses draws nothing.

## Builds on

- [Elements by surface](/ui/elements-by-surface.md)
- [Image, Raster, Svg and friends](/ui/media-elements.md)
- [Session](/api/session.md)

[^community-ribbon]: ribbon at eecb8f9e, `hooks/register.tsx`, read 2026-12-09.
[^community-terminal-browser]: terminal-browser at 866db6bf, `claude-code-plugin/hooks/register.tsx`, read 2026-12-09.
[^community-lot-map]: lot-map at 55768fe6, `hooks/register.tsx` and `hooks/pane.tsx`, read 2026-12-09.
[^community-compact-adviser]: compact-adviser at 26bbe42e, `packages/claude-mod/hooks/register.ts`, read 2026-12-09.
[^community-claude-carbon]: claude-carbon at ffeb97f5, `hooks/mod/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.resolve`, `session.surfaces`, `session.attach`, `ui.blit`.
