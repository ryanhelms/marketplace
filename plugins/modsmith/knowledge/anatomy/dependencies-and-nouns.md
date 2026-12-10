---
type: Pattern
title: "Plugin dependencies and noun contracts"
description: "A plugin that adds a $ noun ships its types as a self-contained contract file; a plugin that uses the noun lists the provider under dependencies and gets those types laid beside it."
tags: [mods, anatomy, dependencies, contracts, nouns]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.243"]
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Plugin dependencies and noun contracts

When one mod adds a noun to `$` in [engine.create](/anatomy/engine-create-nouns.md), other mods can call it. Two pieces make that typed and ordered: the provider's contract file, and the caller's `dependencies` list.[^cc-2-1-337-reference]

## The provider's contract

The provider writes one self-contained `.d.ts`, usually `types/index.d.ts`, and names it in `plugin.json` as `"types": "./types/index.d.ts"`. The file:[^cc-2-1-337-types]

- exports the noun's types at its top level
- declares the noun on the engine's interface
- has no `import` or `reference`
- leads every exported name with the noun's PascalCase name

```ts
// types/index.d.ts of the plugin "timer"
export type Timer = { start(label: string): Promise<TimerRun> }
export type TimerRun = { label: string; startedAt: number }

declare module 'claude-code' {
  interface EngineInterface { timer: Timer }
}
```

The provider's own hooks module imports these types from that file, so they are written in one place only.[^cc-2-1-337-reference] `claude plugin validate` checks the contract.[^cc-2-1-337-reference]

## The caller's dependencies

The caller never copies the contract. It lists the provider under `dependencies` in its own `plugin.json`. Each time the engine loads the caller from a folder it lays types in, it writes the provider's contract to `.claude-plugin/types/<plugin>/index.d.ts`. The noun is then typed on the caller's `$`, with nothing copied.[^cc-2-1-337-reference]

```ts
on('session.start', async ($, e, next) => {
  const run = await $.timer.start('build')
  $.ui.status(`timing ${run.label}`)
  return next(e)
})
```

## Order at start

A mod that calls a noun hears the first `session.start` only after its provider, and that provider's own providers, finish theirs. A later start, such as an enable or a reload, waits for nothing.[^cc-2-1-337-reference] `/plugin` lists the caller under the provider's `Used by`.[^cc-2-1-337-reference]

## Who hears the noun's calls

A hook on a noun's event can read who called it from `next.origin`. That includes `agentId` and `tool_use_id` where the host can tell; their absence proves nothing.[^cc-2-1-337-reference]

## Pitfalls

- Do not paste the provider's contract into the caller. It goes stale; the laid copy is refreshed at every load.[^cc-2-1-337-reference]
- Where your own contract declares a noun, `{ noun, ...beneath }` is TypeScript error TS2783, since the types say `beneath` always has it. Annotate the `const` as `Omit<EngineInterface, 'noun'>`; validate still reads the form.[^cc-2-1-337-reference]
- The 2.1.337 material does not spell out the JSON form of a `dependencies` entry. The changelog shows an entry can carry a `marketplace` field: before 2.1.243, such entries never resolved when both plugins were loaded with `--plugin-dir`.[^claude-code-changelog] Check `claude plugin validate` on your manifest rather than guessing the rest.

## Related

- [Type-check a mod](/testing/type-checking.md)
- [The files of a mod](/anatomy/files-of-a-mod.md)

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "The types are the reference".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts, header.
[^claude-code-changelog]: Claude Code changelog, 2.1.243.
