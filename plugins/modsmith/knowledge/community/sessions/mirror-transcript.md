---
type: Pattern
title: "Pattern: mirroring the transcript to other people"
description: "Turns the host session's messages, read as API blocks from $.session.messages and session.append, into compact rows that guests replay, keyed so reactions match across machines; used by Shared Session."
tags: [mods, community, sessions, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-shared-session
    resource: https://github.com/Paradigm-Study/claude-share
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: mirroring the transcript to other people

Shared Session lets guests follow, and take part in, a host's session from their own machines. The part that touches the session is a converter: it turns the host's transcript into small rows that are cheap to send and easy to replay.[^community-shared-session]

Only the mod's helper files were read here; its main hooks file was not in the files read. This page describes the parts those helpers show.

## How it works

1. Read the transcript as API messages. `$.session.messages({ as: "api" })` gives the messages with their content blocks intact; new rows arrive through `session.append` as the engine keeps them.[^cc-2-1-337-types]
2. Turn each message into rows: a user row (with who typed it), an assistant text row, a tool row (tool name, a short detail such as a diff head, the input when small), and a result row (error flag, pictures as file ids, a file change as diff hunks).[^community-shared-session]
3. Give each assistant reply a stable key: a hash of its text with runs of whitespace folded. The host and every guest compute the same key from the same text, so reactions and "seen by" marks line up without a shared id.[^community-shared-session]
4. Cap sizes before sending: a patch is cut to what the room carries, and long inputs are left out.

## Limits

- `$.session.messages` returns at most the newest 4,096 entries; use `last` or `after` to read only what is new.[^cc-2-1-337-types]
- The transcript leaves the machine. Mask credentials with `$.session.redact` before it goes, and tell the host what guests will see.[^cc-2-1-337-types]
- Guest actions on the host's machine need their own checks. Shared Session limits a guest's reads to the host's project; do not loosen that kind of check.[^community-shared-session]

## Builds on

- [$.session](/api/session.md): `messages`, `append`, `redact`.
- [Kept with the transcript](/state/kept-with-transcript.md).

[^community-shared-session]: Shared Session (claude-share), commit 9d88f996ac42, `plugin/hooks/rows.ts`, `room.ts`, `paths.ts`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `$.session.messages`, `session.append`, `$.session.redact`.
