---
type: Reference
title: "Still grounds and frosted glass"
description: "How a theme sets a still backdrop (a color, gradient or vector) with no hook, and how glass frosts the app's panels over a backdrop so text stays readable."
tags: [mods, look, backdrop, glass, ground]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-look
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/look.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
---

# Still grounds and frosted glass

Not every backdrop needs a scene. A **still ground** is a backdrop the surface draws by itself, with no `ui.render` hook. **Glass** is how the app keeps its own panels readable over a moving scene.[^cc-2-1-337-look]

## Still grounds

`backdrop` takes one of three grounds:[^cc-2-1-337-types]

- `{ color }`: a flat color.
- `{ gradient }`: a gradient of stops, `linear` by default or `radial`.
- `{ vector }`: a drawing in paths.

A color in a ground is raw hex, or a palette name such as `surface-0` that follows the mode. A picture ground (`{ image }`) is refused, so redraw a picture as SVG. For any pattern beyond these, draw a scene instead: see [Backdrops and moving scenes](/look/backdrops-and-scenes.md).

```ts
await $.theme.set({
  colors: theme,
  backdrop: { gradient: { stops: ['#1d2b3a', 'surface-1'], shape: 'radial' } },
})
```

A ground counts as part of the look, so `isDrawn` answers for it the same way as for a scene.[^cc-2-1-337-look]

## Glass over a scene

`backdrop: { scene, glass }` sets how panels sit over a scene:

| Key | Range | Default |
| --- | --- | --- |
| `blur` | 0 to 64 points of blur behind a panel | 16 |
| `tint` | a raw color (`#hex`, `rgb()`, `hsl()` and alpha forms) | the surface's own panel color |
| `opacity` | 0 to 1, how opaque the tinted panel is | 0.6 |

`{}` is the default glass, and `glass: false` leaves the panels as they are. A theme key or color name in `tint` is refused.[^cc-2-1-337-types]

The desktop app frosts each of its panels. The mobile app lays one veil over the whole backdrop, using `tint` and `opacity` but not yet `blur`.[^cc-2-1-337-types]

## Choosing glass: the theme-examples approach

Anthropic's theme-examples plugin gives every theme its own glass, picked to match the scene. Light scenes get a pale tint and dark scenes a deep one, close to the scene's own hue. Opacity mostly sits between about a third and a half. Blur ranges from none, for crisp pixel-art scenes, to strong frost for busy ones. Each theme also records whether it is made for light or dark windows, and its command reply says so, since a mod cannot learn which mode the window shows.[^official-theme-examples-0-6-0]

## Pitfalls

- Over any backdrop, a ground included, anything can lie behind a message row. A styled row's text needs a nearly solid `backgroundColor`, or the app draws it in its own colors. See [Message style](/look/theme-style.md).[^cc-2-1-337-look]
- A ground leaves out what a scene would draw. If you also want motion, use a scene.
- Glass applies only to a scene; a ground has no `glass` key.

[^cc-2-1-337-look]: Claude Code 2.1.337, plugin-authoring look.md, "A still ground", "A moving scene" and "Style".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ThemeGround`, `ThemeBackdropGlass`, `theme.set`.
[^official-theme-examples-0-6-0]: theme-examples 0.6.0, `hooks/themes.ts` and `hooks/register.tsx`, read 2026-12-08.
