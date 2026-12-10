---
type: Reference
title: "prompt.submit"
description: "The prompt.submit event: what a submitted prompt carries, how a hook rewrites it, attaches hidden context or drops it, and how a guard on it fails."
tags: [mods, events, prompt, gating]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.290", "2.1.318"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# prompt.submit

`prompt.submit` fires when a prompt is submitted, before its turn starts. Use it to change or react to what the person sends[^cc-2-1-337-skill]. `next(e)` runs the hooks beneath and the UserPromptSubmit settings hooks, then the prompt enters[^cc-2-1-337-types].

## Input

| Field | Meaning |
| --- | --- |
| `text` | The prompt as typed, pastes expanded |
| `command` | Set by the engine when the line runs a slash command; pinned |
| `isMeta` | True on a prompt the person does not see as typed; pinned |
| `attachments` | Present only when images or other items came with it |
| `context` | Hidden blocks the model reads after the prompt; absent as raised |
| `turnId` | The running turn, when typed over one or delivered into it |
| `wait` | True when the person asked the prompt to wait its turn |
| `origin` | Where it came from (the person's Enter, a peer, a plugin); no hook may set it |

## Result

`next(e)` resolves once the prompt has entered and its turn started, or it was queued. It does not wait for the turn to end; that is `turn.complete`[^cc-2-1-337-types]. The result is one of:

- `{ text, context?, origin? }`: the prompt that entered.
- `{ drop: reason }`: it did not enter. A hook's reason is shown to the person.

## The moves

- **Rewrite**: `next({ ...e, text })`. The message on screen follows the rewrite[^cc-2-1-337-types].
- **Attach hidden context**: add to `context` on the way down. Context put on the result *after* `next` resolved is not attached[^cc-2-1-337-types].
- **Drop**: return `{ drop: reason }` without `next`. Answering without `next` enters nothing.
- **React**: note the time, reset counters, then `return next(e)`. The bundled band example starts a turn timer here[^cc-2-1-337-examples].

```ts
on('prompt.submit', ($, e, next) =>
  next({ ...e, context: [...(e.context ?? []), 'Answer in British English.'] }),
)
```

## Gating

A broken plugin never blocks a prompt: a guard that fails lets it through. Give a guard a `.catch` that answers `{ drop }` when `next.called` is false[^cc-2-1-337-types].

## Pitfalls

- A drop after `next(e)` was answered fails the hook; since 2.1.290 it is reported by name instead of ignored[^claude-code-changelog][^cc-2-1-337-types].
- When `command` is set, a rewrite of `text` is not applied and the person is told. Mask a command's arguments at `command.run` and a skill's body at `skill.prompt` instead[^cc-2-1-337-types].
- Since 2.1.318, context attached here stays in the person's turn instead of going out as a system message[^claude-code-changelog].
- Each context entry over 100,000 characters (200,000 together) reaches the model as a head and a path[^cc-2-1-337-types].

Related: [command.run](/events/command-run.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
