---
type: Reference
title: "The $ interface and the module's sandbox"
description: "A hooks module has no DOM and no Node; it reaches everything outside itself through $, spelled noun then method, such as $.ui.toast or $.fs.read."
tags: [mods, anatomy, dollar, sandbox]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# The $ interface and the module's sandbox

A hooks module runs in an environment of its own. It has no DOM and no Node. Everything outside the module, from the screen to files to the model, is reached through `$`, the first parameter of every hook.[^cc-2-1-337-skill]

## Noun, then method

Every call on `$` is spelled noun first, then method:[^cc-2-1-337-skill]

```ts
on('session.start', async ($, e, next) => {
  const text = await $.fs.read('/tmp/greeting.txt')
  $.ui.toast(text)
  $.clock.after(5_000, () => $.ui.status(undefined))
  return next(e)
})
```

The nouns cover display (`ui`, `theme`), tools, agents, the model, MCP, files (`fs`), processes, the clock, audio, session state and the store, commands, the network and more. The skill's table maps each kind of ask to its noun.[^cc-2-1-337-skill] Each noun and method has a doc comment and an example in the types file.[^cc-2-1-337-reference]

## What the environment does give you

The module does have standard web APIs, such as `URL`, `TextEncoder`, `AbortController` and `crypto.subtle`, plus the JSX globals `h` and `Fragment`.[^cc-2-1-337-types] It does not have `require`, `process`, `fs` from Node, or `window`.

## Shapes are the engine's own

Results on `$` use the engine's shapes, not the Messages API's. For example, `$.session.messages()` answers rows of `{ role, text, toolUses }`, not content blocks. Read the types for the exact shape.[^cc-2-1-337-reference]

## Pitfalls

- A call on `$` that this build lacks does not stop the module from loading. It throws a `TypeError` where it is made, so a `try`/`catch` around it can fall back on an older build.[^cc-2-1-337-types]
- Do not reach for a Node module to read a file or run a command. Use `$.fs` or `$.process`.[^cc-2-1-337-skill]
- Values in module variables are lost at every reload. Keep what must last in `$.state` or `$.store`; see [What survives a reload](/anatomy/reload-and-shape.md).

## Related

- [The hook shape and next](/anatomy/hook-shape-and-next.md)
- [JSX, h and surfaces](/anatomy/jsx-and-surfaces.md)
- [Plugin dependencies and noun contracts](/anatomy/dependencies-and-nouns.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "The types are the reference".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts, header and `On`.
