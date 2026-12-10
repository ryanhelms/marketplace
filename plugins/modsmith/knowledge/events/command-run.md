---
type: Reference
title: "command.run and slash commands"
description: "How a mod adds a slash command with $.command.register and answers it in command.run, and how a hook rewrites, replaces or guards any other command."
tags: [mods, events, commands, gating]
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
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# command.run and slash commands

A mod's slash command has two halves: `$.command.register({ name, description })` in `session.start`, and a `command.run` hook that answers it with `{ text }`[^cc-2-1-337-skill]. The same event also lets a hook rewrite or replace any other command as it runs.

## Registering

`$.command.register` takes a `CommandSpec`[^cc-2-1-337-types]:

| Field | Meaning |
| --- | --- |
| `name` | Without the slash; letters, digits, `_`, `-`, up to 64 |
| `description` | The line the typeahead and `/help` show |
| `argumentHint` | Dim hint after the name, such as `[name]` |
| `immediate` | Run at once even while a turn is in flight |
| `aliases` | Up to 8 other names; the hook still gets `name` |
| `isHidden` | Keep it out of the typeahead and `/help` |
| `isTerminalOnly` | Needs a person at this terminal; not listed elsewhere |
| `isWorkspaceFree` | Runs locally when a terminal is attached to a cloud session |

An alias another command already holds refuses the whole registration[^cc-2-1-337-types].

## command.run

Fires just before a slash command runs, whether the person typed `/name args` or a plugin called `$.command.run`[^cc-2-1-337-types].

**Input**: `command` (the name without slash, aliases resolved; the matcher key; a rewrite is refused), `args` (everything after the name), `origin` (the person, the SDK, a plugin) and `presentation` (pinned)[^cc-2-1-337-types].

**Result**: `{ text?, context?, isTextDisplayOnly?, exitCode? }`[^cc-2-1-337-types].

- `text`: the output as a transcript line.
- `context`: hidden notes the model reads after the output.
- `isTextDisplayOnly`: the text is for the person alone and goes in no request.
- `exitCode`: 0 to 255, the exit code when the command was a whole `claude -p` prompt.

A command you registered has no engine behaviour beneath it, so your hook answers without `next`:

```ts
on('command.run', { command: 'notes' }, async ($, e) => {
  await $.ui.open({ id: 'notes', title: 'Notes' })
  return { text: e.args ? `Notes for ${e.args}` : 'Notes opened.' }
})
```

The bundled pane example pairs a registration with exactly this kind of hook[^cc-2-1-337-examples].

For any other command, rewrite `args` with `next({ ...e, args })`, or return `{ text }` without `next` to answer in its place. A `{ text }` after `next` replaces printed output, not a panel or prompt the command opened[^cc-2-1-337-types].

`command.describe` fires once per command as the engine lists it, and resolves to `{ description, argumentHint, isHidden }` for a hook to change[^cc-2-1-337-types].

## Gating

`command.run` is a gating site. If a guard fails, the engine skips it and runs the command anyway. Give it a `.catch` that answers `{ text }` when `next.called` is false[^cc-2-1-337-types].

`claude plugin validate` does not list a hook as a gate when it only answers its own command: its matcher names a command the module registers by a literal name, and neither the hook nor its `.catch` reads `next`. It prints `answers its own command:` instead[^cc-2-1-337-reference].

## Pitfalls

- With `immediate`, the hook may run while a turn streams; do not assume the transcript's state[^cc-2-1-337-types].
- A hook with no matcher, or one that reads `next`, is listed as a gate like any other[^cc-2-1-337-reference].
- To mask a command's arguments before the model sees them, do it here, not at `prompt.submit`[^cc-2-1-337-types].

Related: [session.start](/events/session-start.md), [prompt.submit](/events/prompt-submit.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
