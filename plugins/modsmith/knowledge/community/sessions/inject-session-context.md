---
type: Pattern
title: "Pattern: injecting standing context that survives compaction"
description: "Adds a mod's rules or notes to what the model reads through prompt.compose, prompt.context, prompt.submit context and agent.spawn prompts, and re-sends them after a compaction; used by Turbo, Textfold and Show Your Work."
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
  - id: community-textfold
    resource: https://github.com/chenxiachan/textfold
  - id: community-show-your-work
    resource: https://github.com/iamumeransari/claude-show-your-work
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: injecting standing context that survives compaction

Community mods use four places to tell the model something that should hold all session. Pick by how often the text changes and who must see it.

| Place | Use it for | Seen by | Mods |
| --- | --- | --- | --- |
| `prompt.compose` section | Rules that rarely change | Main loop, every request | Turbo, Textfold |
| `prompt.context` block | Notes that change now and then | Conversation's first message; again after a compaction | Turbo |
| `prompt.submit` `context` | A hint tied to the session's current state | The prompt it rides with | Show Your Work |
| `agent.spawn` prompt | The same rules for a subagent | That subagent | Turbo |

## System prompt sections

At `prompt.compose`, await `next(e)` and append `{ id, text, scope: "session" }` to `sections`.[^cc-2-1-337-types] Turbo reads its rules file once from the plugin root and caches it.[^community-turbo] Textfold adds a style rule that makes replies foldable, so the fold needs no model call later.[^community-textfold] Keep `session` sections after `shared` ones: a `shared` section after a `session` one skips the hook.[^cc-2-1-337-types]

## Context blocks

At `prompt.context`, await `next(e)` and append `{ name, text }` to `blocks`. The answer stands until `$.ui.invalidate("prompt.context")` or a re-read after a compaction or `/clear`.[^cc-2-1-337-types] Turbo puts the person's open items here, so they reach the model again after each compaction.[^community-turbo]

## Per-prompt context, sent only on change

At `prompt.submit`, pass `next({ ...e, context: [...(e.context ?? []), hint] })`.[^cc-2-1-337-types] Show Your Work works out a hint about what this terminal can show. It sends the hint only when it differs from the last one sent, skips slash commands, and clears its "last sent" value in a `session.compact` hook for the main loop, since the compaction may drop the old hint.[^community-show-your-work]

## Subagents

At `agent.spawn`, Turbo appends its rules to `e.prompt` and passes the event on. It skips forks, teammates, resumes and workflow agents, which already have the context or have their own.[^community-turbo]

## Limits

- `prompt.compose` is cached; a changed section waits for a new thread or a compaction.[^cc-2-1-337-types]
- Every added line costs tokens on every request. Keep the text short.
- Show Your Work notes that on Team and Enterprise logins `prompt.compose` may not reach mods, which is why it uses `prompt.submit` instead.[^community-show-your-work]

## Builds on

- [prompt.compose](/events/prompt-compose.md) and [prompt.submit](/events/prompt-submit.md).
- [$.agent](/api/agent.md) for `agent.spawn`.

[^community-turbo]: Turbo, commit 5129df98dbda, `claude/hooks/register.ts`, `rules.ts`, `open-items.tsx`.
[^community-textfold]: Textfold, commit 67f4c33e214a, `plugins/textfold/hooks/register.tsx`.
[^community-show-your-work]: Show Your Work, commit a4e2f55ce88f, `hooks/register.tsx`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `prompt.compose`, `prompt.context`, `PromptContextResult`, `PromptSubmitInput.context`, `agent.spawn`.
