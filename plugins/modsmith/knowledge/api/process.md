---
type: Reference
title: "$.process: run and stream host commands"
description: "How a mod runs a host command by argv with $.process.run, streams a child's output with $.process.spawn, and passes the session's variables with hookEnv."
tags: [mods, api, process, commands]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.290", "2.1.333", "2.1.336"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.process: run and stream host commands

Use `$.process` to run a program on the host, as the user the session runs as. Commands go by argument vector, never through a shell. It is CLI only. For a child you keep talking to, see [$.process.open](/api/process-open.md).[^cc-2-1-337-types]

## Methods

| Call | Returns |
| --- | --- |
| `run(argv, { cwd?, env?, stdin?, timeoutMs?, terminal?, sandbox? })` | `{ exitCode, stdout, stderr, isStdoutTruncated?, isStderrTruncated? }` once it exits |
| `spawn({ argv, cwd?, env?, input?, sandbox? })` | a stream of `{ stream, text }` pieces, then `{ code, signal }` |
| `hookEnv()` | the variables naming the session and this plugin, to pass as a child's `env` |
| `open`, `send`, `end`, `read`, `signal`, `close` | a held child; see [$.process.open](/api/process-open.md) |

[^cc-2-1-337-types]

## run

`run` reads the whole output and resolves with any exit code. It rejects when the command cannot start or is still running at the timeout: 30 seconds by default, ten minutes at most. Each stream keeps its first 4,194,304 bytes. Git runs with repository hooks off.[^cc-2-1-337-types]

```ts
const head = await $.process.run(["git", "rev-parse", "--short", "HEAD"])
if (head.exitCode === 0) $.ui.status(`at ${head.stdout.trim()}`)
```

## spawn

`spawn` streams what the child writes, piece by piece, as it arrives (not split into lines). The `for await` loop is the child's life: leaving it, calling `return()`, `next.signal` aborting or the module unloading kills the child. A hook's return does not.[^cc-2-1-337-types]

```ts
const build = $.process.spawn({ argv: ["make", "test"] })
for await (const piece of build) {
  if (piece.stream === "stderr") $.ui.log(piece.text, { to: "debug" })
}
```

## Options

- `terminal: true` on `run` hands the child the terminal until it exits: interactive terminal sessions only, not on Windows. Its output resolves empty and it has no default timeout (2.1.333).[^cc-2-1-337-reference]
- `sandbox: true` on `run`, `spawn` or `open` runs the child in the session's sandbox, and rejects where there is none (2.1.333).[^cc-2-1-337-reference]
- `hookEnv()` returns `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT`, `CLAUDE_PLUGIN_DATA` and the session variables. `run` and `spawn` set none of them for you.[^cc-2-1-337-types]

## Pitfalls

- A background process the command leaves writing holds `run` open until the timeout.[^cc-2-1-337-types]
- Each call is raised as `process.run` or `process.spawn`, so another mod's hook may refuse or rewrite it. Since 2.1.290, a spawn denied after the child ran says it ran and a plugin withheld the result.[^claude-code-changelog]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
