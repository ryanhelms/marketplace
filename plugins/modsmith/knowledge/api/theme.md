---
type: Reference
title: "$.theme: set and clear the session's theme"
description: "The two $.theme methods, set and clear, what they return, and why a mod sets its theme at session.start and clears only on the person's ask."
tags: [mods, api, theme]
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
  - id: cc-2-1-337-look
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/look.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# $.theme: set and clear the session's theme

`$.theme` sets how the app looks behind and around the conversation. A session has one theme at a time: the latest set, whichever plugin set it. There is no stack. Themes in depth (colors, backdrops, sound and style) are covered in the [Look](/look/index.md) folder; read `look.md` before writing one.[^cc-2-1-337-types][^cc-2-1-337-look]

## Methods

| Call | Returns |
| --- | --- |
| `set(attributes: ThemeSetArgs)` | `{ isDrawn: true, requestId }`, or `{ isDrawn: false, reason }` |
| `clear()` | `{ isDrawn: false, reason }` |

`set` takes one object of named attributes: `backdrop`, `overrideColorScheme` (`light` or `dark`), `colors`, `sound` and `style`. It is the whole theme: what a call leaves out is gone.[^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  const started = await next(e)
  const shown = await $.theme.set({ overrideColorScheme: "dark" })
  if (!shown.isDrawn) $.ui.log(`theme not drawn: ${shown.reason}`, { to: "debug" })
  return started
})
```

## Limits

- The theme is display only. `--resume` brings none back, and a plugin that unloads takes its own theme with it, so set it at `session.start`.[^cc-2-1-337-types]
- `backdrop: { image }` is refused; redraw a picture as SVG.[^cc-2-1-337-types]

## Pitfalls

- `clear` clears whatever theme stands, whichever plugin set it. Call it only on the person's ask (a command, a button), never at `session.start` or a reload, or you wipe another plugin's theme every time.[^cc-2-1-337-types]
- The bundled `look.ts` example sets its theme at `session.start` and reports with a toast and the status line.[^cc-2-1-337-examples]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-look]: Claude Code 2.1.337 `look.md`.
[^cc-2-1-337-examples]: Claude Code 2.1.337 `examples/look.ts`.
