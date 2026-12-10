---
type: Reference
title: "$.audio: play clips and speak text"
description: "How a mod plays a sound clip with $.audio.play and speaks text with $.audio.speak, and where each one is heard."
tags: [mods, api, audio, sound]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
---

# $.audio: play clips and speak text

Use `$.audio` to play a short sound when something happens, or to read text aloud. You can call it from any hook.[^cc-2-1-337-skill] A theme's ambience and cues are a different thing, set with [$.theme](/api/theme.md).

## Methods

| Call | Returns |
| --- | --- |
| `play(clip: AudioClip, options?: PlayOptions)` | `Promise<void>`: resolves once played or skipped |
| `speak(text, { voice?, signal? })` | `Promise<{ via: "system" }>` once the utterance ends |

[^cc-2-1-337-types]

## The clip

`AudioClip` is one of three shapes:

- `{ asset }`: a file of the mod's own, relative to its folder (`sounds/ding.wav`), with no leading slash.
- `{ url }`: a URL the engine fetches, under the same rules as `$.http.fetch`.
- `{ base64, mime }`: the bytes, with their type, such as `audio/wav`.

`PlayOptions` takes `gain` (linear, 0 to 4, default 1) and `signal`, which stops the clip. `shouldLoop: true` repeats the clip and then needs a `signal` to end it.[^cc-2-1-337-types]

```ts
on("turn.complete", async ($, e, next) => {
  const done = await next(e)
  void $.audio.play({ asset: "sounds/ding.wav" }, { gain: 0.6 }).catch(() => {})
  return done
})
```

## Where it is heard

- `play` uses `afplay` on macOS. A Linux or Windows terminal has no player and plays nothing.[^cc-2-1-337-types]
- When an app that supports this shows a cloud, Linux or Windows session, the clip may be passed to that app. The clip must then be a PCM WAV no larger than 1 MiB.[^cc-2-1-337-types]
- `speak` uses the platform's synthesizer (`say` on macOS). `voice` is the system voice's exact name; left out, the default voice speaks.[^cc-2-1-337-types]

## Pitfalls

- Clips are not queued: two `play` calls sound together. Utterances from `speak` are queued among themselves.[^cc-2-1-337-types]
- `play` rejects with the cause when the clip cannot play. `speak` rejects if no synthesizer exists, the voice is missing, or the utterance fails. If the sound is optional, catch both.[^cc-2-1-337-types]
- Awaiting `play` in a hook holds that hook until the clip ends. Start it with `void` when nothing waits on it.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-skill]: Claude Code 2.1.337 `SKILL.md`.
