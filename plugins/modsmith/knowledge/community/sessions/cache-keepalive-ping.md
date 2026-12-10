---
type: Pattern
title: "Pattern: keeping the prompt cache warm with a forked ping"
description: "During a pause, sends a tiny $.model.fork request just before the prompt cache expires so it stays warm, checks the reply's cache counts, and stops on a miss or a quota; used by Cache Tax, TokenDoctor and Cache Keeper."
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
  - id: community-cache-tax
    resource: https://github.com/karanb192/cache-tax
  - id: community-tokendoctor
    resource: https://github.com/localixai/tokendoctor
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: keeping the prompt cache warm with a forked ping

A cache read restarts the cache's lifetime and costs a fraction of a full rewrite. So, during a long pause, a mod can send one tiny request just before the cache expires and keep a large context warm. Cache Tax (`/keepwarm`)[^community-cache-tax], TokenDoctor's keepalive[^community-tokendoctor] and Cache Keeper[^community-claude-code-mods-nateherkai] all do this, and all keep it opt-in.

## How it works

1. Track the last main-loop request time and the cache size from `turn.step` usage.
2. When a pause starts, set a timer for shortly before expiry.
3. When it fires, check every guard: the feature is on, no turn is running, no ping is already out, the cache is big enough to be worth it, and the hourly and daily ping caps are not reached.
4. Call `$.model.fork({ prompt })` with a prompt that asks for a one-word reply. A fork reuses the conversation's prefix, so it reads the same cache.[^cc-2-1-337-types]
5. Read the reply's usage. Warm means `cache_read_input_tokens` is large and `cache_creation_input_tokens` is small. If the ping had to write the cache again, the cache was already gone: stop and say so.
6. Log each ping (time, tokens, warm or not) in `$.store`, and re-arm for the next expiry.
7. A new prompt from the person, `session.end` or a compaction ends the pause.

## How the mods differ

- **Cache Tax** keeps the last five warm receipts with their dollar cost and shows them in `/cache-tax`.[^community-cache-tax]
- **TokenDoctor** pings only a one-hour cache, and refuses when the plan's five-hour or seven-day window is high, read from `$.session.usage().rateLimits`.[^community-tokendoctor]
- **Cache Keeper** pairs the ping with a check before sending to a cold cache, and with a handoff note written to disk.[^community-claude-code-mods-nateherkai]

## Why it is fragile

It depends on the API's cache lifetime and pricing, which the types do not promise, and Cache Tax prices pings from a table in its code.[^community-cache-tax] Each ping is a billed request: `$.model` calls count in the session's cost.[^cc-2-1-337-types] Keep it off by default and cap it.

Use `$.session.usage().promptCache.expiresAt` to time the ping and `isWarm` to check it, rather than your own clock.[^cc-2-1-337-types]

## Builds on

- [$.model](/api/model.md): `fork`.
- [Prompt-cache countdown](/community/sessions/prompt-cache-countdown.md).

[^community-cache-tax]: Cache Tax, commit e9446e02127e, `hooks/register.ts`.
[^community-tokendoctor]: TokenDoctor, commit 1546fbe32a8b, `plugins/tokendoctor/hooks/keepalive.ts`.
[^community-claude-code-mods-nateherkai]: Claude Code Mods Pack (Nate Herk), commit 33a936f2ec6b, `cache-keeper/hooks/register.mjs`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `$.model.fork`, `SessionCost`, `SessionPromptCache`.
