---
type: Reference
title: "Calls on $ and classic events"
description: "How a hook hears another mod's calls on $ (store.set, fs.write, state.set and the rest) as events it can pass, rewrite, refuse or answer, and how classic.<Event> exposes the settings hooks' events."
tags: [mods, events, dollar, classic, gating]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.292", "2.1.293"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Calls on `$` and classic events

Besides the engine's own events, a hook can take two more families: the calls other mods make on `$`, and the classic settings hooks' events under `classic.<Event>`. The full list of names is in [Every event](/events/overview.md).

## Calls on `$` as events

Many calls on `$` cross to the host as events of the same name: `$.store.set(...)` is the event `store.set`, `$.fs.write(...)` is `fs.write`, `$.state.set(...)` is `state.set`[^cc-2-1-337-types].

- **Input**: the call's argument as it crosses to the host.
- **Result**: `{ value }` (the call's answer) or `{ deny: reason }` (the call rejects).
- **Core**: the host's own implementation, beneath every hook.

A hook above the caller may[^cc-2-1-337-types]:

- pass the call on: `return next(e)`;
- rewrite it: `next({ ...e, path: safer })`;
- refuse it: `{ deny }`;
- answer it without the host: `{ value }`.

```ts
on('fs.write', ($, e, next) =>
  String(e.path).includes('/.git/') ? { deny: 'no writes inside .git' } : next(e),
).catch(($, e, next) => (next.called ? next(e) : { deny: 'write guard failed' }))
```

The calling hook does not hear its own call, and `next.origin` names the caller: the plugin, its tier, and where the host can tell, the `agentId` and `tool_use_id` it was made in[^cc-2-1-337-types][^cc-2-1-337-reference]. A person's hooks do not hear calls an organization's mod makes[^cc-2-1-337-types].

`state.set` is how one plugin changes another's value: match `plugin` and `key`, and pass `next` another `value`. See [`$.state`](/state/session-state.md).

Some calls, such as `$.command.run` and `$.config.set`, raise the matching engine event (`command.run`, `config.set`) instead.

### Gating

A call on `$` is a gating site. A guard that fails is skipped and the call goes on, unless its `.catch` answers `{ deny }`[^cc-2-1-337-types]. Since 2.1.292, a `state.set` or `env.set` hook that denies *after* calling `next(e)` is reported as failed, not as a refusal[^claude-code-changelog].

## `classic.<Event>`

Each settings hook event is hookable as `classic.<Event>`: `classic.Stop`, `classic.SessionEnd`, `classic.PostToolUse` and the rest. It fires wherever the engine runs that classic hook, whether or not one is configured[^cc-2-1-337-types].

- **Input**: the classic hook's whole stdin, base fields such as `transcript_path` and `cwd` included. `classic.PreToolUse` alone differs: its `e` is the tool call's envelope[^cc-2-1-337-types].
- **Result**: the fields of the classic hook's JSON output, each event reading its subset: `block`, `preventContinuation`, `stopReason`, `additionalContext`, `sessionTitle` and others[^cc-2-1-337-types].
- **Order**: managed settings hooks first, then hooks modules, then the other settings hooks as core. A managed block ends the chain above every module[^cc-2-1-337-types].

Permission answers at `classic.PreToolUse` and `classic.PermissionRequest` are excluded from this bundle.

## Pitfalls

- Before 2.1.293, a mod's `classic.*` hooks were skipped while the hooks worker restarted[^claude-code-changelog].
- A field of the wrong shape in a classic answer fails the hook, which is skipped[^cc-2-1-337-types].
- A guard on calls on `$` is best effort for paths: check a resolved `realPath` against an allow-list rather than deny spellings[^cc-2-1-337-reference].

Related: [Answering an event](/events/answering.md), [engine.create](/events/engine-create.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
