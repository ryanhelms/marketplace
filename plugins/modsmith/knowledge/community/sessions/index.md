# Sessions

How community mods track and shape a session: usage and cost, compaction, the prompt cache, context they add, and what they keep or share between sessions.

## Compaction

- [Pattern: auto-compact at a context threshold](/community/sessions/auto-compact-at-threshold.md) - read the fill after each turn and compact past a set percent.
- [Pattern: replacing the compaction summary](/community/sessions/replace-compaction-summary.md) - a `session.compact` hook that keeps chosen messages instead of a summary.
- [Pattern: advising a compaction at a natural break](/community/sessions/compaction-adviser.md) - a judge picks the moment; hint or compact, with cooldowns.
- [Pattern: compact and continue from a handoff](/community/sessions/compact-and-continue.md) - the model queues a compaction, then the mod sends a continue prompt.

## Usage and cost

- [Pattern: usage figures pushed by session.measure](/community/sessions/usage-from-session-measure.md) - seed once, then update only what `e.changed` names.
- [Pattern: per-request token accounting from turn.step](/community/sessions/per-request-token-accounting.md) - add up each response's usage; prices are the fragile part.
- [Pattern: subagent cost attribution with agent.spawn](/community/sessions/subagent-cost-attribution.md) - charge a subagent's requests to the answer that started it.

## Prompt cache

- [Pattern: prompt-cache countdown](/community/sessions/prompt-cache-countdown.md) - show when the cache goes cold; prefer the engine's `promptCache`.
- [Pattern: keeping the prompt cache warm with a forked ping](/community/sessions/cache-keepalive-ping.md) - an opt-in, capped `$.model.fork` before expiry.

## Context the model reads

- [Pattern: injecting standing context that survives compaction](/community/sessions/inject-session-context.md) - system prompt sections, context blocks, per-prompt hints, subagent prompts.

## Keeping and sharing

- [Pattern: per-session records and capped logs in $.store](/community/sessions/session-keyed-store.md) - facts that survive reloads, keyed by session id.
- [Pattern: a board shared by every local session](/community/sessions/cross-session-board.md) - one status file per session in a shared folder.
- [Pattern: mirroring the transcript to other people](/community/sessions/mirror-transcript.md) - transcript rows for guests, with keys that match across machines.
