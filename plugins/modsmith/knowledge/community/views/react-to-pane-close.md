---
type: Pattern
title: "Pattern: acting on a pane's close"
description: "A ui.close hook that lets the close go through, then cleans up or remembers the person's choice by origin, as lot-map, terminal-browser, compact-adviser, claude-carbon and remctl do."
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
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: community-remctl
    resource: https://github.com/viticci/remctl
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: acting on a pane's close

Every close of a pane raises `ui.close`. Its input carries the pane's `id` and an `origin` whose `kind` is `plugin`, `person` or `unload`. A hook that answers without calling `next` keeps the pane open, except on an unload.[^cc-2-1-337-types] Community mods use this event in three ways.

## 1. Clean up after the close

Call `next(e)` first, then stop what fed the pane.

- **terminal-browser** tells its browser process to close and forgets the frame and region.[^community-terminal-browser]
- **claude-carbon** stops its animation timer.[^community-claude-carbon]
- **remctl** clears the atom that hides its band while the pane is up.[^community-remctl]

## 2. Remember that the person closed it

**lot-map** has a `keepClosed` option. When the origin is `person`, it adds the session id to a short list in `$.store`, so the map stays shut in later windows and restarts of that session until the person runs `/lot-map` again. Closes from the mod itself, or from an unload, are ignored. The store write is not awaited, so the close never waits on it.[^community-lot-map]

## 3. Turn Escape into "back"

**compact-adviser** has a menu pane with sub-views. When the person presses Escape in a sub-view, its hook does not call `next`. It returns to the menu, redraws, and opens the pane again to win back the keyboard. Escape on the menu itself closes as usual.[^community-compact-adviser]

## Pitfalls

- Filter by `e.id` or by a matcher such as `{ id: "map" }`. Without a filter, the hook hears this plugin's other panes too.
- An unload close never reaches the opener's hooks. Do not rely on `ui.close` to save state at shutdown.
- Keeping a pane open against the person's close is rude unless, as in compact-adviser, Escape plainly means "go back".
- `ui.close` is typed in the 2.1.337 event maps but is not listed in this repository's API manifest.

## Builds on

- [Pane: a region beside the chat](/ui/pane.md)
- [Panes in the API](/api/ui-panes.md)
- [Store](/api/store.md)

[^community-lot-map]: lot-map at 55768fe6, `hooks/register.tsx` and `hooks/closed.ts`, read 2026-12-09.
[^community-terminal-browser]: terminal-browser at 866db6bf, `claude-code-plugin/hooks/register.tsx`, read 2026-12-09.
[^community-compact-adviser]: compact-adviser at 26bbe42e, `packages/claude-mod/hooks/register.ts`, read 2026-12-09.
[^community-claude-carbon]: claude-carbon at ffeb97f5, `hooks/mod/register.tsx`, read 2026-12-09.
[^community-remctl]: remctl at b183f017, `plugins/claude-code/hooks/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.close`, `PaneCloseInput`, `PaneCloseOrigin`.
