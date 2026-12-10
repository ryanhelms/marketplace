---
type: Pattern
title: "Pattern: hold a risky call until the person answers"
description: "A tool.call hook that pauses a risky edit or shell command, asks the person in a question dialog or a pane, and refuses the call when nobody can answer, as blast-radius and collision-guard do."
tags: [mods, community, integration, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-claude-code-mods
    resource: https://github.com/hamzafer/claude-code-mods
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: hold a risky call until the person answers

Some guards do not decide alone. They stop a call that looks risky, show the person what it would do, and wait. The person's answer decides whether the call runs. This adds a check on top of Claude Code's own permission rules; it never replaces them.

## How it works

1. Hook `tool.call` for the tools that matter, such as `Bash` or `Edit` and `Write`.
2. Test the input. Most calls pass straight to `next(e)`.
3. For a risky one, first check `$.session.surfaces()`. An empty list means nothing draws the session (a `claude -p` run), so nobody can answer. Refuse with a reason that tells the model to ask the person.[^cc-2-1-337-types]
4. Otherwise ask. `$.ui.ask(question, labels)` shows the engine's own question dialog, with 2 to 4 option labels, and resolves with the choice.[^cc-2-1-337-types] A pane with buttons works too, but then your hook must wait for the press itself.
5. On "go ahead", return `next(e)`. On "cancel", return `{ deny }` that says the person declined.

```ts
on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
  if (!/\brm\s+-rf\b/.test(e.command)) return next(e)
  if ((await $.session.surfaces()).length === 0) return { deny: 'No one can confirm this here.' }
  const a = await $.ui.ask(`Run ${e.command.slice(0, 60)}?`, ['Run', 'Cancel']).catch(() => 'Cancel')
  return a === 'Run' ? next(e) : { deny: 'The person cancelled this command.' }
})
```

`$.ui.ask` resolves to the chosen label, or to free text typed under "Other", so compare it exactly. It rejects when the person dismisses it, and in a `-p` run.[^cc-2-1-337-types]

## How the mods differ

- **blast-radius** (in hamzafer/claude-code-mods) classifies shell commands that delete or overwrite, measures what they would touch, and holds the command in a pane with Proceed and Cancel buttons. It holds one command at a time, ends the wait when `next.signal` aborts, and cancels after a timeout the person can set (0 waits for ever).[^community-claude-code-mods]
- **collision-guard** (in nateherkai/claude-code-mods) guards `Edit`, `Write` and `NotebookEdit`. Each session keeps a small ledger of files it changed under its own data folder, and reads the other sessions' ledgers before an edit. When another open chat changed the same file recently, it asks through `$.ui.ask` whether to proceed, move to a worktree, or cancel. `/guard on|off|window` changes its settings.[^community-claude-code-mods-nateherkai]

## Limits

- A held call keeps the turn waiting. Give the wait an end: a timeout, or `next.signal`.
- Keep the question short and concrete; the person reads it mid-task.
- Count on a refusal, not a silent pass, when the guard fails. Add `.catch` that answers `{ deny }` if `next` was not called.[^cc-2-1-337-types]

## Builds on

- [tool.call](/events/tool-call.md)
- [$.ui open, close, ask](/api/ui-panes.md)
- [Answering an event](/events/answering.md)

[^community-claude-code-mods]: hamzafer/claude-code-mods at 22f830d2, `mods/blast-radius/hooks/register.tsx`, read 2026-12-09.
[^community-claude-code-mods-nateherkai]: nateherkai/claude-code-mods at 33a936f2, `collision-guard/hooks/register.mjs`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `tool.call`, `ui.ask`, `session.surfaces`.
