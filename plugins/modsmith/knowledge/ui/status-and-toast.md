---
type: Reference
title: "Status line and toasts"
description: "How $.ui.status pins one line per plugin, how $.ui.toast shows a short message or a keyed line on the notification bar, and how the StatusLine render site differs from both."
tags: [mods, ui, status, toast, StatusLine]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.295", "2.1.333", "2.1.335"]
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Status line and toasts

Three different things show short text. Pick by how long it should stay.[^cc-2-1-337-skill]

| Want | Use |
| --- | --- |
| a line that stays until you change it | `$.ui.status(text)` |
| a message for a few seconds | `$.ui.toast(text)` |
| to reshape the terminal's status line itself | a `ui.render` hook on `StatusLine` |

## `$.ui.status`

Pins one line per plugin under the prompt, beside the engine's own notices. The next call replaces it, and `undefined` clears it. Call it from any hook.[^cc-2-1-337-types] The bundled `tool-call.ts` sets it when a Bash command fails and clears it on the next success.[^cc-2-1-337-examples]

```ts
$.ui.status(pending > 0 ? `lint: ${pending} files queued` : undefined)
```

## `$.ui.toast`

Shows text for about four seconds under your plugin's name, in a stack at the top right of the transcript. A click removes it, and hovering holds it. Options:[^cc-2-1-337-types]

- `timeoutMs`: how long it stays.
- `place: 'bar'`: a line on the notification bar instead. It waits its turn, displaces nothing, and draws no plugin name, so say whose it is in the words.
- `key`: with `place: 'bar'`, names the line so the same key replaces it. `$.ui.toast(undefined, { place: 'bar', key })` removes it.
- `priority`: `low` or `medium` (the default), with `place: 'bar'`.

```ts
$.ui.toast(`deploy-watch: ${env} is rolling out`, { place: 'bar', key: `deploy-${env}` })
```

A toast replaces only its own plugin's toast. While a pane opened with `holdToasts` shows, every toast waits.[^cc-2-1-337-reference]

## The `StatusLine` render site

On the terminal, the line under the prompt is the `StatusLine` component. It is asked whether or not the person set a `statusLine` command. A hook can change `e.props.text`, return an empty `Box` to hide the line, or place `Box`, `Text` and `Link` around `await next(e)`. Output is trimmed to `e.props.maxRows`. It never takes the keys.[^cc-2-1-337-types] Where `e.props.isManaged` is true, the organization's line draws above yours.[^cc-2-1-337-reference] Theme colors on the terminal belong here, since themes do not draw there: see [Setting a theme](/look/theme-set.md).

## Pitfalls

- `key` or `priority` without `place: 'bar'` is refused.[^cc-2-1-337-reference]
- The terminal draws the first 2,000 characters of a status or toast; a remote surface draws 10,000.
- `claude plugin validate` warns of a mod that "may draw a footer line with no plugin name" when it uses `place` or hooks `ui.toast`.
- `place`, `key` and `priority` arrived in 2.1.333. Organization mods' toasts go first since 2.1.295. A toast pushed a warning off the bar outside fullscreen until 2.1.335.[^claude-code-changelog]

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md, "From the ask to the shape".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.status`, `ui.toast`, `RenderPropsOf['StatusLine']`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^cc-2-1-337-examples]: Claude Code 2.1.337, examples/tool-call.ts.
[^claude-code-changelog]: Claude Code changelog, 2.1.295, 2.1.333 and 2.1.335.
