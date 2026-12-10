---
type: Pattern
title: "Pattern: hear classic hook events from a mod"
description: "Hooking classic.<Event> to catch moments the engine events do not mark, such as /clear and /resume, add context to a prompt, or time tool calls and subagents, as work-mode, nateherkai's cache-keeper, codex-attachment-manager and my-claude-code-mods do."
tags: [mods, community, integration, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-work-mode
    resource: https://github.com/danyuchn/claude-work-mode
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: community-codex-attachment-manager
    resource: https://github.com/chipfighter/context-attachment-manager
  - id: community-my-claude-code-mods
    resource: https://github.com/YeonwooSung/my-claude-code-mods
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: hear classic hook events from a mod

Every settings-hook event is also a mod event under `classic.<Event>`. It fires whether or not any settings hook is configured.[^cc-2-1-337-types] Community mods use these for moments the engine events do not mark, and to port logic from an older settings hook without changing it much.

## How it works

1. Hook `classic.<Event>` like any event. `e` is the classic hook's stdin, with `session_id`, `cwd` and the event's own fields. `classic.PreToolUse` alone gets the tool call's envelope.[^cc-2-1-337-types]
2. Narrow it with a matcher on an input field, such as `{ source: ['clear', 'resume', 'fork'] }` on `classic.SessionStart`.
3. Await `next(e)` and return its result, adding only the fields that event reads, such as `additionalContext`.[^cc-2-1-337-types]
4. Skip subagents: return early when `e.agent_id` is set.

## What the mods use it for

- **Catch `/clear`, `/resume` and branching.** A `/clear` raises `session.end` and no new `session.start` follows it; `/resume` and branching swap the conversation in place. work-mode, cache-keeper (in nateherkai/claude-code-mods) and codex-attachment-manager match `classic.SessionStart` on those three sources to reset counters, re-read the session id, or send a note again.[^community-work-mode][^community-claude-code-mods-nateherkai][^community-codex-attachment-manager]
- **Add context to a prompt.** work-mode answers `classic.UserPromptSubmit` with extra `additionalContext`, and keeps its notes pending if the prompt was blocked.[^community-work-mode]
- **Time tool calls and subagents.** agent-profiler (in my-claude-code-mods) reads `duration_ms` from `classic.PostToolUse` and `classic.PostToolUseFailure`, and brackets subagents with `classic.SubagentStart` and `classic.SubagentStop`.[^community-my-claude-code-mods]

```ts
on('classic.SessionStart', { source: ['clear', 'resume'] }, async ($, e, next) => {
  await $.store.set(`seen:${e.session_id}`, Date.now())
  return next(e)
})
```

## Limits

- Prefer an engine event when one exists: `tool.call` over `classic.PreToolUse`, `prompt.submit` over `classic.UserPromptSubmit`. Use classic events for what only they report.
- A managed settings hook runs ahead of every mod and can end the chain, so a classic hook may not hear every event on a Team or Enterprise login.[^cc-2-1-337-types]
- A field of the wrong shape in the answer fails the hook, which is then skipped.[^cc-2-1-337-types]
- Answering permission events (`classic.PreToolUse` decisions, `classic.PermissionRequest`) is outside this bundle. Hooking them only to show or log, then returning `next(e)` unchanged, is fine. See [excluded techniques](/community/integration/excluded-techniques.md).

## Builds on

- [Calls on $ and classic events](/events/calls-and-classic.md)
- [Every event](/events/overview.md)
- [session.start](/events/session-start.md)

[^community-work-mode]: claude-work-mode at e19eda1e, `plugins/work-mode/hooks/register.ts`, read 2026-12-09.
[^community-claude-code-mods-nateherkai]: nateherkai/claude-code-mods at 33a936f2, `cache-keeper/hooks/register.mjs`, read 2026-12-09.
[^community-codex-attachment-manager]: context-attachment-manager at de620b2f, `hooks/register.js`, read 2026-12-09.
[^community-my-claude-code-mods]: my-claude-code-mods at d01428f2, `agent-profiler/hooks/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ClassicEventName`, `ClassicEventOf`, `ClassicResultFields`.
