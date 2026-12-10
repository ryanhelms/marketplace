---
type: Pattern
title: "Pattern: add a noun to $ for other mods"
description: "Adding a noun such as $.browser or $.cacheTax in engine.create so other mods can call this mod, and serving the noun's methods from this mod's own hooks, as terminal-browser and cache-tax do."
tags: [mods, community, integration, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-cache-tax
    resource: https://github.com/karanb192/cache-tax
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: add a noun to $ for other mods

A mod can give other mods an API of its own: a new noun on `$`. Two community mods do this in `engine.create`, in two different ways.

## How it works

1. Hook `engine.create` in the one accepted form: await `next(e)`, then return the object beneath spread with your noun added.[^cc-2-1-337-types]
2. Give the noun methods. Each method of a declared plugin noun is also an event named `<noun>.<method>`, so hooks can hear and answer calls to it.[^cc-2-1-337-types]
3. Ship the noun's types in a `.d.ts` named by `types` in `plugin.json`, declaring it on `EngineInterface`, so callers get checked calls ([engine.create](/events/engine-create.md)).

## Two ways to serve the methods

- **Answer from your own hooks.** terminal-browser adds a `browser` noun with `open` and `close`. The functions on the noun only throw. The real work is in `browser.open` and `browser.close` hooks in the same mod, which return `{ value }`. A comment in the code explains why: inside `engine.create` the mod cannot hand `$` or `next`'s result to its own functions, but an event hook gets a full `$`.[^community-terminal-browser]
- **Close over the layer beneath.** cache-tax adds `cacheTax.status()`, a function that reads the mod's own state and uses the clock from the `$` it was built on.[^community-cache-tax]

A sketch of the first way, from the types:

```ts
const tally = { bump: (): number => { throw new Error('served by hooks') } }
on('engine.create', async ($, e, next) => {
  const beneath = await next(e)
  return { ...beneath, tally }
})
on('tally.bump', async ($) => { const n = (((await $.store.get('n')) as number) ?? 0) + 1; await $.store.set('n', n); return { value: n } })
```

The noun is built outside the hook, because validate refuses a literal as a noun's value. Run `claude plugin validate` on your module; it reads the hook's text, and only the accepted form passes.

## Limits

- `engine.create` takes one hook per module, with one `next` and no branches. Other shapes fail validate.[^cc-2-1-337-types]
- At `engine.create`, `$` is an empty table; do not call it there.[^cc-2-1-337-types]
- Replacing a noun another plugin added fails in any tier.[^cc-2-1-337-types]
- A mod that calls your noun must list your plugin under `dependencies`. Without that, the noun may be missing; check before you call it.

## Builds on

- [engine.create](/events/engine-create.md)
- [Calls on $ and classic events](/events/calls-and-classic.md)
- [Answering an event](/events/answering.md)

[^community-terminal-browser]: terminal-browser at 866db6bf, `claude-code-plugin/hooks/register.tsx`, read 2026-12-09.
[^community-cache-tax]: cache-tax at e9446e02, `hooks/register.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `engine.create`, `NounEventOf`, `PluginNoun`.
