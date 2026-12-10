---
type: Reference
title: "Elements by surface"
description: "Which element constructors $.ui.resolve(e) hands out on the terminal, desktop, VS Code and mobile, and how the same tree draws differently on each."
tags: [mods, ui, elements, surfaces, terminal, desktop, vscode, mobile]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.305", "2.1.310", "2.1.326"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Elements by surface

A hooks module has no element globals. Each render hook gets its tags from the surface it draws on: `const { Box, Text, Button } = $.ui.resolve(e)`. JSX compiles against the global `h`, so these constructors are the tags.[^cc-2-1-337-skill] Narrowing `e.surface` narrows the table, so the type checker tells you when you use an element a surface lacks.[^cc-2-1-337-types]

## The tables

Ten elements are on every surface: `Box`, `Text`, `Button`, `Input`, `Select`, `Link`, `Code`, `Markdown`, `Progress` and `Image`. The rest differ.[^cc-2-1-337-types]

| Element | terminal | desktop | vscode | mobile |
| --- | --- | --- | --- | --- |
| The ten shared | yes | yes | yes | yes, with the note below |
| `Svg` | no | yes | yes | yes |
| `Raster` | yes | no | no | no |
| `Client` | yes | yes | no | no |
| `Shader` | no | yes, backdrop only | no | yes, backdrop only |

A mobile app gets `Input`, `Select` and `Progress` only if it listed them in `draws` when it attached. Otherwise it gets an empty `Box` for a field, and a `Box` and `Text` for a `Progress`. A hook cannot tell which it got.[^cc-2-1-337-types]

## How the same tree draws

| Thing | terminal | desktop | vscode and mobile |
| --- | --- | --- | --- |
| `Image` | kitty or iTerm2 graphics where the terminal has them, else `alt` | a still picture from PNG or RGBA bytes | `alt` text |
| `Box overflowX="scroll"` | each row cut at the edge | rows slide sideways together | VS Code cuts; mobile slides |
| `Box blur` | drawn sharp | softened | drawn sharp |
| `Button` | `[ label ]`, or `1: label` with a hotkey | the app's own button | the app's own button |
| `Progress` with no `value` | a spinner in a pane | not stated | not stated |
| `Box borderStyle` | ten named styles; any other draws no border | not stated | not stated |

On the terminal, `Svg` is missing, so draw a grid of cells as one `Raster` instead.[^cc-2-1-337-reference] An `Image` from a file name, not bytes, draws its `alt` on the desktop.

## Write one tree, branch where needed

```tsx
const ui = $.ui.resolve(e)
const chart = e.surface === 'terminal'
  ? <ui.Raster key="chart" columns={40} rows={8} cells={cells} />
  : <ui.Svg source={svg} alt="Requests per minute" />
```

Probing a table with `'Raster' in ui` also works when one hook serves several surfaces.

## Pitfalls

- An element the surface lacks makes the whole tree fail validation, so the hook is skipped. See [The ui.render hook](/ui/render-hook.md).
- `Image` drew only `alt` in iTerm2 until 2.1.305 and inside tmux until 2.1.310.[^claude-code-changelog]
- An older build refuses newer props such as `overflowX`, `maxLines` or `blur` (added in 2.1.326). Give such a hook a `.catch` that draws without them.[^cc-2-1-337-reference]

Element details: [Box and Text](/ui/box-and-text.md), [Buttons and links](/ui/buttons-and-links.md), [Fields and lists](/ui/fields-and-lists.md), [Media elements](/ui/media-elements.md).

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `interface Elements` and its doc comments.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "A mod in one paragraph".
[^claude-code-changelog]: Claude Code changelog, 2.1.305, 2.1.310 and 2.1.326.
