---
type: Pattern
title: "Pattern: subagent cost attribution with agent.spawn"
description: "Records each subagent's id, parent and background flag at agent.spawn, then charges its turn.step usage to the answer that started it or to the session total; used by Claude Carbon, Savvy Progress (Claude Kit) and Claude Flightdeck."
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
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: community-claude-kit
    resource: https://github.com/JohnnyVizz/claude-kit
  - id: community-flightdeck
    resource: https://github.com/scasella/claude-flightdeck
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: subagent cost attribution with agent.spawn

A subagent's requests reach `turn.step` with its `agentId`. To say which answer those requests belong to, a mod records each subagent when it starts. Claude Carbon does this in the most detail[^community-claude-carbon]; Savvy Progress[^community-claude-kit] and Claude Flightdeck[^community-flightdeck] keep a card per subagent.

## How it works

1. At `turn.start` for the main loop, open a record for the answer, keyed by `e.turnId`.
2. Hook `agent.spawn`. Await `next(e)` first: the result carries the new `agentId`.[^cc-2-1-337-types]
3. Read the input:
   - `e.background` true, or a parent that is in the background: add the id to a "background" set. Its requests count in the session total only, since it can outlive the answer.
   - Otherwise map the id to the open answer's `turnId`. A child of a foreground subagent inherits its parent's answer through `e.parentAgentId`.
4. At `turn.step`, look up `e.agentId`. Charge the usage to the answer it maps to, or to the session total alone.
5. Watch `tool.call` for the `Agent` tool. Claude Carbon moves a subagent to the background set when its call ends with a status saying it was sent to the background (Ctrl+B).[^community-claude-carbon]

## How the mods differ

- **Claude Carbon** keeps the split between "this answer" and "this session", and shows a subagent's share under the answer only when it is large.[^community-claude-carbon]
- **Savvy Progress** keeps one card per subagent with model, context, tokens and cost. When a subagent ran no step it saw, it falls back to the usage on that subagent's `turn.complete`.[^community-claude-kit]
- **Claude Flightdeck** names cards by `e.name` or `e.subagentType` and marks tool calls made inside subagents.[^community-flightdeck]

## Limits

- An agent with no `agent.spawn` (the engine's own work, such as a compaction) has an `agentId` you never recorded. Decide where it counts; Claude Carbon charges it to the open answer but does not name it as a subagent.[^community-claude-carbon]
- A hook that fails here must not block the spawn. Give it `.catch(($, e, next) => next(e))`, as Claude Carbon does.
- For totals per agent without your own bookkeeping, `$.agent.list()` gives each agent's `usage` and `cost`.[^cc-2-1-337-types]

## Builds on

- [$.agent](/api/agent.md) and [Turn lifecycle](/events/turn-lifecycle.md).
- [Per-request token accounting](/community/sessions/per-request-token-accounting.md).

[^community-claude-carbon]: Claude Carbon, commit ffeb97f5b879, `hooks/mod/register.tsx`.
[^community-claude-kit]: Claude Kit, commit c871c153ead5, `plugins/savvy-progress/hooks/register.tsx`.
[^community-flightdeck]: Claude Flightdeck, commit 626cc0b46d41, `hooks/register.tsx`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `agent.spawn`, `AgentSpawnInput`, `AgentSpawnResult`, `$.agent.list`.
