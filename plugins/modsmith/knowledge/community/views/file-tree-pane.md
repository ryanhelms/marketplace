---
type: Pattern
title: "Pattern: a file tree pane"
description: "A pane that lists folders lazily, moves a selection with keys, scrolls the selected row into view with $.ui.scroll on desktop, and reloads only changed folders after a short debounce, as filetree does."
tags: [mods, community, views, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-filetree
    resource: https://github.com/data-goblin/claude-code-filetree
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a file tree pane

filetree draws the project's files in a pane, with git marks, sizes and a search. The parts that matter for drawing are lazy loading, keyboard selection and quiet refresh.[^community-filetree]

## How it works

1. **Lazy folders.** Only the root and the folders the person opened are listed with `$.fs.list`. Heavy folders such as `.git` and `node_modules` are skipped. Each listing gets a sequence number, so an older listing that ends late is dropped.
2. **One selection.** The tree keeps a cursor path and a set of open folders in its own store. Arrow keys, `j` and `k`, page keys, Home and End move the cursor, then invalidate.
3. **Scroll to the selection.** On the desktop app, each row has a key built from its path. After a move, the mod calls `$.ui.scroll({ to: { key }, in: pane, block: "nearest" })` so the row comes into view.[^cc-2-1-337-types] On the terminal it moves its own window offset instead.
4. **Quiet refresh.** On Linux it runs `inotifywait` through `$.process.spawn` over the open folders. Changed paths go into a set; one `$.clock.after` of about 150 ms then reloads only the open folders that changed. If the watcher is missing, it stops trying.

## Limits

- The watcher needs `inotifywait`, so it works on Linux only. Elsewhere the tree refreshes when the person acts or on the mod's other triggers.
- `$.ui.scroll` answers `{ deny }` when it cannot move. filetree ignores the deny; the selection still changes.
- Cap what you draw. filetree limits the rows and characters it sends to the desktop app per page.
- This repository holds only part of filetree's hooks, not its register file; the steps above come from its listing, keys and search modules.

## Builds on

- [Pane layout and scrolling](/ui/pane-layout.md)
- [Key chords with ui.key](/ui/ui-key.md)
- [Files](/api/fs.md) and [Processes](/api/process.md)

[^community-filetree]: claude-code-filetree at d7f49f9f, `hooks/listing.ts`, `hooks/keys.ts`, `hooks/grep.ts` and `hooks/deskrows.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.scroll`, `UiScrollArgs`, `fs.list`, `process.spawn`.
