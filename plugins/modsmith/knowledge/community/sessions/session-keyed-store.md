---
type: Pattern
title: "Pattern: per-session records and capped logs in $.store"
description: "Keeps facts that must survive a reload in $.store under a key made from the session id, trims keys of old sessions, and keeps logs as capped lists; used by Compact Adviser and JEV Auto Compact."
tags: [mods, community, sessions, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: community-jev-auto-compact
    resource: https://github.com/notque/vexjoy-agent
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: per-session records and capped logs in $.store

Module variables are lost whenever the mod reloads, and a saved setting reloads it. Mods that must remember something for the rest of a session, or across sessions, put it in `$.store`. Because one store is shared by every session of the mod, they keep each session apart by key and keep logs short.[^cc-2-1-337-types]

## Per-session records

Compact Adviser keeps its cooldown and retry times per session.[^community-compact-adviser]

1. Build the key from a fixed prefix and `await $.session.id()`.
2. On read, rebuild the record from what the store holds, with defaults for anything missing or malformed, and the current time from `$.clock.now()`.
3. Write the whole record back after each change.
4. At `session.start`, list `$.store.keys()` and delete keys of sessions that have not been touched for a while, so the store does not grow.

## Capped logs

JEV Auto Compact keeps a log of each turn's context fill and cost, and of each compaction's outcome.[^community-jev-auto-compact]

1. Read the list under one key; treat anything that is not an array as empty.
2. Append the new record, then keep only the newest 500.
3. Write it back. Catch every error, log it once, and never let it stop the compaction.

An outside script reads the store file later to study the results.

## Limits

- The whole store is at most 4 MiB of JSON. Values go through `JSON.stringify`: a `Date` comes back as a string, a `Map` as `{}`.[^cc-2-1-337-types]
- Two sessions can read and write the same key at once. A read-change-write can lose an update; use `{ isVersioned: true }` on `get` and `{ ifVersion }` on `set` when it matters.[^cc-2-1-337-types]
- `$.store` does not redraw a view. For a value a view draws, also keep it in `$.state`.

## Builds on

- [$.store across sessions](/state/store.md) and [Reloads and shape](/state/reloads-and-shape.md).

[^community-compact-adviser]: Compact Adviser, commit 26bbe42e8459, `packages/claude-mod/hooks/register.ts` (state helpers in its `lib/state.ts`, not read here).
[^community-jev-auto-compact]: JEV Auto Compact (vexjoy-agent), commit 14b74e13f167, `plugins/jev-auto-compact/hooks/jev-auto-compact.mjs`.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `$.store.get`, `set`, `keys`, `delete`, `ifVersion`.
