---
type: Pattern
title: "Pattern: run host programs, once or as a long-lived companion"
description: "Shelling out with $.process.run for one answer, and keeping a child alive with $.process.spawn that reports events line by line and is restarted when it exits, as multi-core, sutando, filetree, just-do-it, better-claude and show-your-work do."
tags: [mods, community, integration, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: fragile
verified_on: "2.1.337"
sources:
  - id: community-multi-core
    resource: https://github.com/greenpolo/cc-multi-cli-plugin
  - id: community-sutando
    resource: https://github.com/sonichi/sutando
  - id: community-filetree
    resource: https://github.com/data-goblin/claude-code-filetree
  - id: community-just-do-it
    resource: https://github.com/Lifecycle-Innovations-Limited/claude-ops
  - id: community-better-claude
    resource: https://github.com/midudev/better-claude
  - id: community-show-your-work
    resource: https://github.com/iamumeransari/claude-show-your-work
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: run host programs, once or as a long-lived companion

A hooks module reaches the host only through `$`. To use `git`, Python, a media player or a file watcher, a mod asks the host to run it. Community mods do this in two shapes: a one-shot call that returns output, and a child that stays alive and reports as it goes.

## One-shot: `$.process.run`

1. Pass an argument list, never one command string: `$.process.run(['git', 'status', '--porcelain'], { cwd, timeoutMs })`.[^cc-2-1-337-types]
2. Read `exitCode`, `stdout` and `stderr`. The call resolves with any exit code and rejects only when the program cannot start or runs past the timeout.[^cc-2-1-337-types]
3. Catch the rejection and fall back. The program may not be installed.

Patterns seen in the mods:

- **Ship the helper script in the plugin** and run it with the interpreter in isolated mode, so the project folder cannot plant a module: just-do-it runs `python3 -I` on scripts under `$.plugin.root`.[^community-just-do-it]
- **Probe before use.** better-claude checks for speech programs and for Python's `tkinter` before it offers a feature; show-your-work looks up `git` on Windows.[^community-better-claude][^community-show-your-work]
- **Detect the system.** Several mods run `uname -s`. `$.session.machine()` answers the same (`sysname`, plus the runtimes found) with no child process.[^cc-2-1-337-types]

## Long-lived: `$.process.spawn`

1. Start the child with `$.process.spawn({ argv, cwd, env })` and read it with `for await`. Pieces arrive as written, not split into lines, so keep the remainder between pieces.[^cc-2-1-337-types]
2. Do not await the loop inside the hook. Start it as a detached task and return `next(e)`. The loop is the child's life: leaving it, or the module unloading, kills the child.[^cc-2-1-337-types]
3. When the child exits, decide whether to start it again. Wait a little first, and stop for exit codes that mean "never works here".

How the mods differ:

- **multi-core** starts a local gateway written in Node from `$.plugin.root`, races its first output (a handshake with settings) against a timeout, and applies the handshake with `$.env.set`. On any failure it stops the child, restores the session, and shows one toast.[^community-multi-core]
- **sutando** (pr-watch) runs a Python watcher that prints one event per line. The mod drops duplicates, queues events while a turn runs, and submits them as a prompt when the session is free. It restarts the watcher after a pause unless the exit code says not to.[^community-sutando]
- **filetree** spawns `inotifywait` on Linux to hear changes in the open folders, and gathers paths for a short delay before it refreshes. On other systems, or when the program is missing, it does without.[^community-filetree]

## Limits

- `run` times out after 30 seconds by default and keeps the first 4 MiB of each stream.[^cc-2-1-337-types]
- Children run as the person, with their rights. `sandbox: true` runs one in the session's sandbox where there is one.[^cc-2-1-337-types]
- `run` and `spawn` do not set `CLAUDE_PLUGIN_ROOT` and the session variables. Pass `await $.process.hookEnv()` as `env` when the child needs them.[^cc-2-1-337-types]
- Another mod's hook can refuse or rewrite each call.[^cc-2-1-337-types]
- Some mods still run `rm` and `mv`. `$.fs.remove` and `$.fs.rename` are in 2.1.337; prefer them.
- Everything here depends on programs the types cannot promise. Say in a toast what is missing and how to get it.

## Builds on

- [$.process](/api/process.md)
- [$.process.open](/api/process-open.md)
- [Streaming events](/events/streaming.md)
- [$.session](/api/session.md)

[^community-multi-core]: cc-multi-cli-plugin at c5e8304e, `plugins/multi-core/hooks/register.ts`, read 2026-12-09.
[^community-sutando]: sutando at b83deb7a, `skills/pr-watch/mod/hooks/register.ts`, read 2026-12-09.
[^community-filetree]: filetree at d7f49f9f, `hooks/listing.ts`, read 2026-12-09.
[^community-just-do-it]: claude-ops at 5dc9529b, `claude-ops/skills/ops-jdi/plugin/hooks/register.tsx`, read 2026-12-09.
[^community-better-claude]: better-claude at 79282ad5, `plugins/narrator/hooks/register.tsx`, `plugins/image-preview/hooks/register.tsx`, read 2026-12-09.
[^community-show-your-work]: show-your-work at a4e2f55c, `hooks/state.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `process.run`, `process.spawn`, `process.hookEnv`, `session.machine`.
