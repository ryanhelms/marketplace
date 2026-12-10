---
type: Pattern
title: "Pattern: a live view of long work (claude-security)"
description: "How Anthropic's claude-security plugin draws a live map of a running scan: a Raster repainted with $.ui.blit on the terminal, an Svg elsewhere, a band when the pane is closed, and a glance as a widget."
tags: [mods, ui, pane, Raster, blit, live-view, pattern, t3]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T3
stability: undocumented
verified_on: "2.1.337"
sources:
  - id: official-claude-security-0-13-1
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-security
---

# Pattern: a live view of long work (claude-security)

Anthropic's claude-security plugin shows a live map of a security scan while it runs. Its view is a good model for any mod that watches long background work: a build, a test run, a crawl. This concept covers the live view only. The plugin's command hooks that check its own agents' shell commands are out of scope here.[^official-claude-security-0-13-1]

## One view, three seats

The same view-building function feeds three places:

- **Pane**: the full view, when the person wants it. Opened with `closeOnEscape`, a wanted size and `backgroundColor: 'transparent'`.
- **Widget**: when the desktop minimizes the pane, the hook draws the band's compact layout with no buttons, since clicks may not reach a widget.
- **Band**: when the pane is closed, an `AbovePrompt` row keeps a smaller map and two buttons, one to grow it back into a pane and one to hide it.

A `ui.close` hook on the pane's id moves the view to the band. See [Pane](/ui/pane.md) and [AbovePrompt](/ui/above-prompt.md).

## Terminal cells, Svg elsewhere

On the terminal the map is a `Raster`. A clock repaints it with `$.ui.blit` between render passes, sending cells only when they changed, and it stops blitting if a blit is denied. On other surfaces the map is an `Svg` chart rebuilt per surface. Motion is turned down on mobile. See [Media elements](/ui/media-elements.md).

## Pace and redraws

A clock ticks fast on a terminal that can show motion and slow elsewhere. Text redraws with `$.ui.invalidate('ui.render')` only every few seconds, while the map blits at the faster pace. After the scan ends, an afterglow runs and then the clock stops.

## Buttons that name engine actions

On the terminal its buttons are plain and dim, labeled with the chord (`ctrl+x x Close`), and carry an `action` such as `pane:close` or `pane:grow`. The person's own chord presses them. Other surfaces get the plain label. See [Buttons and links](/ui/buttons-and-links.md).

## Respect the person and the build

- It checks `$.session.surfaces()` and only offers the pane where a terminal is attached; in VS Code it logs a line naming the command instead.
- It reads the build's version and turns the live view off on a build older than it supports.
- It yields the band to surveys, and hides itself once a finished scan's band would sit under new work.
- `session.attach` and `session.detach` hooks re-check the surfaces.

## Pitfalls

- Key the `Raster` (`key: 'map'`) and remember which `requestId` it was mounted under; `$.ui.blit` needs both.
- A view that redraws its text at frame rate costs every surface. Split the fast part (blit) from the slow part (invalidate).

[^official-claude-security-0-13-1]: claude-security 0.13.1, `hooks/live/register.js` and `hooks/hooks.json`, read 2026-12-08.
