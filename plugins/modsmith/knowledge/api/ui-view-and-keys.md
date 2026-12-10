---
type: Reference
title: "$.ui.view, view state and key bindings"
description: "How a mod switches the main view to an agent with $.ui.view, reads view state such as isScrolledBack, and takes keys through the ui.key event."
tags: [mods, api, ui, view, keys]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.300", "2.1.333", "2.1.336", "2.1.337"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.ui.view, view state and key bindings

Three related tools: `$.ui.view` puts an agent's transcript in the main view; `e.props.view` tells a pane or band what the view is and whether it is scrolled back; and the `ui.key` event lets a mod bind keys in the terminal.[^cc-2-1-337-reference]

## $.ui.view

`view({ agentId })` opens that agent's transcript, just as the person picking it in the tasks list would. `view({})` goes back to the main conversation. `agentId` is the agent's `id` from `$.agent.list()`. When the agent's view is showing it resolves `{}`; otherwise it resolves `{ deny }` with the reason (2.1.300).[^cc-2-1-337-types][^claude-code-changelog]

```tsx
const { Button } = $.ui.resolve(e)
return <Button onPress={() => $.ui.view({ agentId: agent.id })}>Watch</Button>
```

The view moves only when the call responds to something the person did: a press, a pick, or a prompt or command they typed. If a timer, a load or a turn makes the call, the answer is `{ deny: 'not person-initiated' }`. In an app that switches views, only the `onPress` of a Button can move it.[^cc-2-1-337-reference]

## View state

In the terminal, `Pane` and `AbovePrompt` hooks get the current view in `e.props.view`, typed `SiteView`: `agentId?` and `isScrolledBack?`. `isScrolledBack` is true when the person has scrolled that transcript up from the bottom, and false at the bottom. A surface that does not report it leaves it out. The hook runs again when it flips (2.1.336).[^cc-2-1-337-types][^claude-code-changelog]

## Key bindings: ui.key

There is no `$.ui` method for key bindings. A mod binds keys by hooking `ui.key` (2.1.333). Its event has `component` (`Prompt`, `Pane` or `AbovePrompt`), `requestId` and `plugin`. It also has `key`, which carries `ctrl`, `shift` and `meta`, and `action`, the binding that key has in that place.[^cc-2-1-337-reference]

- `next(e)` lets the key go on; `{}` without `next` takes it.
- `next({ ...e, action })` swaps in one of a short list of editing and moving actions (`UiKeyInput`).
- Name the keys in the matcher, such as `{ component: 'Pane', key: ['j', 'k'] }`. A matched key waits for the hook, 50 ms at most.
- An unbound chord that ends in a letter is one `key`, spelled whole (`ctrl+x c`) (2.1.337).

[^cc-2-1-337-reference][^claude-code-changelog]

Called before `next`, `$.ui.open`, `$.ui.ask`, `$.ui.view` and a `$.ui.scroll` to a transcript row count as the person's own input and take the key.[^cc-2-1-337-reference]

## Pitfalls

- Keep a band's height and a cell's width the same whether scrolled back or not; a size change moves the foot.[^cc-2-1-337-reference]
- `ui.key` is heard only by its exact name; `ui.*` and `*` do not hear it. It is not raised while the engine shows its own dialog, menu or search, nor for Ctrl+C, Ctrl+D, Ctrl+Z or pastes.[^cc-2-1-337-reference]
- `claude plugin validate` warns that a `ui.key` hook may take Enter in the prompt box unless its matcher leaves that key out with strings.[^cc-2-1-337-reference]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
