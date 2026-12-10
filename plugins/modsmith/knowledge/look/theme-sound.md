---
type: Technique
title: "Theme sound: ambience and audio cues"
description: "How a theme's sound attribute gives the desktop app an ambience and short cues made from numbers, how to fall back on builds without it, and how this differs from $.audio.play."
tags: [mods, look, theme, sound, audio, cues]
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
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: official-theme-examples-0-6-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/theme-examples
---

# Theme sound: ambience and audio cues

A theme can carry a sound: `sound: { ambience?, cues? }` in `$.theme.set`. The desktop app starts playing it when the person presses the speaker button in the session's title bar. It is made of numbers, not a file: layers of tones and noise that the app generates.[^cc-2-1-337-look] `ThemeSound` in the types gives every field's range.

## Ambience

`ambience` plays while the person uses the window. It stops for a permission prompt or question, dictation, a voice call or a reply read aloud. Each layer is a `drone` (a steady wash) or a `scatter` (notes now and then). The person can turn the ambience off and keep the cues.[^cc-2-1-337-types]

## Cues

`cues` are short sounds the app plays by itself at fixed moments: `send`, `tool`, `compact`, `done`, `ask`, `error` and `click`. A mod cannot trigger one.[^cc-2-1-337-look]

```ts
await $.theme.set({
  backdrop: { scene: 'orchard' },
  sound: {
    ambience: { layers: [{ wave: 'sine', notes: ['G4', 'B4', 'D5'], scatter: 0.05, release: 0.3, gain: 0.15 }] },
    cues: { ask: { layers: [{ wave: 'sine', notes: ['D5', 'A5'], step: 0.09, glide: 3, release: 0.15, gain: 0.2 }] } },
  },
})
```

Set the theme again to change the mood. Any new ambience fades in, while an ambience that did not change plays on.

## Fall back on older builds

If a sound is out of range or costs too much, `$.theme.set` throws, names the fix, and applies nothing. It also throws on a build without `sound` support. So catch the error and set the look again without `sound`.[^cc-2-1-337-look]

theme-examples does this carefully. It tries the set with sound first, as a separate attempt. On any failure it sets the theme without sound. If the error says the engine does not know the attribute, it stops trying sound until the next reload, and it logs the failure to the debug log, not to the person. It also reads the `Sound` type off `ThemeSetArgs` rather than importing `ThemeSound` by name, so the mod still type-checks against older types.[^official-theme-examples-0-6-0]

Its Koi Pond sound is a model of restraint: a filtered pink-noise wash that opens and closes over sixteen seconds, a rare drip, and cues pitched on one pentatonic scale, with short notes that glide so they do not ring like a chime.

## Theme sound or `$.audio.play`

`$.audio.play({ asset })` plays a sound file of the mod's own, from any hook, when your code decides.[^cc-2-1-337-skill] Theme cues are the opposite: the app decides when they play. See [The $ interface](/api/index.md) for `$.audio`.

## Pitfalls

- Keep it quiet and sparse; it plays for hours next to someone's work. Don't copy a system chime.[^cc-2-1-337-look]
- `isDrawn` says nothing about sound, and the mod is never told whether it played. A mod's tests play none, so ask the person to listen.
- Long releases, many notes and reverb cost the most, and a set that is too costly is refused.[^cc-2-1-337-types]

[^cc-2-1-337-look]: Claude Code 2.1.337, plugin-authoring look.md, "Sound".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ThemeSound`.
[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "From the ask to the shape".
[^official-theme-examples-0-6-0]: theme-examples 0.6.0, `hooks/sounds.ts` and `hooks/register.tsx`, read 2026-12-08.
