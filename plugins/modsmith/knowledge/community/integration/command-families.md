---
type: Pattern
title: "Pattern: one slash command with sub-words, and running other commands"
description: "One registered slash command whose argument picks an action (on, off, status), plus $.command.run to trigger built-in commands such as /clear or /compact, as recording-mode, collision-guard, terminal-browser, turbo, token-optimizer, filetree and habblaud do."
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
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-turbo
    resource: https://github.com/tobihagemann/turbo
  - id: community-token-optimizer
    resource: https://github.com/alexgreensh/token-optimizer
  - id: community-filetree
    resource: https://github.com/data-goblin/claude-code-filetree
  - id: community-habblaud
    resource: https://github.com/marmottajr/habblaud
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: one slash command with sub-words, and running other commands

Most community mods give the person one command, not many. The first word of the argument picks the action. Mods also run other commands, built-in ones included, with `$.command.run`.

## A command family

1. Register one name in `session.start` with `$.command.register`. Give it an `argumentHint` that lists the words, such as `[on|off|status]`.[^cc-2-1-337-types]
2. In the `command.run` hook, split `e.args` on spaces and lower-case the first word.
3. Branch on it. Make the empty argument useful: show the status, or toggle.
4. Return `{ text }` that says what changed and for which sessions.

```ts
on('command.run', { command: 'guard' }, async ($, e) => {
  const word = e.args.trim().split(/\s+/)[0]?.toLowerCase()
  if (word === 'on' || word === 'off') { await $.store.set('on', word === 'on'); return { text: `Guard ${word}` } }
  return { text: `Guard is ${(await $.store.get('on')) === false ? 'off' : 'on'}` }
})
```

## Running another command

`$.command.run({ command, args })` queues a command until the session is idle, then runs it as if typed.[^cc-2-1-337-types] Community mods use it to:

- start a fresh session with `/clear` after saving a handoff (turbo, token-optimizer, nateherkai's cache-keeper);[^community-turbo][^community-token-optimizer][^community-claude-code-mods-nateherkai]
- compact with `/compact` (token-optimizer);[^community-token-optimizer]
- change folder with `/cd`, after checking `$.command.list()` that this build has it (filetree);[^community-filetree]
- run a slash command the person sent from the mod's own web page, because submitting it as a prompt would not run it (habblaud).[^community-habblaud]

## How the mods differ

- **recording-mode** answers two names in one hook by matching a list, and takes `strict`, `off` and `config` as words.[^community-claude-code-mods-nateherkai]
- **collision-guard** takes `on`, `off` and `window <minutes>`, keeps the choice in `$.store` so new sessions follow it, and shows the status for any other word.[^community-claude-code-mods-nateherkai]
- **terminal-browser** registers `/browser [url]` as `immediate`, only in a terminal session. With no argument it closes an open browser; `close` closes it too.[^community-terminal-browser]

## Limits

- `run` rejects an unknown name. Check `$.command.list()` first for a command that may not exist in every build.[^cc-2-1-337-types]
- `run` rejects inside a hook that the turn or the session's start waits on, and a tool's answer is such a hook. Call it from a command hook, a timer, or work you start without awaiting it. turbo's tools only queue the request and run the command after the hook has returned.[^cc-2-1-337-types][^community-turbo]
- `/clear` ends the conversation the person sees. Run it only from an action the person asked for.
- An `immediate` command can run during a turn. Do not assume the transcript is settled.[^cc-2-1-337-types]

## Builds on

- [$.command](/api/command.md)
- [command.run and slash commands](/events/command-run.md)

[^community-claude-code-mods-nateherkai]: nateherkai/claude-code-mods at 33a936f2, `recording-mode/hooks/register.mjs`, `collision-guard/hooks/register.mjs`, `cache-keeper/hooks/register.mjs`, read 2026-12-09.
[^community-terminal-browser]: terminal-browser at 866db6bf, `claude-code-plugin/hooks/register.tsx`, read 2026-12-09.
[^community-turbo]: turbo at 5129df98, `claude/hooks/clear-tool.ts`, read 2026-12-09.
[^community-token-optimizer]: token-optimizer at 21c31fe1, `desktop/token-optimizer-desktop/hooks/register.tsx`, read 2026-12-09.
[^community-filetree]: filetree at d7f49f9f, `hooks/jump.ts`, read 2026-12-09.
[^community-habblaud]: habblaud at 17d4cf15, `mod/habblaud-mensagens/hooks/register.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `command.register`, `command.run`, `command.list`, `CommandSpec`.
