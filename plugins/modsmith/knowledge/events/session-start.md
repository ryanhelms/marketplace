---
type: Reference
title: "session.start"
description: "When session.start fires for a mod, what its input and result hold, and what to do in it: register commands and tools, open panes, set a theme."
tags: [mods, events, session, lifecycle]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.334", "2.1.335"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# session.start

`session.start` is where a mod sets itself up: register slash commands and tools, open a pane, set a theme. It fires once per process for each loaded plugin, before the first prompt, and again at each fresh load of that plugin[^cc-2-1-337-types].

## When it fires

- At process start, before the first prompt. This first one is awaited, so a tool registered here is listed by turn one[^cc-2-1-337-types].
- At a later fresh load: the plugin is enabled, the hooks worker restarts, or the mod reloads. A later one runs that plugin's hooks alone[^cc-2-1-337-types].
- Never for `/clear`. A clear raises `session.end` with `reason: 'clear'` and no new start[^cc-2-1-337-types].

A reload runs `register` and then `session.start` again; `$.state` and `$.store` stay, module variables start over[^cc-2-1-337-skill].

## Input and result

| Field | Meaning |
| --- | --- |
| `cwd` | The session's directory, absolute |
| `surface` | Where it draws at start (`terminal`), or `null` under `-p` or the SDK |
| `isInteractive` | True when a person is at the prompt |

`next(e)` resolves to `{ cwd }`[^cc-2-1-337-types]. The event is for observing: do your work, then return `next(e)`. It is not a gating site, so nothing is refused here.

```ts
on('session.start', async ($, e, next) => {
  await $.command.register({ name: 'notes', description: 'Open the notes pane' })
  if (e.isInteractive) void $.ui.open({ id: 'notes', title: 'Notes' })
  return next(e)
})
```

The bundled pane example registers its command and opens its pane in this event[^cc-2-1-337-examples].

## Registering hooks here

Since 2.1.335 a mod may call `on()` inside its own `session.start` hook, for example after a fetch decides what to hook[^claude-code-changelog]. The new hook stands inside the plugin's earlier ones and stays even if this start then fails. A hook that must hear everything from the start still belongs in `register`[^cc-2-1-337-types].

## Order between plugins

At the first start, a plugin that calls another plugin's noun hears `session.start` only after that provider has finished its own[^cc-2-1-337-types]. A later start waits for nothing.

## Pitfalls

- After a reload, only changed modules hear a new start, unless some module hooks `engine.create` or `plugin.register`; then all do[^cc-2-1-337-types].
- A `classic.SessionStart` hook registered at the first start hears the start it missed, once, ahead of turn one[^cc-2-1-337-types]. Since 2.1.334 a plugin that finished loading after the session started also gets that replay, so a mod on that event can hear it twice; make the hook safe to run twice[^claude-code-changelog].
- Under `-p` and the SDK, `surface` is `null`: do not assume a terminal.

Related: [session.end, session.load and session state](/events/session-end-and-load.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
[^cc-2-1-337-examples]: [Claude Code 2.1.337: plugin-authoring examples](/sources/cc-2-1-337-examples.md)
[^claude-code-changelog]: [Claude Code changelog](/sources/claude-code-changelog.md)
