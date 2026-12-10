---
type: Reference
title: "Key chords with ui.key"
description: "How a ui.key hook gets a key from the prompt, a pane or the band ahead of any other handler, and then passes it on, takes it, or swaps it for an action."
tags: [mods, ui, events, ui.key, keyboard]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
since: "2.1.333"
changed_in: ["2.1.337"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Key chords with ui.key

In the terminal, `ui.key` sees every key press made at the prompt, in a `Pane` or in the band. It runs before any on-screen element handles the key. Use it to add a chord for your mod or to remap a key inside your own pane. It arrived in 2.1.333.[^claude-code-changelog]

## What the hook reads

`e` is the key as a `Client`'s `onKey` spells it (`escape` and `space` included), plus:[^cc-2-1-337-types]

- `component`: `Pane`, `AbovePrompt` or `Prompt`.
- `requestId`: the pane's id, the band's id, or `site:prompt`.
- `plugin`: whose element holds the ring, or who opened the pane. Absent at the prompt.
- `action`: what the key is bound to there, such as `chat:submit`, if anything.

A chord that ends in a letter and that nothing binds arrives as one key, spelled whole: `ctrl+x c`. Its first key must start some bound chord. Unbound chords arrived in 2.1.337.[^claude-code-changelog]

## Three answers

| Answer | Effect |
| --- | --- |
| `next(e)` | The key goes on as normal. |
| `next({ ...e, action })` | Another action runs in its place. |
| `{}` with no `next` | Your hook takes the key. |

At the prompt an `action` may be rewritten to editing, history, autocomplete or scroll actions, such as `chat:newline` or `scroll:pageDown`. In a pane or the band it may be rewritten to band moves or pane actions such as `pane:scrollDown` or `pane:grow`. Any other action fails the hook.[^cc-2-1-337-types]

```ts
on('ui.key', { component: 'Prompt', key: 'ctrl+x c' }, async ($, e) => {
  await $.ui.open({ id: 'checklist', title: 'Checklist' })
  return {}
})
```

## When it is not raised

Never under the engine's own question, dialog, menu or search; never in an agent's view; never in a pane seated `full`; and never for ctrl+c, ctrl+d, ctrl+z, a bound chord, a Cmd key or a paste. Escape is raised, even during a turn.[^cc-2-1-337-types]

## Pitfalls

- Answer within 50 ms, `$` calls included. Later input waits, and an unanswered key goes on by itself.[^cc-2-1-337-types]
- A binding the person adds later takes an unbound chord away from you.
- `claude plugin validate` lists mods whose `ui.key` hook may take Enter in the prompt box. Taking Enter blocks sending, so match narrowly.[^claude-code-changelog]
- A Button with `action` set to an engine action is pressed by the person's own chord for it, with no `ui.key` hook needed. See [Buttons and links](/ui/buttons-and-links.md).[^cc-2-1-337-reference]

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `'ui.key'` and `UiKeyInput`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^claude-code-changelog]: Claude Code changelog, 2.1.333 and 2.1.337.
