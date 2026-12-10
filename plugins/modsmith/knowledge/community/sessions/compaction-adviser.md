---
type: Pattern
title: "Pattern: advising a compaction at a natural break"
description: "After each turn, a judge decides whether the work reached a checkpoint; the mod then hints /compact or compacts itself, with cooldowns kept per session in $.store; used by Compact Adviser."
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
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: advising a compaction at a natural break

A fixed threshold compacts in the middle of a task. Compact Adviser instead asks, after each turn, whether the work has reached a natural break, such as a finished step or a recorded plan. Only then does it suggest `/compact`, or compact on its own when the person chose that mode.[^community-compact-adviser]

## How it works

1. At `turn.complete`, read the context size from `$.session.usage()`. When the breakdown says auto-compact is on, measure against its threshold; otherwise against the window.[^cc-2-1-337-types]
2. Skip the judgment when the context is below a minimum token count, when a cooldown holds, or when no key for the judge is set.
3. Send a bounded slice of the recent transcript to a judge (an outside model service, through `$.http.fetch`). It answers whether this is a good point to compact.
4. Act by mode:
   - `hint`: show a notice that says to run `/compact`.
   - `auto`: optionally submit a "before-compact" prompt first and wait for its turn to end, then call `$.session.compact({ instructions })` with text that asks the summary to keep pending tasks, files and the next step.
   - `off`: do nothing.
5. On a failed or vetoed compaction (`{ skip }` or a rejection), set a one-minute retry time and leave Claude Code in control.

## State that survives reloads

Saving a setting with `$.config.set` reloads the module, so module variables are lost. Compact Adviser keeps every cooldown fact in `$.store` under a key made from the session id, and trims keys of old sessions.[^community-compact-adviser] A `session.compact` hook resets the record after any compaction the person or the engine started.

## Limits

- Its own `$.session.compact` call does not reach its own `session.compact` hook, so the caller resets the counters itself.[^community-compact-adviser]
- `$.prompt.submit` will not run text that starts with `/`. A before-compact value that is a slash command goes through `$.command.run` instead.[^community-compact-adviser]
- A toast can be dropped when another arrives within seconds; the mod uses `$.ui.status` for the "compacting" line for this reason.
- The judge sees part of the transcript. Tell the person, and use `$.session.redact` on it.[^cc-2-1-337-types]

## Builds on

- [$.session](/api/session.md) and [$.store across sessions](/state/store.md).
- [Turn lifecycle](/events/turn-lifecycle.md).
- [Compact and continue from a handoff](/community/sessions/compact-and-continue.md) - the "before-compact prompt" idea, driven by the model.

[^community-compact-adviser]: Compact Adviser, commit 26bbe42e8459, `packages/claude-mod/hooks/register.ts`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `$.session.usage`, `SessionContextBreakdown`, `$.session.compact`, `$.session.redact`.
