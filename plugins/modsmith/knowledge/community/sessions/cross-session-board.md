---
type: Pattern
title: "Pattern: a board shared by every local session"
description: "Each session writes a small status file named by its session or account id into one shared folder and reads the others' to show a board of all open sessions; used by Habblaud and the Cache Keeper, Goal Meter and Collision Guard mods in Nate Herk's pack."
tags: [mods, community, sessions, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: fragile
verified_on: "2.1.337"
sources:
  - id: community-habblaud
    resource: https://github.com/marmottajr/habblaud
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: community-jev-auto-compact
    resource: https://github.com/notque/vexjoy-agent
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a board shared by every local session

People often run several Claude Code sessions at once. To let each one see the others, these mods use a shared folder. Each session writes one small file about itself, and reads the other files to draw a board. Habblaud[^community-habblaud] and three mods in Nate Herk's pack[^community-claude-code-mods-nateherkai] work this way.

## How it works

1. Pick a folder outside the project, the same for every session.
2. Name the file by something unique: the session id from `$.session.id()`, or an account id.
3. Write it when something changes (`session.measure`, `turn.complete`, a tool call), and once more at `session.end` with an "ended" mark.
4. To draw the board, `$.fs.list` the folder and read each file. Drop files that are old or marked ended.
5. Never let a write or read error reach the hook: catch it and draw what you have.

## What the mods share

- **Habblaud** writes the account's plan windows, one file per account, for a local dashboard server. It then asks that server, every five seconds, which other sessions wait on the person, and shows them in the status line.[^community-habblaud]
- **Cache Keeper** shows every local session's cache countdown on `/board`.[^community-claude-code-mods-nateherkai]
- **Goal Meter** writes each chat's goal and task progress, so `/goals` lists every chat's goal.[^community-claude-code-mods-nateherkai]
- **Collision Guard** writes the files each chat changed. Before an edit, it reads the others' lists and, when another chat changed the same file recently, asks the person whether to go on.[^community-claude-code-mods-nateherkai]

## Why it is fragile

The folders are paths the mods chose under the home directory, not places the engine documents. Whether `$.fs.write` may write there depends on the sandbox: JEV Auto Compact reports that a home-folder write was refused and moved its log into `$.store` for that reason.[^community-jev-auto-compact] And `$.fs.write` is not atomic against another session's write; a reader can find a half-written file.[^cc-2-1-337-types]

## A sturdier choice

For sessions of the same mod, `$.store` is already one file shared by every session. Give each session its own key, and use `{ ifVersion }` on `set` when two sessions may write the same key.[^cc-2-1-337-types] To send a message to another session rather than share a status, use `$.session.send({ to: { sessionId }, text })`.[^cc-2-1-337-types]

## Builds on

- [$.store across sessions](/state/store.md) and [$.fs](/api/fs.md).
- [$.session](/api/session.md): `id`, `send`.

[^community-habblaud]: Habblaud, commit 17d4cf151140, `mod/habblaud/hooks/register.ts`.
[^community-claude-code-mods-nateherkai]: Claude Code Mods Pack (Nate Herk), commit 33a936f2ec6b, `cache-keeper/`, `goal-meter/` and `collision-guard/hooks/register.mjs`.
[^community-jev-auto-compact]: JEV Auto Compact (vexjoy-agent), commit 14b74e13f167, `plugins/jev-auto-compact/hooks/jev-auto-compact.mjs`, evidence comment.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `$.fs.write`, `$.store.set` with `ifVersion`, `$.session.send`.
