---
type: Pattern
title: "Pattern: a pane, a band fallback and a sign-off dialog (code-modernization)"
description: "How Anthropic's code-modernization plugin opens its pane only where it would be a sidebar, keeps a one-row band to bring it back, plans its rows to the body, and opens a focused dialog pane."
tags: [mods, ui, pane, band, dialog, pattern, t3]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T3
stability: undocumented
verified_on: "2.1.337"
sources:
  - id: official-code-modernization-1-2-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-modernization
---

# Pattern: a pane, a band fallback and a sign-off dialog (code-modernization)

Anthropic's code-modernization plugin draws a large pane: a header, next steps, an estate map and a legend. It also uses the band and a dialog pane. Its choices make a good template for any mod whose main view is a pane. This concept describes them in prose; the plugin's code is not reproduced here.[^official-code-modernization-1-2-0]

## 1. Open unasked only where a pane is a sidebar

The plugin opens its pane by itself only when all of these hold: the person's setting allows it, there is something to show, the pane is not already open or waiting, the person has not closed it, and the layout is fullscreen. It opens from a short timer, never from inside a render hook, since a render hook only draws. A slash command opens it on request at any width. See [Pane](/ui/pane.md) for the width rules.

It records a close by the person (`ui.close` with origin `person`) and stops opening the pane unasked after that.

## 2. A one-row band brings the pane back

When the pane is hidden, the `AbovePrompt` hook draws one row: a summary line and a "show pane" Button with a hotkey. Pressing it is the person asking, so the pane is placed at any width. If the open still fails, a toast gives the `reason`. The band yields to surveys and draws only on the terminal. See [AbovePrompt](/ui/above-prompt.md).

## 3. Plan rows to the body

The pane hook reads `bodyColumns` and `scroll.bodyRows`, then plans how many rows each section gets. When the body is short, the map is shed first. A squeezed pane can report zero rows, so the plan copes with that. The hook also stores the placement, since it draws `dock` and `inline` differently. See [Pane layout and scrolling](/ui/pane-layout.md).

## 4. Build a kit from the surface's table

Instead of assuming elements, the hook takes `Box`, `Text` and `Button`, then adds `Raster`, `Code`, `Input` and `Select` only if the resolved table has them. Views then draw a map only where a `Raster` exists. See [Elements by surface](/ui/elements-by-surface.md).

## 5. A dialog pane for sign-off

Signing the brief opens a second pane with `focus`, `closeOnEscape`, `holdToasts` and a fixed `rows` height. Before opening it, the plugin refuses with a plain sentence if the brief is already signed or a turn is still running. The same `Pane` hook draws both panes, switching on `e.requestId`.

## 6. A review deck in the band

A card-by-card review runs in the band, with plain Buttons on number hotkeys (confirm, wrong, discuss, back, skip, source, close). Keyboard-first review needs no pane at all.

## Pitfalls

- The plugin infers fullscreen when `e.viewport.isFullscreen` is missing: it treats a band `maxRows` smaller than the viewport's rows as fullscreen. That is an observed workaround for builds that do not report the flag, not a typed guarantee.[^official-code-modernization-1-2-0]
- Its pane state lives in module variables plus a snapshot it rebuilds. A smaller mod should prefer `$.state`, which survives a hot reload.

[^official-code-modernization-1-2-0]: code-modernization 1.2.0, `hooks/register.ts`, `hooks/views/pane.tsx` and `hooks/views/deck.tsx`, read 2026-12-08.
