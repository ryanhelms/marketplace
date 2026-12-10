---
type: Reference
title: "$.command: register and run slash commands"
description: "How a mod adds a slash command with $.command.register, answers it from a command.run hook, and lists or runs commands."
tags: [mods, api, command, slash-command]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.333"]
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

# $.command: register and run slash commands

Use `$.command.register` to give the person a slash command, such as `/standup`. Register it in `session.start` and answer it from a `command.run` hook that returns `{ text }`.[^cc-2-1-337-examples]

## Methods

| Call | Returns |
| --- | --- |
| `register(spec: CommandSpec)` | `{ command, dispose }`: the registered name and a remover |
| `list()` | `CommandInfo[]`: built-in, plugin and MCP commands, in typeahead order |
| `run({ command, args? })` | the command's result, such as `{ text }`; raised as `command.run` |

[^cc-2-1-337-types]

## The spec

`CommandSpec` takes:

- `name`: without the slash; letters, digits, `_` and `-`, up to 64.
- `description`: the one line the typeahead and `/help` show.
- `argumentHint`: dim text after the name, such as `[file]`.
- `immediate: true`: runs at once when typed during a turn, instead of waiting.
- `aliases`: up to 8 other names.
- `isHidden`, `isTerminalOnly`, `isWorkspaceFree`: hide it from the menu, limit it to the terminal, or run it on this machine from a terminal attached to a cloud session.

[^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  await $.command.register({
    name: "standup",
    description: "Lists today's commits.",
    argumentHint: "[author]",
  })
  return next(e)
})
on("command.run", { command: "standup" }, async ($, e) => {
  const argv = ["git", "log", "--since=midnight", "--oneline"]
  if (e.args) argv.push(`--author=${e.args}`)
  const { stdout } = await $.process.run(argv)
  return { text: stdout || "No commits today." }
})
```

## Limits

- The command is listed in the typeahead from the next keystroke.[^cc-2-1-337-types]
- A built-in's name is refused. An alias another command holds refuses the whole registration.[^cc-2-1-337-types]
- Registering a name again replaces it. `dispose()` (2.1.333) removes it, unheard by hooks, and does nothing after a reload.[^claude-code-changelog]
- `run` queues the command until the session is idle. It rejects an unknown name, and rejects inside a hook that the turn or the session's start waits on.[^cc-2-1-337-types]

## Pitfalls

- A run that no hook answers prints that nothing answered it.[^cc-2-1-337-types]
- `command.run` carries `name` as registered whichever alias was typed, so match on that name.[^cc-2-1-337-reference]
- `claude plugin validate` reads names only from a literal at the call or a `const` in the same file. A computed name is listed as one it cannot read.[^cc-2-1-337-reference]
- An `immediate` command's hook may run while a turn streams; do not assume the transcript's state.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^cc-2-1-337-examples]: Claude Code 2.1.337 `examples/pane.tsx`.
[^claude-code-changelog]: Claude Code changelog.
