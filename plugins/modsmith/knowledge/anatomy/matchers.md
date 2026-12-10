---
type: Reference
title: "Matchers"
description: "The optional second argument to on is a partial of the event input; scalars compare with ===, RegExps test strings, arrays mean any-of, and plugin is a default key."
tags: [mods, anatomy, on, matcher]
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
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# Matchers

A matcher narrows which inputs reach a hook. Pass it between the pattern and the hook: `on(event, matcher, hook)`. It describes the shape of the `e` you want, as a partial object at any depth.[^cc-2-1-337-types]

```ts
on('tool.call', { tool: 'Bash', command: /^git push/ }, ($, e, next) => {
  $.ui.toast('pushing')
  return next(e)
})
```

## The four kinds of value

| Matcher value | Matches when |
| --- | --- |
| a string, number, boolean or `null` | the field is `===` to it |
| a RegExp | the field, read as a string, passes the test |
| an array | any one of its items matches |
| an object | it is a partial of the field, which must be an object |

[^cc-2-1-337-types]

## Narrowing types

A matcher on `tool` narrows `e` in TypeScript. After `{ tool: 'Edit' }`, `e.file_path` is typed. The examples use this: one hook matches `Edit` and reads its path, another matches `Bash` and reads its command.[^cc-2-1-337-examples]

## The default plugin key

Some events carry a `plugin` field set by the engine, such as a press on a mod's button or a row in the band. On those events a matcher without `plugin` is read as naming the hook's own plugin. Write `plugin: '*'` to hear every plugin. A plugin's own render site is heard only by a matcher that names `plugin`.[^cc-2-1-337-types]

## Components heard only by name

At `ui.render`, the `Ask` and `CommandRow` components are heard only when the matcher's `component` names them as a string, alone or in a list without `'*'`.[^cc-2-1-337-types]

## Pitfalls

- `{ command: { startsWith: 'p4' } }` never matches a string. An object matcher is a partial of an object, not a string operation. Use a RegExp: `{ command: /^p4/ }`.[^cc-2-1-337-types]
- Where `e` is typed, a misspelt key or a wrong value type is a type error at the `on` call. Where a field is typed `unknown`, such as an MCP tool's input, the matcher is not checked.[^cc-2-1-337-types]

## Related

- [register and on](/anatomy/register-and-on.md)
- [The hook shape and next](/anatomy/hook-shape-and-next.md)

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `Matcher` and `MatcherData`.
[^cc-2-1-337-examples]: Claude Code 2.1.337, plugin-authoring examples: tool-call.ts.
