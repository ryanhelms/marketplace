---
type: Pattern
title: "Pattern: notice file changes without $.fs.watch"
description: "There is no $.fs.watch in 2.1.337, so storybloq polls file times with $.fs.stat on a timer it already runs and filetree spawns inotifywait on Linux; the types also offer classic.FileChanged."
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
  - id: community-storybloq
    resource: https://github.com/Storybloq/storybloq
  - id: community-filetree
    resource: https://github.com/data-goblin/claude-code-filetree
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: notice file changes without $.fs.watch

`$.fs` has no `watch` method in 2.1.337. A file another program writes raises no event in the mod. Community mods work around this in two ways; the types offer a third.

The usage table lists `$.fs.watch` for storybloq only because a comment in its code names it. The code does not call it.[^community-storybloq]

## Poll the file times

storybloq draws a pane from a few ledger files that peer sessions, a desktop app or `git pull` may change.[^community-storybloq]

1. Reuse a timer you already run with `$.clock.every`; do not start one per file.
2. On each tick, call `$.fs.stat(path)` for each watched file and compare `mtimeMs` with the last value.[^cc-2-1-337-types]
3. Only when a time moved, read that file again and redraw.
4. Cache what you parsed in `$.store`, keyed by path and time, so the next session starts warm.

storybloq checks four files every two seconds this way. A stat is cheap; a full read each tick is not.

## Spawn a watcher program

filetree runs `inotifywait` with `$.process.spawn` on Linux, for the root and the folders the person opened. It collects the paths it prints, waits a short moment so a burst of writes counts once, then refreshes those folders. When the system is not Linux, or the program is missing, it marks the watcher as missing and stops trying.[^community-filetree] This depends on a program the types cannot promise, so keep a fallback.

## The route the types describe

The classic `SessionStart` hook's answer can carry `watchPaths`, and the classic `FileChanged` event reports `file_path` and `event` (`change`, `add` or `unlink`).[^cc-2-1-337-types] A mod can hook both as `classic.SessionStart` and `classic.FileChanged`. No crawled mod does this yet, so test it on your build before you rely on it.

```ts
on('classic.SessionStart', async ($, e, next) => {
  const r = await next(e)
  return { ...r, watchPaths: [...(r.watchPaths ?? []), `${e.cwd}/.ledger.json`] }
})
on('classic.FileChanged', async ($, e, next) => { $.ui.invalidate('ui.render'); return next(e) })
```

## Limits

- A poll is late by up to one period. Pick the longest period the person will not notice.
- `mtimeMs` can stay the same across two quick writes on some file systems. Compare `size` too, or the `version` that `stat` returns.[^cc-2-1-337-types]
- Stop the timer or the watcher when the pane closes or the module unloads.

## Builds on

- [$.fs](/api/fs.md)
- [$.clock](/api/clock.md)
- [$.process](/api/process.md)
- [Calls on $ and classic events](/events/calls-and-classic.md)

[^community-storybloq]: storybloq at e735cfe3, `plugins/storybloq/hooks/sidebar.ts`, read 2026-12-09.
[^community-filetree]: filetree at d7f49f9f, `hooks/listing.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `fs.stat`, `ClassicResult.watchPaths`, `FileChangedHookInput`.
