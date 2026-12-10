---
type: Reference
title: "$.ui open, close, ask and the other pane calls"
description: "The non-drawing $.ui calls a mod makes around its panes and the person: open, close, panes, ask, copy, selection, scroll, focus, resolve and invalidate."
tags: [mods, api, ui, pane, dialog]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.288", "2.1.299", "2.1.333", "2.1.334"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.ui open, close, ask and the other pane calls

These are the `$.ui` calls that manage a pane, ask the person something, or touch the clipboard and selection. What a pane shows is drawn by a separate `ui.render` hook, which this folder does not cover. `$.ui.render`, `$.ui.place` and `$.ui.blit` are drawing calls and are not listed here either.[^cc-2-1-337-types]

## Pane calls

| Call | Returns |
| --- | --- |
| `open({ id, title?, focus?, closeOnEscape?, holdToasts?, backgroundColor?, rows?, columns?, placement?, wait? })` | `{ isPlaced: true }`, or `{ isPlaced: false, reason }` |
| `close({ id, value? })` | settles once the pane is gone or a hook answered |
| `panes()` | this plugin's open panes, `UiPane[]`, placed ones first |

`id` is 1 to 64 letters, digits, `_` or `-`. Opening an id that is open retitles it. `placement` asks for `"widget"` (a small form on the desktop app) or `"full"` (2.1.334). With `wait: true` the call resolves when the pane closes, with the `value` given to `close` (2.1.333).[^cc-2-1-337-types][^claude-code-changelog]

```ts
on("command.run", { command: "notes" }, async ($) => {
  const shown = await $.ui.open({ id: "notes", title: "Notes", focus: true })
  return { text: shown.isPlaced ? "Notes open." : `Notes waiting: ${shown.reason}` }
})
```

## Asking and other calls

| Call | Returns |
| --- | --- |
| `ask(question, labels \| { options, header, multiSelect })` | the label chosen, labels joined by commas, or text typed under "Other" |
| `copy({ text, surface? })` | `{ isCopied: true }`, or `{ isCopied: false, reason }` |
| `selection()` | `{ text, requestId? }`: what the person last selected, or `undefined` |
| `scroll({ to, in?, block? })` | `{}` once it moved, or `{ deny }` |
| `focus({ requestId, key })` | `{}` once the focus ring moved, or `{ deny }` |
| `resolve(e)` | the surface's frozen element table, for a render hook |
| `invalidate(event, { agentId? })` | `void`; asks a cached event again |

`ask` takes 2 to 4 labels and uses the engine's own question dialog.[^cc-2-1-337-types]

## Limits

- Opened by the person's own command, prompt or press, a pane is placed at any width. Unasked, it needs 144 columns; below that it waits undrawn with `isPlaced: false`.[^cc-2-1-337-types]
- A pane another plugin holds is refused.[^cc-2-1-337-types]
- `invalidate` redraws at most ten times a second, or thirty in the terminal for a shown pane, an expanded band and the prompt hint. A changed tool description or prompt section still waits for a new thread unless the answer sets `breakPromptCache`.[^cc-2-1-337-reference]
- `selection` reads the fullscreen terminal's selection, or asks the attached clients in a session the desktop app hosts. It answers `undefined` with fullscreen off or under `-p` (2.1.288).[^cc-2-1-337-reference]

## Pitfalls

- `ask` rejects when the person dismisses it, and always in a `-p` run. Compare its answer with your labels exactly.[^cc-2-1-337-types]
- Before 2.1.299, `open` could report a pane as placed where no surface draws it, such as VS Code or `-p`.[^claude-code-changelog]
- The example `pane.tsx` opens its pane with `void` in `session.start` and again from its command.[^cc-2-1-337-examples]
- For the view and key calls, see [view and keys](/api/ui-view-and-keys.md).

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^cc-2-1-337-examples]: Claude Code 2.1.337 `examples/pane.tsx`.
[^claude-code-changelog]: Claude Code changelog.
