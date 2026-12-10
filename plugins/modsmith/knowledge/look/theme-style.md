---
type: Reference
title: "Message style: restyling the conversation's rows"
description: "How a theme's style attribute restyles message bubbles, type and tool rows in the desktop app with no render hook, the ranges each rule takes, and when the app draws its own colors instead."
tags: [mods, look, theme, style, typography]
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
---

# Message style: restyling the conversation's rows

In the desktop app, the `style` option of `$.theme.set` changes how the conversation's built-in rows look (bubbles, shapes and type) without any `ui.render` hook. The app still owns the words as text, so selection, copy, find, Markdown and screen readers all still work. Never draw a message as an `Svg` just to change its look.[^cc-2-1-337-look]

## Parts

| Part | What it is | Type rules | Box rules | `rotate` |
| --- | --- | --- | --- | --- |
| `Text` | all message words, from either side | yes | no | no |
| `Heading` | a heading inside a message | yes | no | no |
| `UserMessage` | the bubble with what the person wrote | yes | yes | yes |
| `AssistantMessage` | one stretch of reply text | yes | yes | yes |
| `ToolUse` | the row for a tool call | `color`, `fontFamily` only | yes | no |

Every length is a plain number of points.[^cc-2-1-337-look]

- **Type**: `color`, `fontFamily` (a list of one generic font: `sans`, `serif`, `mono`, `code` or `cursive`), `fontSize` 11 to 28, `fontWeight`, `italic`, `letterSpacing` -1 to 4, `lineHeight` 12 to 48 and no less than the font size.
- **Box**: `backgroundColor`, `fill` (a gradient or vector), `radius` 0 to 64, `borderColor`, `borderWidth` 0 to 8, `shadow` (`{ x, y, blur, color }` or `'none'`), padding 0 to 48.
- **`rotate`**: -3 to 3 degrees. Give a message part a list of up to four rules and each message takes one, for variety.
- A vector `fill` with `slice` makes a shape that fits any message, such as a folded corner or a speech tail. The corners draw once and the edges stretch or tile.

```ts
try {
  await $.theme.set({
    colors: theme,
    style: {
      Text: { fontFamily: ['serif'], fontSize: 16, lineHeight: 24 },
      UserMessage: { backgroundColor: '#efe4cf', radius: 12, padding: 12 },
      ToolUse: { color: '#4a3f30', backgroundColor: '#fff9', radius: 6, paddingX: 8 },
    },
  })
} catch {
  await $.theme.set({ colors: theme })
}
```

`lineHeight` is points (`24`), never a ratio like `1.5`.

## Message colors per mode

To give these colors a light and a dark value, put `bg-user-message`, `text-user-message`, `bg-assistant-message` or `text-assistant-message` in both `colors.inputs.light` and `.dark`, after you call `makeColors`. They color messages even with no `style`, and a rule may name them.[^cc-2-1-337-look] See [Making colors](/look/make-colors.md).

## When the app overrides you

- A rule whose words fall under 3:1 contrast on what lies behind them draws in the app's own colors. Every color of a `fill` counts. Over a backdrop, give the row a nearly solid `backgroundColor`.
- The person's accessibility font and higher-contrast settings win, and the mod is not told. Printing draws plain rows.
- The message box, code blocks, questions and permission prompts keep the app's own look.[^cc-2-1-337-look]

## Pitfalls

- `$.theme.set` throws on a value out of range and sets nothing. A build without `style` throws too, so catch and set again without it, as above.[^cc-2-1-337-look]
- With no `color`, words turn black or white to suit a raw `backgroundColor`; set one beside a `fill`.
- A tall message tilts less, and none tilts in a chat-feed layout.
- To change a reply's code block, hook `ui.render` on `CodeBlock` on the terminal instead.
- `isDrawn` says nothing of the contrast check, so ask the person to look.[^cc-2-1-337-types]

[^cc-2-1-337-look]: Claude Code 2.1.337, plugin-authoring look.md, "Style".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ThemeStyle`, `ThemeSetArgs`, `ThemeResult`.
