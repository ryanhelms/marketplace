---
type: Reference
title: "Input events: presses, typed text, picks and focus"
description: "How a Button press, an edit or submit in an Input, a pick in a Select, and a move of the focus ring reach your handler through ui.press, ui.input, ui.select and ui.focus."
tags: [mods, ui, events, ui.press, ui.input, ui.select, ui.focus]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.288", "2.1.337"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Input events: presses, typed text, picks and focus

Most mods never hook these events: they put an `onPress`, `onInput`, `onSubmit` or `onSelect` closure on the element and let the engine call it. The events exist so a hook can watch, rewrite or stop input before the closure runs.[^cc-2-1-337-reference]

## The four events

| Event | Raised by | Carries |
| --- | --- | --- |
| `ui.press` | a `Button`, or a link in a `Markdown` with `onLinkPress` | `element` (the key), `link` for Markdown |
| `ui.input` | an `Input` | `kind` (`change` or `submit`), `value` |
| `ui.select` | a `Select` | `value` |
| `ui.focus` | a move of the focus ring in a pane or the band | the key now holding it |

Every one carries `plugin` (whose hook drew the element), `component` and `requestId` (where it was drawn) and `surface`.[^cc-2-1-337-types]

## How the chain runs

Beneath every hook, core runs the element's own closure with the event as the chain left it. So a hook can:

- call `next(e)` to let it through;
- call `next({ ...e, value })` to rewrite what the closure receives;
- answer without `next` to stop it.

A `ui.focus` hook that answers `{ deny }` keeps the ring where it was. `$.ui.focus({ requestId, key })` moves it while the site holds the keys.[^cc-2-1-337-reference]

## Whose events a hook hears

A hook with no `plugin` in its matcher hears its own plugin's elements. `{ plugin: 'x' }` hears plugin x's, and `{ plugin: '*' }` hears everyone's. A hook on `{ component: 'Pane' }` hears its own plugin's too.[^cc-2-1-337-reference]

```ts
on('ui.press', { element: 'delete' }, async ($, e, next) => {
  $.ui.log(`delete pressed in ${e.component} ${e.requestId}`, { to: 'debug' })
  return next(e)
})
```

## Keys reach an element only while it has focus

Keys reach a field or button only while it holds focus, and Esc returns to the prompt. A Button's `hotkey` presses it while its site holds the keyboard. A pane opened with `focus` takes the keys at once. Chords and other keys before anything handles them: [Key chords with ui.key](/ui/ui-key.md).

## Pitfalls

- Key every element in a placed component by its `requestId`. A press names the site that holds it, and two instances with the same keys collide.[^cc-2-1-337-reference]
- Never write state from a value the closure captured at draw time. Use `update($, atom, fn)`, which reads, applies and retries, so two quick presses both land.
- An `onPress` that awaits a waiting pane or `$.ui.ask` past ten seconds may be reported over budget, but still gets its answer.
- A press, edit or pick was sometimes lost when a hook was still running and the mod redrew. 2.1.337 fixed it.[^claude-code-changelog]
- Before 2.1.288 a button could run another button's action on a view drawn before a restart.[^claude-code-changelog]

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `UiPressArgument`, `UiInputArgument`, `UiSelectArgument`, `UiFocusInput` and their results.
[^claude-code-changelog]: Claude Code changelog, 2.1.288 and 2.1.337.
