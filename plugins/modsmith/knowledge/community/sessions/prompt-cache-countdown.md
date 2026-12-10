---
type: Pattern
title: "Pattern: prompt-cache countdown"
description: "Stamps the time of each main-loop request, works out the cache lifetime, and shows how long until the prompt cache goes cold; used by Ribbon, My Better Claude's cache meter and Cache Keeper, none of which read the engine's own promptCache figures."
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
  - id: community-ribbon
    resource: https://github.com/robonuggets/ribbon
  - id: community-my-better-claude
    resource: https://github.com/francize/my-better-claude
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: prompt-cache countdown

After a pause longer than the cache lifetime, the next message re-sends the whole context at full price. Several mods show a countdown so the person knows when that will happen. Ribbon[^community-ribbon], the cache meter in My Better Claude[^community-my-better-claude] and Cache Keeper in Nate Herk's pack[^community-claude-code-mods-nateherkai] each do it.

## How the mods do it

1. At each main-loop `turn.step` (no `e.agentId`), stamp the time: every request reads or writes the cache, so it restarts the clock.
2. Decide the lifetime: five minutes or one hour.
3. Run `$.clock.every` (once a second, or once a minute) and redraw the band while the text changes.
4. On a resume or fork, seed the clock from `classic.SessionStart`'s `seconds_since_last_response` and `context_tokens`. On `clear` or `compact`, reset it.[^community-ribbon][^cc-2-1-337-types]

They differ in how they find the lifetime:

- **Ribbon** assumes one hour.[^community-ribbon]
- **My Better Claude** reads, in order, its own option, environment variables, the `promptCacheTtl` setting and the account type. It also infers the lifetime from the `ephemeral_1h` and `ephemeral_5m` parts of a cache write, and, at start, reads the tail of the transcript file to recover recent requests.[^community-my-better-claude]
- **Cache Keeper** shows the countdown on a board that lists every local session.[^community-claude-code-mods-nateherkai]

## Why it is fragile

The mods rebuild facts the engine does not promise in this form: lifetime defaults by account type, settings and environment variable names, and the transcript file's layout on disk.

The types now give these facts directly. `$.session.usage().promptCache` carries `isWarm`, `expiresAt`, `ttl`, `lastMissCauses` and `recacheTokens`, and `session.measure` names `promptCache` in `e.changed` when any of them moves.[^cc-2-1-337-types] A new mod should arm one timer from `expiresAt` instead:

```ts
on("session.measure", { changed: "promptCache" }, async ($, e, next) => {
  const at = e.promptCache?.expiresAt
  if (at !== undefined) await $.state.set(EXPIRES, at)
  return next(e)
})
```

## Limits

- `expiresAt` moves with every request, inside a turn and between turns; a timer should read it again when it fires.[^cc-2-1-337-types]
- A redraw every second costs work even when idle. Redraw only when the shown text changes, as My Better Claude does.

## Builds on

- [$.session](/api/session.md): `usage().promptCache`.
- [Usage figures pushed by session.measure](/community/sessions/usage-from-session-measure.md).
- [Keeping the prompt cache warm](/community/sessions/cache-keepalive-ping.md).

[^community-ribbon]: Ribbon, commit eecb8f9e384e, `hooks/register.tsx`.
[^community-my-better-claude]: My Better Claude, commit 7e721cba9870, `plugins/cache-meter/hooks/cache-meter.tsx` and `cache.ts`.
[^community-claude-code-mods-nateherkai]: Claude Code Mods Pack (Nate Herk), commit 33a936f2ec6b, `cache-keeper/hooks/register.mjs`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `SessionPromptCache`, `SessionMeasureInput`, `SessionStartHookInput`.
