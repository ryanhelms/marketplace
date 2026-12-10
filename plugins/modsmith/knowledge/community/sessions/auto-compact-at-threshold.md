---
type: Pattern
title: "Pattern: auto-compact at a context threshold"
description: "Checks the context fill after each main turn and calls $.session.compact once it passes a set percent, with a re-entry guard; used by Fast JEV Compaction and JEV Auto Compact."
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
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: auto-compact at a context threshold

A mod can compact the conversation earlier than Claude Code would on its own. After each main turn it reads how full the context window is. Once the fill passes a set percent, it calls `$.session.compact()`. Fast JEV Compaction[^community-fast-jev-compaction] and JEV Auto Compact[^community-jev-auto-compact] both do this, at 60% by default.

## How it works

1. Hook `turn.complete`. Return `next(e)` at once when `e.agentId` is set: a subagent's turn is not the main window.
2. Read `(await $.session.usage()).context.percent`. The plain call costs nothing.[^cc-2-1-337-types]
3. Below the threshold, or with no reading yet, pass the event on.
4. At or above it, set a module flag (`compacting`), call `$.session.compact()`, and clear the flag in `finally`.
5. Catch every error and log it. A failed compaction must never break the turn.

A sketch built from the types alone:

```ts
on("turn.complete", async ($, e, next) => {
  if (e.agentId || busy) return next(e)
  const { context } = await $.session.usage()
  if ((context.percent ?? 0) >= 60) { busy = true; await $.session.compact().catch(() => {}).finally(() => (busy = false)) }
  return next(e)
})
```

## How the two mods differ

- **Fast JEV Compaction** keeps it minimal: one flag, one threshold from the plugin's options, one log line when it skips.[^community-fast-jev-compaction]
- **JEV Auto Compact** adds a back-off. When its own compaction answers `{ skip }` (nothing worth pruning), it remembers the message count and fill at that moment. It asks again only after the transcript has grown by a set number of messages or the fill has risen by a set number of points. It also logs each turn's fill and cost to a capped list in `$.store`, so a script can study the effect later.[^community-jev-auto-compact]

## Limits

- `$.session.compact()` rejects while a turn runs; the types say it works "between turns".[^cc-2-1-337-types] Both mods call it from `turn.complete` and catch a rejection.
- Every compaction rewrites the prompt cache, so the next request pays for a cold prefix. JEV Auto Compact's comments warn against compacting every turn for this reason. Pick a threshold that fires rarely.
- The mod's own `session.compact` hook does not hear a compaction the same mod started (Compact Adviser notes this[^community-compact-adviser]); reset any counters in the calling code.

## Builds on

- [$.session](/api/session.md): `usage()` and `compact()`.
- [Turn lifecycle](/events/turn-lifecycle.md): `turn.complete` and `e.agentId`.
- [Replacing the compaction summary](/community/sessions/replace-compaction-summary.md) - what both mods do once the compaction runs.

[^community-fast-jev-compaction]: Fast JEV Compaction, commit e3f262a7f4d4, `hooks/fast-jev.ts`.
[^community-jev-auto-compact]: JEV Auto Compact (vexjoy-agent), commit 14b74e13f167, `plugins/jev-auto-compact/hooks/jev-auto-compact.mjs`.
[^community-compact-adviser]: Compact Adviser, commit 26bbe42e8459, `packages/claude-mod/hooks/register.ts`, header comment.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `$.session.usage`, `$.session.compact`, `turn.complete`.
