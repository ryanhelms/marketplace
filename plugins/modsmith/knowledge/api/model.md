---
type: Reference
title: "$.model: completions, streams, forks and labels"
description: "How a mod calls the model through the session's own client with complete, stream, fork and classify, what each returns, and what it costs."
tags: [mods, api, model, completion]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.292", "2.1.301", "2.1.318", "2.1.325", "2.1.327", "2.1.333", "2.1.339"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.model: completions, streams, forks and labels

Use `$.model` when a mod needs the model's answer to something of its own: a summary, a label, a JSON verdict. Calls go through the session's own API client and credentials.[^cc-2-1-337-types]

## Methods

| Call | Returns |
| --- | --- |
| `complete(request, { signal? })` | `Promise<ModelCompleteResult>` |
| `stream(request, { signal? })` | a stream of `{ text }` pieces; its `result` is what `complete` gives |
| `fork({ prompt, effort? }, { signal? })` | `Promise<ModelForkResult>` |
| `classify(text, labels, { model? })` | `Promise<string \| undefined>`: one of `labels`, or `undefined` |

[^cc-2-1-337-types]

## The request

`ModelCompleteRequest` at 2.1.337 takes `model` (an alias such as `haiku`, or a full id), `prompt`, and optionally `system`, `maxTokens` (default 1024, or 16384 with thinking), `effort` (`low` to `max`), `schema`, `thinking` and `timeoutMs`. `prompt` and `system` take a string or a list of `{ text, cache? }` blocks; `cache: true` keeps the request up to that block in the prompt cache.[^cc-2-1-337-types]

```ts
const reply = await $.model.complete({
  model: "haiku",
  prompt: `Name the language of this file in one word:\n${source}`,
  effort: "low",
  timeoutMs: 8000,
})
const language = reply.isAnswered ? reply.text.trim() : "unknown"
```

## The result

A completion never rejects over what the provider did. Branch on `isAnswered`. When true, read `text`, `usage` and `model`. When false, read `reason`: `api-error` (with HTTP `status` and `error` kind), `empty-reply` or `aborted`. A fork adds `nothing-to-fork`, before the first request and after `/clear`. Only a request the engine refuses to send rejects.[^cc-2-1-337-types]

## Fork and classify

`fork` asks one tool-less question over the session's own transcript, so the API serves that prefix from its cache. Pass `effort: "low"` for a quick side job (2.1.318).[^cc-2-1-337-reference] `classify` picks one label with a fixed classifier prompt. Unlike `complete`, it rejects when the request fails.[^cc-2-1-337-types]

## Cost and limits

- Answered calls count in the session's cost total and `/cost` (2.1.325). Nothing caps them per call. Cost figures are client-side estimates; label them so in anything you show.[^cc-2-1-337-reference]
- `schema` is dropped where the provider takes no structured output. Read `isSchemaApplied` and guard your `JSON.parse`.[^cc-2-1-337-reference]
- A `$` call does not use the hook's budget, so bound a completion with `timeoutMs`.[^cc-2-1-337-types]

## Pitfalls

- 2.1.339 adds messages, tools and a `from` option to `complete` and `stream`; `from` continues a conversation from its cached prefix. The 2.1.337 types predate this and still describe a call with no tools or history. Check the types of your build before using them.[^claude-code-changelog]
- Before 2.1.301, `fork` could answer `nothing-to-fork` when called before a new process's first response had finished, as in `claude -p` runs and cloud sessions.[^claude-code-changelog]
- Before 2.1.327 a call that met a usage limit could hang the turn. It now gets the API's error at once, so handle `api-error`.[^claude-code-changelog]
- When any hook hears a `stream` call (on `model.complete`, `model.*` or `*`), the text arrives as one piece.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
