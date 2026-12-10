---
type: Technique
title: "Backdrops and moving scenes"
description: "How a theme names a scene, how a ui.render hook on Backdrop draws it as an animated Svg (optionally under a Shader), and the limits that leave a scene blank or still."
tags: [mods, look, backdrop, scene, Svg, Shader]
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

# Backdrops and moving scenes

A scene is the one part of a look that moves: an animated drawing behind the chat. Most looks need none. It takes two parts: `backdrop: { scene, glass? }` in `$.theme.set`, and a `ui.render` hook on `Backdrop` that draws it.[^cc-2-1-337-look]

```tsx
await $.theme.set({ backdrop: { scene: 'lanterns' } })

on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
  if (e.props.plugin !== $.plugin.name || e.surface !== 'desktop') return next(e)
  const { Svg } = $.ui.resolve(e)
  return <Svg source={LANTERNS_SVG} alt="Paper lanterns drifting upward at dusk" isInteractive />
})
```

Every plugin's hook hears every backdrop, so check `e.props.plugin` beside `e.props.scene`. Each surface asks separately, so you can draw a different scene per surface.[^cc-2-1-337-types]

## Writing the Svg

- Give it a `viewBox` and `preserveAspectRatio="xMidYMid slice"` so it fills any screen. Pin a subject that must stay in view with a nested `<svg>`, and keep it away from the middle and the foot, where the words and message box sit.
- Animate with CSS in the Svg's own `<style>`. Keep motion slow: a scene that flashes is held still.
- Keep it pure vector: no embedded pictures, fonts, `data:` URLs, `<image>` or `foreignObject`. Keep comments to plain words.
- For people who asked for reduced motion, desktop removes the animation, so give each moving part a resting place in the plain markup.[^cc-2-1-337-look]

## Size and structure limits

Desktop rewrites a scene's markup in longer form and leaves it blank past 131,072 characters. Long paths with plain attributes fit up to about 110,000; many short tags or much CSS should stay under about 55,000. It also refuses a scene past 128 levels of tags or 512 filter tags, among other counts. Quote every attribute value.[^cc-2-1-337-look]

## Shaders: a scene that answers the pointer

When water, light or particles should track the pointer, put the Svg inside a `Shader`. The `Shader` runs a shader file on the GPU and uses the Svg as its still frame. Read `ShaderProps`, `'ui.pointer'` and the `claude-code/shader` module in the types before writing one; `claude plugin validate` prints each shader's cost. A shader that flashes freezes and then shows its Svg.[^cc-2-1-337-look]

## In theme-examples

The theme-examples plugin ships dozens of scenes, each a function that returns one SVG string. Its `Backdrop` hook draws only on `desktop` and only for its own plugin. Scenes with a shader pass the Svg as a child of a `Shader` whose `module` is a string literal per scene, in a `switch`, because the engine finds shader files by reading the source. On a build with no `Shader` in the table, the Svg is drawn alone.[^official-theme-examples-0-6-0]

## Pitfalls

- A scene with no `Backdrop` hook draws nothing, and `$.theme.set` still answers `isDrawn: true`.[^cc-2-1-337-look]
- A refused scene shows only in the debug log, unless the mod's folder hot-reloads.
- On mobile a scene with size queries may draw still. Fit it with `preserveAspectRatio` and nested `<svg>`s instead.
- A `Backdrop` answer holds only `Box`, `Text`, `Svg` and one `Shader`.[^cc-2-1-337-types]

Glass and still grounds: [Still grounds and frosted glass](/look/grounds-and-glass.md).

[^cc-2-1-337-look]: Claude Code 2.1.337, plugin-authoring look.md, "A moving scene", "Any screen" and "What fails with no error".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `RenderPropsOf['Backdrop']`, `ThemeScene`.
[^official-theme-examples-0-6-0]: theme-examples 0.6.0, `hooks/register.tsx`, `hooks/interactive.tsx` and `hooks/themes.ts`, read 2026-12-08.
