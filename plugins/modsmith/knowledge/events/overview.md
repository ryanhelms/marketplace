---
type: Reference
title: "Every event a hook can take"
description: "The full list of events a hooks module can hook in build 2.1.337, grouped by area, each with a one-line purpose."
tags: [mods, events, reference]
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

# Every event a hook can take

A hook takes one event, named in `on(event, matcher?, hook)`. The types build the full map, `EventOf`, from four parts: the engine's own events, the calls on `$`, the classic settings hooks, and the methods of nouns other plugins add[^cc-2-1-337-types]. Use this page to find the event for a job, then read its own concept or its doc comment in the types.

A pattern can also be a glob (`*`, `tool.*`, `classic.*`) or a negation (`!tool.describe`)[^cc-2-1-337-types]. How a hook answers is in [Answering an event](/events/answering.md).

## Engine events

| Area | Event | What it is for |
| --- | --- | --- |
| Tools | `tool.call` | Block, rewrite or watch a tool call |
| | `tool.check` | The permission verdict; a hook may tighten it |
| | `tool.judge` | Auto mode's classifier; excluded from this bundle |
| | `tool.run` | An allowed call about to run |
| | `tool.describe` | A tool's description as the model sees it |
| | `tool.offer` | Whether a tool is offered to the model |
| Prompt | `prompt.submit` | Rewrite or drop a submitted prompt |
| | `prompt.fill` | Text put in the prompt box as a draft |
| | `prompt.suggest` | The dim Tab-to-take suggestion |
| | `prompt.edit` | A typed edit or paste in the box |
| | `prompt.change` | The box changed without a typed edit |
| | `prompt.autocomplete` | Typeahead rows for the token at the cursor |
| | `prompt.section` | One named system prompt section |
| | `prompt.context` | Context blocks of the first message |
| | `prompt.compose` | The whole system prompt, as sections |
| | `prompt.attachment` | A message the engine injects by itself |
| | `prompt.mention` | A file named after `@` |
| | `skill.prompt` | A skill's expanded prompt |
| | `attribution.text` | Commit and pull request attribution text |
| Commands | `command.run` | A slash command about to run |
| | `command.describe` | A command's typeahead and `/help` line |
| | `config.set` | A `/config` row about to change |
| | `config.describe` | A `/config` row's label and description |
| Session | `session.start` | A plugin's start, before the first prompt |
| | `session.receive` | A delivery reaching the session |
| | `session.append` | A row the conversation keeps |
| | `session.send` | A message leaving for another agent |
| | `session.compact` | Compaction about to run |
| | `session.load` | The conversation about to be swapped |
| | `session.attach` | A remote client joins |
| | `session.detach` | A remote client leaves |
| | `session.measure` | Usage moved after a turn |
| | `session.stop` | The person pressed Stop |
| | `session.state` | Busy, waiting or idle |
| | `session.end` | The session (or this plugin) ends |
| Turns | `turn.start` | A model turn begins |
| | `turn.step` | One model request; streams |
| | `turn.complete` | A model turn ended |
| Agents | `agent.offer` | An agent type offered to the model |
| | `agent.spawn` | An agent about to start |
| | `agent.report` | An agent's report reaching its parent |
| Drawing | `ui.render` | Draw or rewrite a component |
| | `ui.resolve` | A surface's element table, at load |
| | `ui.press`, `ui.input`, `ui.select` | A drawn control was used |
| | `ui.message`, `ui.fault` | A `Client` posted or failed |
| | `ui.pointer`, `ui.scroll`, `ui.focus`, `ui.key` | Pointer, scroll, focus and keys |
| | `ui.tip`, `ui.offer` | Spinner tips and built-in hint toasts |
| Plugins | `plugin.register` | Admit or refuse a hooks module |
| | `engine.create` | Add nouns to `$`, or withhold them |
| Telemetry | `telemetry.log`, `telemetry.mark` | Records and feature marks |
| Version control | `vcs.detect`, `vcs.diff`, `vcs.isolate`, `vcs.list`, `vcs.status`, `vcs.release` | Which system a folder uses, and its working copies |

## Calls on `$` as events

Many calls on `$` cross to the host as events of the same name, so a hook above the caller can pass, rewrite, refuse (`{ deny }`) or answer (`{ value }`) them[^cc-2-1-337-types]. See [Calls on `$` and classic events](/events/calls-and-classic.md). They are grouped by noun:

- `model.*`, `audio.*`, `mcp.*`: model completions, sound, MCP calls.
- `session.*` reads (`session.id`, `session.messages`, `session.info` and more), and `turn.abort`.
- `prompt.read`, `prompt.paint`; `tool.list`, `tool.register`; `command.list`, `command.register`; `config.list`; `agent.list`, `agent.limits`, `agent.register`, `agent.call`.
- `ui.*` calls (`ui.toast`, `ui.status`, `ui.open`, `ui.notify` and more), `theme.set`, `theme.clear`.
- `fs.*`, `store.*`, `state.get`, `state.set`, `clock.*`, `http.fetch`, `process.*`, `settings.read`, `env.get`, `env.set`, `wasm.compile`.

Some calls on `$`, such as `$.command.run` or `$.config.set`, raise the matching engine event instead.

## Classic events and plugin nouns

Each settings hook event is hookable as `classic.<Event>`, `e` being what that hook gets on stdin[^cc-2-1-337-reference]. The events are `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PostToolBatch`, `PermissionRequest`, `PermissionDenied`, `UserPromptSubmit`, `UserPromptExpansion`, `SessionStart`, `SessionEnd`, `Setup`, `Stop`, `StopFailure`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `PreModelSwitch`, `PostModelSwitch`, `Notification`, `MessageDisplay`, `InstructionsLoaded`, `ConfigChange`, `CwdChanged`, `DirectoryAdded`, `FileChanged`, `Elicitation`, `ElicitationResult`, `Interrupt`, `PreSkillShellCommand`, `TaskCreated`, `TaskCompleted`, `TeammateIdle`, `WorktreeCreate`, `WorktreeRemove`.

A noun another plugin adds in `engine.create` makes each of its methods an event too, answered `{ value }` or `{ deny }`[^cc-2-1-337-types]. See [engine.create](/events/engine-create.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-reference]: [Claude Code 2.1.337: plugin-authoring reference.md](/sources/cc-2-1-337-reference.md)
