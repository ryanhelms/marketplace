---
type: Reference
title: "Button and Link: things to press"
description: "The key props of Button (key, label, hotkey, plain, variant, role, action, children, onPress) and Link, and how each surface draws them."
tags: [mods, ui, elements, Button, Link]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.295", "2.1.304", "2.1.333", "2.1.336"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Button and Link: things to press

A `Button` runs a handler in your mod when pressed. A `Link` opens an address. Both are on every surface.[^cc-2-1-337-types]

## Button props

| Prop | What it does |
| --- | --- |
| `onPress` | The handler. It runs in your plugin and raises `ui.press` first. Required. |
| `key` | The button's address. Defaults to the label. Give every Button in a list its own. |
| `label` | The text. Or give children instead. |
| `hotkey` | One digit, lowercase letter or ASCII punctuation mark that presses it while its site holds the keyboard. |
| `plain` | No brackets on the terminal. Wins over `variant`. |
| `variant` | `primary` marks the main action of several; `secondary` is the default look. |
| `role` | `dismiss` marks the button that closes its site; a desktop draws its native close control. |
| `action` | Names an engine keybinding action, such as `pane:close`. The person's chord for it also presses the button. |
| `autoFocus`, `dimColor`, `hover` | Start with the focus ring; draw dim; hover styles. |

On the terminal a Button is `[ label ]`, or with `plain` no brackets. A hotkey draws as `1: label`.[^cc-2-1-337-reference]

## Children: one press for a whole row

A Button can hold strings and `Text`, drawn where the label would be. That makes a list row one control, with a dim detail inside:[^cc-2-1-337-reference]

```tsx
{jobs.map(job => (
  <Button key={job.id} plain onPress={() => openJob(job.id)}>
    {job.name} <Text dimColor>{job.age}</Text>
  </Button>
))}
```

With children other than one string, a Button needs a `key` or a `label`. Its address must never come from text that changes. A Button holding a `Box`, `Image` or still `Svg` becomes a card: see [Picture cards](/ui/picture-cards.md). Any other element inside is refused.

## Link

`Link` takes `href` and an optional `label`. The address may be up to 2,048 characters; a longer one refuses the tree.[^cc-2-1-337-reference] In a [ContextMenu](/ui/context-menu.md), only `https:` links become rows.

## Pitfalls

- Two Buttons with the same label and no `key` cannot be told apart after a redraw. Before 2.1.304 a click could be lost that way.[^claude-code-changelog]
- Hotkeys only work while the site holds the keyboard: the band after ctrl+x tab or a click, a pane the same way or opened with `focus`.[^cc-2-1-337-reference]
- Punctuation hotkeys such as `/` arrived in 2.1.333. Button children arrived in 2.1.295.[^claude-code-changelog]
- In fullscreen, buttons and links sometimes needed a second click before 2.1.336.[^claude-code-changelog]
- A Button whose label would not draw whole gives way to a note about what was left out, so nobody presses words they could not read.

How presses travel: [Input events](/ui/input-events.md).

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ButtonProps`, `LinkProps`.
[^claude-code-changelog]: Claude Code changelog, 2.1.295, 2.1.304, 2.1.333 and 2.1.336.
