---
type: Reference
title: "$.session: read and shape the running session"
description: "The $.session methods: reading the transcript, folders, model, usage and machine facts, and acting on the session by appending, compacting, loading, sending and waiting."
tags: [mods, api, session, transcript]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.299", "2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.session: read and shape the running session

`$.session` answers questions about the running session and changes it in a few set ways. Every method returns a promise, except `waitUntil`.[^cc-2-1-337-types]

## Reading

| Call | Returns |
| --- | --- |
| `messages(args?)` | `SessionMessage[]` (`{ role, text, toolUses }`), or with `as: "api"` blocks intact; `{ deny }` for what it cannot read |
| `cwd()`, `root()` | the working folder and the project root, absolute |
| `id()`, `model()`, `turns()` | the session id, the main model, the number of prompts sent |
| `repo()` | the repository, or `null` |
| `surfaces()` | every surface the session draws on, `terminal` first |
| `usage(args?)` | `{ startedAt, context, rateLimits, cost }` as the status line has them, with `promptCache` |
| `version()` | `{ version, base?, builtAt? }` |
| `info()` | `SessionInfo`: transcript path, platform, `dataRules`, `state` and more |
| `machine()` | `uname`-style `sysname`, `release`, `machine`, plus `packageManagers` and `runtimes` |
| `redact(text)` | the text with credentials masked |

`messages` returns the newest 4096 entries. `last` takes the newest few and `after` (a row's `uuid`) the ones since; use them, since a bigger read costs more.[^cc-2-1-337-types]

## Acting

| Call | Does |
| --- | --- |
| `append({ message, agentId? })` | adds a row: `type: "user"` for the model, or `type: "system"` for a notice the model never reads |
| `compact({ instructions? })` | compacts as `/compact` does; `{ skip }` when a hook vetoed |
| `load(input)` | resumes, clears, branches or rewinds between turns, in the terminal |
| `send({ to, text })` | sends plain text to another agent or session |
| `waitUntil(work, { label? })` | has a headless run wait at exit, 30 seconds at most |
| `authorize()` | an opaque handle for the session's Anthropic credential, for `$.http.fetch`'s `auth` |

[^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  const started = await next(e)
  const repo = await $.session.repo()
  if (repo) {
    await $.session.append({
      message: { type: "user", content: [{ type: "text", text: `Repo root: ${repo.root}` }] },
    })
  }
  return started
})
```

## Limits

- `append` takes text blocks alone in this release. A `user` row waits for the loop's next request. `name` and `data` on a row (2.1.333) let `messages({ name })` read it back.[^cc-2-1-337-reference]
- `compact` and `load` reject while a turn runs.[^cc-2-1-337-types]
- `redact` takes at most 100,000 characters. It finds credentials only, not personal or health data.[^cc-2-1-337-types]
- `usage().cost` is a client-side estimate that includes mods' model calls, not the bill.[^cc-2-1-337-types]

## Pitfalls

- To give the model new context, append a `user` row. Changing a prompt section or a tool description waits for a new thread.[^cc-2-1-337-reference]
- Treat an absent `dataRules`, or any name you do not know, as a rule in force.[^cc-2-1-337-types]
- `identity()` (2.1.299) is for mods installed by managed settings; a privacy rule may answer a person's mod `{ deny }`.[^claude-code-changelog][^cc-2-1-337-types]
- `surface()` is deprecated; a session may draw on several surfaces at once.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
