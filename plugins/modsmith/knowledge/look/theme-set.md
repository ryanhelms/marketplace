---
type: Reference
title: "Setting a theme with $.theme.set"
description: "How a mod sets the session's whole look once at session.start with $.theme.set (colors, backdrop, overrideColorScheme, sound, style), reads isDrawn, and what fails with no error."
tags: [mods, look, theme, theme.set]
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
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
---

# Setting a theme with $.theme.set

A theme, or look, changes the way the desktop and mobile apps draw a session. It is data: send it once with `$.theme.set` from `session.start`, and the app keeps drawing it after that. Read `look.md` before writing one.[^cc-2-1-337-skill]

## One call names the whole theme

`$.theme.set({ colors, backdrop, overrideColorScheme, sound, style })` replaces any earlier theme, so send every part in one call.[^cc-2-1-337-look] What a set leaves out is gone. It must name at least one attribute, and the build refuses an attribute it does not know, naming it, rather than dropping it.[^cc-2-1-337-types]

| Attribute | What it sets | Concept |
| --- | --- | --- |
| `colors` | about 100 design-system colors per mode | [Making colors](/look/make-colors.md) |
| `backdrop` | a moving scene or a still ground behind the chat | [Backdrops and scenes](/look/backdrops-and-scenes.md), [Still grounds and frosted glass](/look/grounds-and-glass.md) |
| `overrideColorScheme` | forces `light` or `dark` | below |
| `sound` | an ambience and short cues | [Theme sound](/look/theme-sound.md) |
| `style` | how message and tool rows look | [Message style](/look/theme-style.md) |

```ts
import type { Register, ThemeSetArgs } from 'claude-code'
import { makeColors } from './make-colors.js'

const { theme } = makeColors({ label: 'Slate', light: { gray: { anchors: { 'surface-0': '#e9edf1', 'text-primary': '#1b2430' } } } })
const LOOK: ThemeSetArgs = { colors: theme }

// Apply the look when each session starts.
export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const set = await $.theme.set(LOOK)
    if (!set.isDrawn) $.ui.status(set.reason)
    return next(e)
  })
}
```

The bundled `look.ts` is a whole look of this shape, with a toast that warns while you build if Desktop would not paint it.[^cc-2-1-337-examples]

## isDrawn

The result is `{ isDrawn: true, requestId }` or `{ isDrawn: false, reason }`. `true` says only that a client that draws themes is attached, not that it painted each part.[^cc-2-1-337-types] The terminal and editors draw no look, and `reason` says so. On the terminal, put color in what a render hook draws, such as a `StatusLine`.[^cc-2-1-337-look]

## overrideColorScheme

Leave it out for a look that serves both modes. Set it for a look or scene made for one mode. Or give one half with `makeColors({ only: 'dark' })`, and surfaces then act as if it were set.[^cc-2-1-337-look]

## $.theme.clear

`$.theme.clear()` clears the session's theme, whichever plugin set it. Call it only when the person asks, from a command or button. Never call it at `session.start` or on reload.[^cc-2-1-337-types]

## Pitfalls

- A theme is display only: `--resume` brings none back, and an unloading plugin takes its theme with it. That is why it belongs in `session.start`.[^cc-2-1-337-types]
- These load and draw nothing, with no error: a `colors` key that is not a design-system name; a scene with no `ui.render` hook on `Backdrop`; a scene the engine refuses (only the debug log says why).[^cc-2-1-337-look]
- `claude plugin validate` does not look inside a look. Run `tsc -p <mod folder>`, and type a look kept in a constant as `ThemeSetArgs` so it does not widen to `string`.
- Permission prompts always keep the app's own look.
- A mod's tests paint nothing. Ask the person to check both modes, using a long code block and a bigger text size.

[^cc-2-1-337-look]: Claude Code 2.1.337, plugin-authoring look.md, opening, "What fails with no error" and "What good looks like".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `theme.set`, `theme.clear`, `ThemeSetArgs`, `ThemeResult`.
[^cc-2-1-337-examples]: Claude Code 2.1.337, examples/look.ts.
[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "From the ask to the shape".
