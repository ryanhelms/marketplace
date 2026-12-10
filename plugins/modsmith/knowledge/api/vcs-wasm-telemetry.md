---
type: Reference
title: "$.vcs, $.wasm and $.telemetry"
description: "Three smaller nouns: $.vcs asks which version control keeps a folder and what changed, $.wasm compiles WebAssembly, and $.telemetry sends records to the operator's collector."
tags: [mods, api, vcs, wasm, telemetry]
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

# $.vcs, $.wasm and $.telemetry

Three nouns most mods never need. Each is short enough to read in one place.

## $.vcs: version control

Each call is dispatched as the event of the same name, so another mod can answer for a system other than Git. Core answers for Git.[^cc-2-1-337-reference]

| Call | Returns |
| --- | --- |
| `detect({ path })` | the working copy a folder is in (`vcs`, `root`, `revision`, `branch` and more), or `null` |
| `diff({ path, vcs, base, paths?, isStatOnly? })` | `{ base, files }`, or `{ unknown }` |
| `list({ path })` | the working copies of the repository, `{ path, vcs, branch? }` each |
| `status({ path, name? })` | what a copy holds: `{ changes, ... }`, or `{ unknown }` |
| `isolate({ name, from, for, base })` | `{ path, vcs }` of a new copy, or `{ deny }` |
| `release({ path, name, vcs, isDiscard, reason })` | removes a copy, or `{ kept }` |

Beneath the hooks, `isolate` makes a Git worktree, and `release` removes only a worktree it made on this mod's own call. Every call rejects in a session with no disk, or where the session's files are on another machine.[^cc-2-1-337-types]

## $.wasm: WebAssembly

`compile(source)` resolves a `WebAssembly.Module`. `source` is a string literal naming a `.wasm` file of the mod's own, relative to the calling file, or bytes made at run time; either may be up to 64 MiB. A module that calls `compile` gets a `WebAssembly` global to instantiate with. The engine supplies no imports (no WASI).[^cc-2-1-337-types]

```ts
const mod = await $.wasm.compile("./hash.wasm")
const { exports } = await WebAssembly.instantiate(mod, {})
```

- A path that is not a literal does not load.[^cc-2-1-337-types]
- A module with a shared memory is rejected, and nothing compiles synchronously.[^cc-2-1-337-types]

## $.telemetry: records for the collector

| Call | Returns |
| --- | --- |
| `log({ to: "collector", event, attributes })` | resolves once the hooks answered |
| `mark({ feature, kind, reason?, ... })` | resolves once the hooks answered; always for Anthropic's analytics |

A collector record goes to the OpenTelemetry collector the session's operator set up, as `claude_code.plugin_event` stamped with your mod's name, and nowhere when none is set up. First-party rows (`to: "anthropic"`) and marks are queued only for built-in and official plugins.[^cc-2-1-337-reference][^cc-2-1-337-types]

- Past 100 at once and 10 a second from one plugin, a record is dropped, and your next record says `plugin_records_dropped`.[^cc-2-1-337-types]
- `TelemetryRecordArgs` states the record's bounds; one outside them rejects.[^cc-2-1-337-types]

## Pitfalls

- Nothing can stop a loop that never leaves WebAssembly. It keeps a processor core busy until Claude Code quits. Long-running code should call an import that throws once a deadline has passed.[^cc-2-1-337-types]
- A record logged from `session.end` as the process exits is lost.[^cc-2-1-337-types]
- `$.vcs.status` reads the whole copy; avoid calling it on every turn of a large repository.[^cc-2-1-337-types]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
