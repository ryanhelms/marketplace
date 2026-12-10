---
type: Pattern
title: "Pattern: replacing the compaction summary"
description: "A session.compact hook that prunes the transcript itself and answers its own messages instead of the engine's summary, falling back to next(e) on any doubt; used by Fast JEV Compaction and JEV Auto Compact."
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
  - id: community-fast-jev-compaction
    resource: https://github.com/tamaratran/fast-jev-compaction
  - id: community-jev-auto-compact
    resource: https://github.com/notque/vexjoy-agent
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: replacing the compaction summary

A `session.compact` hook can do the compaction itself. Instead of letting the engine write a summary, it returns `{ messages }`: the transcript it wants to keep. Fast JEV Compaction[^community-fast-jev-compaction] and JEV Auto Compact[^community-jev-auto-compact] use this to drop or shorten old tool calls and results while keeping the conversation's own words, with no summary at all.

## How it works

1. Hook `session.compact`. The event carries `messages`, the transcript in `$.session.messages()` shape, each with the engine's `handle`.[^cc-2-1-337-types]
2. Pass on at once for `trigger: "precompute"` and for a subagent's compaction (`e.agentId` set). JEV Auto Compact does both.
3. Decide what to keep. Both mods ask an outside scoring service, through `$.http.fetch`, how much each tool call and result is still worth.
4. Build the answer. A message kept unchanged is handed back as the same object, so its `handle` stays and the engine keeps it whole. A message that was shortened is rebuilt from `role`, `text` and tool blocks with no handle, so the engine reads it as new.[^cc-2-1-337-types]
5. Return `{ messages }`. If the saving is too small, the key is missing or the call fails, return `next(e)` so the engine's normal summary runs.

## How the two mods differ

- **Fast JEV Compaction** compares the reduction with a minimum ratio. Below it, it falls back to the built-in summary and says why in a toast and the log.[^community-fast-jev-compaction]
- **JEV Auto Compact** treats its own trigger differently. When the compaction was started by a plugin and pruning fails, it answers `{ skip: reason }`, so the conversation stays as it was rather than getting a summary nobody asked for. For a person's `/compact` or the engine's own threshold, it falls back to `next(e)`.[^community-jev-auto-compact]

## Limits

- The transcript is sent to an outside service. Mask credentials first: JEV Auto Compact ships a redaction module for this, and `$.session.redact` does the same for credentials.[^cc-2-1-337-types]
- `trigger` and `agentId` are pinned; changing them fails the hook.[^cc-2-1-337-types]
- Answering `{ messages }` means the engine records no `usage` for the compaction. Count the outside service's cost yourself.

## Builds on

- [$.session](/api/session.md): `messages`, `compact`, `redact`.
- [Auto-compact at a context threshold](/community/sessions/auto-compact-at-threshold.md) - how both mods start the compaction.

[^community-fast-jev-compaction]: Fast JEV Compaction, commit e3f262a7f4d4, `hooks/fast-jev.ts`.
[^community-jev-auto-compact]: JEV Auto Compact (vexjoy-agent), commit 14b74e13f167, `plugins/jev-auto-compact/hooks/jev-auto-compact.mjs` and `redact.mjs`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `session.compact`, `SessionCompactInput`, `SessionCompacted`, `$.session.redact`.
