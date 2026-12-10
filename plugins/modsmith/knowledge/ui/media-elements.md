---
type: Reference
title: "Image, Raster, Svg, Progress, Markdown and Code"
description: "The elements for pictures, cell grids, vector drawings, progress, formatted text and source code, with their key props and where each draws."
tags: [mods, ui, elements, Image, Raster, Svg, Progress, Markdown, Code]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.305", "2.1.310", "2.1.337"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Image, Raster, Svg, Progress, Markdown and Code

These elements draw things that are not plain words. Pick the one that matches the content, not the surface: one `Progress` or `Markdown` tree works everywhere.[^cc-2-1-337-reference]

## Progress

`label` (required), `value` from 0 to 1 or up to a `max` you set, `valueText`, `color`. Leave `value` out while the end is unknown; in a terminal pane that draws a spinner, since 2.1.337.[^claude-code-changelog] A Progress whose label would not draw whole draws no bar either.

## Markdown

`text` (required), `dimColor`, `key`, `onLinkPress`, `pressableLinks`. It draws model-style text (headings, lists, tables, code fences, links) the way a reply draws. With `key` and `onLinkPress`, a plain click on a link raises `ui.press` with its `href` instead of opening it, where the surface reports clicks.[^cc-2-1-337-reference] A click on a file path shows the file, since 2.1.337.

## Code

`source` (required), `language`, `path`, `startLine`, `format` (`source` or `diff`), `wrap`. A `format: 'diff'` whose source is not a unified diff with `@@` hunks draws as plain code, and the debug log says why.[^cc-2-1-337-reference]

## Image

`source`, `columns`, `rows` and `alt`, all required, plus `key`. The source is PNG or RGBA bytes, a file name, or a POSIX shared-memory name.[^cc-2-1-337-types]

- **terminal**: kitty graphics (kitty, Ghostty) or iTerm2 inline images (3.5 and later, fullscreen), also inside tmux with `allow-passthrough` and `focus-events` on, bytes only. Elsewhere the `alt`.
- **desktop**: PNG or RGBA bytes as a still picture. A file name, a PNG over 4,096 pixels a side, or a cloud session draws the `alt`. Read a file's bytes with `$.fs.read` first.
- **vscode, mobile**: the `alt`.

## Raster (terminal only)

`key`, `columns`, `rows` and `cells`, all required. A grid of colored cells (a sparkline, a heat map, a rendered frame) is one `Raster`, never a `Box` per cell. `$.ui.blit({ requestId, key, cells })` repaints a mounted one without a render pass, up to about 120 a second taken and sixty shown. `$.ui.blit` with `source` swaps a keyed `Image` the same way.[^cc-2-1-337-types]

## Svg (desktop, vscode, mobile)

`source` and `alt`, required, plus `width`, `height` and `isInteractive`. The source may be up to 131,072 characters.[^cc-2-1-337-reference] A `Backdrop` scene is an Svg too: see [Backdrops and scenes](/look/backdrops-and-scenes.md).

## Client

`Client` draws a region from a surface module of your plugin, on the terminal and desktop only. Its `module` must be a string literal path, since the engine reads it from the source before anything runs.[^cc-2-1-337-types]

## Pitfalls

- Pack a Raster's `cells` string exactly as the `RasterProps` doc comment says; cells that do not decode make `$.ui.blit` answer `{ deny }`.[^cc-2-1-337-types]
- `$.ui.blit` reaches only the terminal. On other surfaces it answers `{ deny }`.
- `Image` drew only `alt` in iTerm2 before 2.1.305 and inside tmux before 2.1.310.[^claude-code-changelog]
- A `Markdown` above the question dialog refuses the tree on the terminal.

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ImageProps`, `ImageSource`, `RasterProps`, `SvgProps`, `ClientProps`, `ui.blit`.
[^claude-code-changelog]: Claude Code changelog, 2.1.305, 2.1.310 and 2.1.337.
