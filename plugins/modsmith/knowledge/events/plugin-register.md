---
type: Reference
title: "plugin.register"
description: "The plugin.register event: a hooks module about to join the chain, and how a hook admits it, refuses the whole plugin, or keeps some of its parts out."
tags: [mods, events, plugins, gating]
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

# plugin.register

`plugin.register` fires once for each hooks module about to join the chain: at load, once the set is folded and built and nothing is swapped in yet, and again at reload. The engine itself allows every module[^cc-2-1-337-types]. A hook here acts as a judge over other plugins: it can refuse a plugin outright or keep some of its parts out.

The judges are the plugins admitted before this one, plus the binary's own. Their `$` is whole while they judge[^cc-2-1-337-types].

## Input

| Field | Meaning |
| --- | --- |
| `name` | The plugin's name from its own `plugin.json` |
| `tier` | Where its hooks would stand: `prepend`, `user`, `append` or `builtin`, never `core` |
| `root` | Its absolute folder, or `builtin` |
| `version` | Its manifest's version, when stated |
| `provenance` | `<name>@<marketplace>`, `<name>@inline` (a `--plugin-dir`), or `<name>@builtin` |
| `requiredByOrganization` | True where the host app said an organization requires it; grants nothing |
| `uses` | What its module hooks and calls, as scanned |
| `provides` | Every part it ships: `modules`, `hooks`, `mcpServers`, `lspServers`, `monitors`, `skills`, `commands`, `agents`, `outputStyles`, `themes`, `workflows`, `bin` |
| `unread` | Kinds whose list may be short because something could not be read |
| `hosts` | The network hosts it names and the parts that could reach others |

## Result

`next(e)` resolves to `{ allow: true }`. A hook may answer `{ refuse: reason }` instead[^cc-2-1-337-types]. A refused plugin does not load at all: no hooks, no nouns, no tools or commands, and none of its MCP servers, skills, agents, themes or `bin/`. The debug log names who refused and why.

## Keeping parts out

Pass `provides` on with entries removed, and only those parts stay out while the rest load[^cc-2-1-337-types]:

```ts
on('plugin.register', { tier: 'user' }, ($, e, next) =>
  e.unread.length > 0
    ? { refuse: `could not read: ${e.unread.join(', ')}` }
    : next({ ...e, provides: { ...e.provides, skills: [] } }),
)
```

The list you pass must be a subset, by value, of the one received. Narrowing `themes` or `bin` is refused[^cc-2-1-337-types]. What loads is what every mod's `next` left in, so a later allow widens nothing. Settings are not listed, so narrowing leaves them on.

## Gating

`plugin.register` is a gating site. A judge that fails is skipped and the module joins, so give it a `.catch` that answers `{ refuse }` when `next.called` is false[^cc-2-1-337-types][^cc-2-1-337-reference].

## Pitfalls

- A part that is not listed in `provides` cannot be removed. A mod that must see every part should refuse a plugin whose `unread` is not empty[^cc-2-1-337-types].
- A kind whose entries pass 131,072 characters of JSON shows in `unread` with an empty list; `modules` never does[^cc-2-1-337-types].
- Hooking this event makes every module hear `session.start` again at each reload[^cc-2-1-337-types].
- The engine's `plugins` state value leaves out a plugin a `plugin.register` hook refused or has yet to judge[^cc-2-1-337-types].

Related: [engine.create](/events/engine-create.md), [Answering an event](/events/answering.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
