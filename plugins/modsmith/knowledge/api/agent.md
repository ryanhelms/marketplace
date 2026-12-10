---
type: Reference
title: "$.agent: subagent types and spawning"
description: "How a mod registers a subagent type, spawns or forks a subagent, runs a tool as an agent, and reads the session's agents and limits."
tags: [mods, api, agent, subagents]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.289", "2.1.296", "2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# $.agent: subagent types and spawning

Use `$.agent` to add a subagent type the model can delegate to, or to start a subagent yourself. A type is registered as `<plugin>:<name>`, the same way an `agents/<name>.md` file in the plugin declares one.[^cc-2-1-337-reference]

## Methods

| Call | Returns |
| --- | --- |
| `register(spec: AgentSpec)` | `{ agent, dispose }`: the full type name and a remover |
| `spawn(args: AgentSpawnArgs)` | `{ model, agentId }` once the subagent starts, or `{ deny }` |
| `call({ tool, input, agentId? }, { signal? })` | the tool's result as that agent's own call, or `{ deny }` |
| `list()` | `AgentInfo[]`: `id`, `description`, `type`, `status`, `parentId?` |
| `limits()` | `AgentLimits`: `concurrent`, `depth`, `isBackgroundEnabled` |

[^cc-2-1-337-types]

## Registering a type

`AgentSpec` needs `name`, `description` (when to delegate) and `prompt` (the agent's whole system prompt). It also takes the other fields of an agent definition, such as `tools`, `disallowedTools`, `model`, `effort`, `mcpServers`, `maxTurns`, `skills`, `background`, `omitClaudeMd` and `isolation`.[^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  await $.agent.register({
    name: "summarizer",
    description: "Summarizes one file in five lines.",
    prompt: "You summarize the file you are given in five lines.",
    tools: ["Read"],
  })
  return next(e)
})
```

## Spawning

`spawn` takes `prompt`, and optionally `description`, `subagentType`, `model`, `name`, `cwd` and `parentAgentId`. It runs in the background. Its answer is the subagent's `turn.complete`, which you match by `e.agentId`. With `subagentType: "fork"` and a `parentAgentId`, the new agent starts from that agent's conversation.[^cc-2-1-337-types]

## Limits

- `register` rejects until the session binds, so call it in `session.start`.[^cc-2-1-337-types]
- A spawn made while handling a subagent's event counts one level deeper, and the engine refuses it past the depth cap.[^cc-2-1-337-types]
- An `agent.offer` hook that answers `{ isOffered: false }` hides a type from the model, while your own `spawn` still runs it.[^cc-2-1-337-reference]
- `dispose()` (2.1.333) lets running agents finish and does nothing after a reload.[^claude-code-changelog]

## Pitfalls

- A subagent's events reach your own hooks too. A hook that spawns on an event its subagent also raises can loop; check `next.origin.plugin` and `e.agentId`.[^cc-2-1-337-types]
- A shipped agent name written as a literal may register without the prefix. Read the name from the answer.[^cc-2-1-337-reference]
- Before 2.1.333 a spawn's `cwd` was ignored; now the subagent runs there or the spawn is refused with a reason.[^claude-code-changelog]
- 2.1.296 refuses `register` from a hook still running after a reload.[^claude-code-changelog]
- `AgentSpec.permissionMode` and how an agent's report passes auto mode's review are excluded from this bundle.

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
