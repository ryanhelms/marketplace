---
type: Pattern
title: "Pattern: per-request token accounting from turn.step"
description: "Wraps turn.step, reads the usage of each model response after yield* next(e), and adds it to running totals priced from a table the mod ships; used by Claude Carbon, Savvy Progress (Claude Kit) and Cache Tax."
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
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: community-claude-kit
    resource: https://github.com/JohnnyVizz/claude-kit
  - id: community-cache-tax
    resource: https://github.com/karanb192/cache-tax
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: per-request token accounting from turn.step

`turn.step` wraps one model request. After `yield* next(e)` the hook holds the response, and its `usage` field says what the request cost in tokens and which model answered.[^cc-2-1-337-types] Mods that want a figure per request, per answer or per subagent add these up themselves. Claude Carbon turns them into grams of CO2 and dollars[^community-claude-carbon]; Savvy Progress (in Claude Kit) shows tokens and cost per subagent[^community-claude-kit]; Cache Tax measures what each cache rewrite cost[^community-cache-tax].

## How it works

1. Hook `turn.step` as a generator. Let the response stream through with `const r = yield* next(e)`, then `return r`.
2. Read `r.usage`. It is null when no response arrived. Otherwise it holds `input_tokens`, `output_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, and `model`.[^cc-2-1-337-types]
3. Add the four counts to totals. Use `e.agentId` to tell the main loop from a subagent.
4. Wrap the counting in `try`/`catch`. A failed count must never touch the response.

```ts
on("turn.step", async function* ($, e, next) {
  const r = yield* next(e)
  try { if (r.usage) add(e.agentId, r.usage) } catch {}
  return r
})
```

## Why it is fragile

The token counts come from the engine, but the dollar figures do not. All three mods price tokens from a table of model prices written into the mod (Claude Carbon reads a `prices.json` it ships; Savvy Progress and Cache Tax keep the table in code).[^community-claude-carbon][^community-claude-kit][^community-cache-tax] A new model or a price change makes them wrong until the mod updates.

Prefer the engine's own figures where they fit:

- `$.session.usage().cost.usd` is the session total, as `/cost` has it, every mod's `$.model` calls included.[^cc-2-1-337-types]
- `$.agent.list()` gives each agent's own `usage` and `cost`, counted once per request.[^cc-2-1-337-types]

Compute your own only when you need a split the engine does not give, such as per answer.

## Limits

- `turn.step` hears subagents' requests too. Decide whether each counts toward the answer that is open, or only the session total (see [subagent cost attribution](/community/sessions/subagent-cost-attribution.md)).
- A compaction's own request is not a `turn.step`; its usage arrives on the `session.compact` result.[^cc-2-1-337-types]
- Totals in module variables are lost on reload. Keep them in `$.state` for the session or `$.store` across sessions.

## Builds on

- [Turn lifecycle](/events/turn-lifecycle.md): `turn.step` and streaming.
- [$.agent](/api/agent.md) and [$.session](/api/session.md).

[^community-claude-carbon]: Claude Carbon, commit ffeb97f5b879, `hooks/mod/register.tsx` and `hooks/mod/lib/cost.ts`.
[^community-claude-kit]: Claude Kit, commit c871c153ead5, `plugins/savvy-progress/hooks/register.tsx`.
[^community-cache-tax]: Cache Tax, commit e9446e02127e, `hooks/register.ts`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `turn.step`, `TurnStepResult`, `TurnUsage`, `SessionUsage.cost`, `$.agent.list` usage and cost, `SessionCompacted.usage`.
