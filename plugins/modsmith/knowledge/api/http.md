---
type: Reference
title: "$.http: fetch and stream over the host's network"
description: "How a mod makes HTTP requests with $.http.fetch and reads a body as it arrives with $.http.stream, with their size, time and policy limits."
tags: [mods, api, http, network]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.296", "2.1.299", "2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.http: fetch and stream over the host's network

A mod has no network of its own. `$.http` sends requests through the host, to whatever the host reaches, unless the organization's web-fetch policy refuses the URL.[^cc-2-1-337-types]

## Methods

| Call | Returns |
| --- | --- |
| `fetch(url, init?)` | `{ status, ok, headers, text }` once the body is read |
| `stream(url, init?, { as?, signal? })` | pieces `{ text }` or `{ base64 }`, then `{ status, ok, headers }` with `text` empty |

[^cc-2-1-337-types]

`init` takes `method`, `headers`, `body` (a string, or `{ base64 }` for bytes), `auth`, `socketPath` (a Unix socket instead of TCP), `timeoutMs` and `redirect` (`"manual"` stops following redirects).[^cc-2-1-337-types]

```ts
const res = await $.http.fetch("https://status.example.com/api/summary.json", {
  timeoutMs: 5000,
})
if (res.ok) {
  const { indicator } = JSON.parse(res.text).status
  $.ui.status(indicator === "none" ? undefined : `service: ${indicator}`)
}
```

## Streaming

`stream` sends the request at the first pull. The `for await` loop is the call's life: leaving it, `return()`, the signal or an unload cancels it. It is under every rule `fetch` is under, size and timeout included.[^cc-2-1-337-types]

## Limits

- http or https only.[^cc-2-1-337-types]
- The body limit is 4 MiB.[^cc-2-1-337-types]
- The timeout is 30 seconds by default, ten minutes at most (`timeoutMs`, 2.1.333).[^claude-code-changelog]
- `auth` takes the handle from `$.session.authorize()`, which sets the credential header for a first-party host only; the secret never reaches the mod. `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` refuses a request that carries `auth`.[^cc-2-1-337-types]

## Pitfalls

- `stream` is not an event of its own: hooks hear it as `http.fetch`. When any hook hears it, the body arrives as one piece.[^cc-2-1-337-reference]
- Every call can be refused or rewritten by another mod's `http.fetch` hook; a refusal reads as a 403.[^cc-2-1-337-types]
- Before 2.1.296 and 2.1.299, a `HEAD`, `304`, `204` or `205` response that declared a large `Content-Length` was refused.[^claude-code-changelog]
- Mask text with `$.session.redact` before sending it out, and do it before serializing to JSON.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
