---
type: Technique
title: "JSX, h and surfaces"
description: "JSX in a hooks module compiles against the global h, and the elements come from $.ui.resolve(e), a table that differs per surface: terminal, desktop, vscode or mobile."
tags: [mods, anatomy, jsx, ui, surface]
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

# JSX, h and surfaces

A mod draws with JSX. The JSX compiles against two globals the engine provides, `h` and `Fragment`. The elements themselves are not globals: each `ui.render` hook gets them from `$.ui.resolve(e)`.[^cc-2-1-337-skill]

```tsx
on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
  const { Box, Text } = $.ui.resolve(e)
  return (
    <Box>
      <Text>Drawn on {e.surface}</Text>
    </Box>
  )
})
```

## Why resolve per event

Claude Code draws on four surfaces. `e.surface` says which one this render is for: `terminal`, `desktop`, `vscode` or `mobile`.[^cc-2-1-337-skill] Each surface has its own element table, so `$.ui.resolve(e)` hands back the constructors that surface accepts. Narrowing `e.surface` in code narrows the table in TypeScript too.[^cc-2-1-337-reference]

Examples of differences in 2.1.337:[^cc-2-1-337-reference]

- `mobile` and `vscode` have no `Client`.
- `terminal` has no `Svg`, but it alone has `Raster`.
- `Shader` is for a `desktop` or `mobile` backdrop.
- `Progress` and `Image` exist on every surface, so a tree built on them works everywhere.

## Compiler settings

Use `"jsx": "react"`, `"jsxFactory": "h"` and `"jsxFragmentFactory": "Fragment"`. The `tsconfig.json` in the types file's header carries these, and so does the one the engine lays beside a mod it loads. Leave the DOM out of `lib`: the environment has none, and the DOM's `Text` would shadow the element.[^cc-2-1-337-types] See [Type-check a mod](/testing/type-checking.md).

## Pitfalls

- Do not assume a surface. Write one tree that works on all four, or branch on `e.surface`. Tests should mount the component on each surface they claim to support.[^cc-2-1-337-reference]
- An element a surface does not have, or a prop it refuses, makes the tree invalid. That hook is skipped alone and the transcript (while hot reloading) or the debug log names the reason.[^cc-2-1-337-skill] See [Failure lines and the debug log](/testing/failure-lines-and-debug.md).
- Older Claude Code builds refuse newer props. Give such a hook a `.catch` that draws without them.[^cc-2-1-337-reference]

## Related

- [The $ interface and the module's sandbox](/anatomy/dollar-interface.md)
- [Hook failure, budgets and .catch](/anatomy/hook-failure-and-catch.md)

[^cc-2-1-337-skill]: Claude Code 2.1.337, plugin-authoring SKILL.md.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md: "Drawing: ui.render".
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts, header.
