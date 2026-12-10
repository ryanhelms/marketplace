---
type: Reference
title: "$.process.open: long-lived child processes"
description: "How a mod holds a child process open on both pipes with $.process.open, then sends, reads, signals and closes it by token."
tags: [mods, api, process, child-process]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
since: "2.1.336"
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.process.open: long-lived child processes

Use `$.process.open` when a mod talks to a program over time: a language server, a REPL, a helper that answers requests line by line. It starts the child as `$.process.spawn` does, but holds it open on both pipes. You then work with it by the `token` it returns. It arrived in 2.1.336.[^claude-code-changelog][^cc-2-1-337-types]

## Methods

| Call | Returns |
| --- | --- |
| `open({ argv, cwd?, env?, sandbox? })` | `{ token, pid? }` |
| `send({ token, text })` or `send({ token, base64 })` | resolves once the pipe took the bytes |
| `end({ token })` | closes the child's input, after what was sent before |
| `read({ token, as? })` | the next piece: `{ stream, text }`, `{ stream, base64 }`, or `{ exit }` |
| `signal({ token, signal, to? })` | signals the child, or with `to: "group"` its process group |
| `close({ token })` | ends the token and the child's tree |

[^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  const started = await next(e)
  // Talk to the helper in the background so a silent helper cannot stall the start.
  void (async () => {
    const { token } = await $.process.open({ argv: ["./bin/helper", "--stdio"] })
    await $.process.send({ token, text: "version\n" })
    const piece = await $.process.read({ token })
    if ("text" in piece) $.ui.log(`helper ${piece.text.trim()}`, { to: "debug" })
  })().catch(() => {})
  return started
})
```

A piece is what the child wrote, as it came, not one line. Read until you have what you need.[^cc-2-1-337-types]

## Limits

- One `send` takes up to 4 MiB. Sends go in order and reject past 256 calls or 16 MiB waiting.[^cc-2-1-337-types]
- `signal` takes `SIGTERM`, `SIGKILL`, `SIGINT`, `SIGHUP`, `SIGQUIT`, `SIGUSR1`, `SIGUSR2`, `SIGSTOP`, `SIGCONT` or `SIGWINCH`. In the sandbox and on Windows only `SIGTERM` and `SIGKILL` work.[^cc-2-1-337-types]
- The token works only in the load that opened it.[^cc-2-1-337-reference]
- `sandbox: true` runs the child in the session's sandbox and rejects where there is none.[^cc-2-1-337-reference]

## Pitfalls

- An unload, a reload, a lost hooks worker or the session's exit ends the child. Open it again in `session.start` after a reload.[^cc-2-1-337-types]
- The open and each send are raised as `process.spawn` too, so a hook there can refuse or rewrite them. A `*` or `process.*` hook hears them only at `process.spawn`.[^cc-2-1-337-reference]
- The exit, or a failed stream, ends the token; a later call on it rejects.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
