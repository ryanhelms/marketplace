---
type: Pattern
title: "Pattern: compact and continue from a handoff"
description: "Gives the model a tool that queues a compaction for the end of its turn, then compacts with instructions naming a handoff file and submits a prompt to carry on; used by Turbo, with Compact Adviser's before-compact prompt as the reverse order."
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
  - id: community-turbo
    resource: https://github.com/tobihagemann/turbo
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: compact and continue from a handoff

The model often knows best when a task has reached a clean break. Turbo lets it say so. The model writes a handoff file, then calls a tool that asks the mod to compact once the turn ends. The mod compacts and sends a prompt that tells the model to carry on from the file.[^community-turbo]

## How it works

1. At `session.start`, register two tools with `$.tool.register`: one that reports how much of the context window is left, and one that queues the compaction. The second takes the handoff file's path.[^community-turbo]
2. In the queue tool's `tool.call` hook, refuse a subagent's call (`e.agentId` set) and check the path. Store it in a module variable. Answer the model: end the turn now.
3. At `turn.complete` for the main loop, take the stored path and clear it. Go on only when `e.reason` is `answer`, so an interrupted or failed turn does not compact.
4. Call `$.session.compact({ instructions })` with text that asks the summary to keep the handoff path.[^cc-2-1-337-types]
5. On `{ skip }` or a rejection, show a toast that tells the person to run `/compact` and reply "continue" themselves.
6. On success, schedule `$.prompt.submit` with `$.clock.after(0, ...)`, so the continue prompt goes after the current hook has returned.

Turbo has a matching tool for `/clear`: same queue, same end-of-turn step.

## The reverse order

Compact Adviser runs the other way round. When it decides to compact, it first submits a configured "before-compact" prompt (for example, "save your notes"), waits for that turn to end, and only then compacts. A timer abandons the plan if that turn runs past five minutes.[^community-compact-adviser]

## Limits

- `$.session.compact` rejects while a turn runs.[^cc-2-1-337-types] Queue the request and act at `turn.complete`.
- A module variable is lost on a hot reload. A reload between the tool call and the turn's end drops the queued compaction.
- The context-level tool answers for the main window only. A subagent gets a refusal, not a figure.

## Builds on

- [$.tool](/api/tool.md) and [$.prompt and $.turn](/api/prompt-and-turn.md).
- [$.session](/api/session.md): `usage`, `compact`.
- [Advising a compaction at a natural break](/community/sessions/compaction-adviser.md).

[^community-turbo]: Turbo, commit 5129df98dbda, `claude/hooks/register.ts`, `compact-tool.ts`, `context-tool.ts`, `clear-tool.ts`.
[^community-compact-adviser]: Compact Adviser, commit 26bbe42e8459, `packages/claude-mod/hooks/register.ts`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `$.session.compact`, `$.prompt.submit`, `turn.complete` reasons.
