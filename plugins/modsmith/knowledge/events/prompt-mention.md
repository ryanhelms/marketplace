---
type: Reference
title: "prompt.mention"
description: "The prompt.mention event: one file a prompt names after @, before the engine reads it, and how a hook refuses it, redirects the read or adds hidden context."
tags: [mods, events, prompt, files, gating]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
---

# prompt.mention

`prompt.mention` fires once for each path a prompt names after an `@`, before the engine reads the file for the model. Directories are not raised[^cc-2-1-337-types]. Use it to keep a file out of the conversation, to read a different file, or to add notes about it.

No `tool.call` is raised for this read, so a guard on the Read tool does not cover `@` mentions. Guard both if a file must stay out[^cc-2-1-337-types].

## Input

| Field | Meaning |
| --- | --- |
| `mention` | What followed the `@`, as typed, fragment included (`#L10-20`); pinned |
| `path` | The absolute path the engine resolved; a rewrite reads another file |
| `offset` | The first line, counted from 1, when the mention names lines |
| `limit` | How many lines are read, when the mention names lines |
| `agentId` | The subagent whose prompt carries the mention; absent on main; pinned |

## Result

`next(e)` reads the file and resolves to one of[^cc-2-1-337-types]:

- `{ type, context? }`: `type` is how the file was attached (`file`, `already_read_file`, `pdf_reference`), or `null` when nothing was attached (missing, too large, unreadable). `context` holds hidden blocks the model reads after the mentioned files.
- `{ deny: reason }`: no part of the file is attached, and any read that already happened is dropped. The reason appears in the debug log.

## The moves

- **Refuse**: return `{ deny }` without `next`.
- **Redirect**: `next({ ...e, path: other })`. The deny rules judge the new path where it lands, links followed[^cc-2-1-337-types].
- **Narrow**: rewrite `offset` and `limit`.
- **Annotate**: take `next(e)`'s result and return it with an entry added to `context`. Keep every entry `next` gave: an answer with no `context` over a `next` that had one is refused[^cc-2-1-337-types].

```ts
on('prompt.mention', { path: /\/secrets\// }, () => ({ deny: 'secrets stay out of chat' }))
  .catch(($, e, next) => (next.called ? next(e) : { deny: 'mention guard failed' }))
```

## Gating

`prompt.mention` is a gating site[^cc-2-1-337-reference]. If a guard throws or runs past its time budget, the engine skips it and reads the file as though no hook existed. Give it a `.catch` that answers `{ deny }` when `next.called` is false[^cc-2-1-337-types].

## Pitfalls

- One read per mention: a second `next` settles with the first's result[^cc-2-1-337-types].
- A hook answering without `next` reads nothing, so its `type` is `null`.
- Context entries past 100,000 characters (200,000 together) reach the model as a head and a path[^cc-2-1-337-types].

Related: [prompt.submit](/events/prompt-submit.md), [tool.call](/events/tool-call.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
