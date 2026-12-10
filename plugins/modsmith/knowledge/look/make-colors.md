---
type: Technique
title: "Making colors with makeColors"
description: "How to build a theme's colors from a few anchors and roles with the bundled make-colors.js, read its problems list, and follow look.md's guidance on what a good palette looks like."
tags: [mods, look, theme, colors, make-colors]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
sources:
  - id: cc-2-1-337-look
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/look.md
  - id: cc-2-1-337-examples
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/examples
---

# Making colors with makeColors

Never write a theme's `colors` by hand. It is about 100 colors per mode under design-system names you cannot guess, and a wrong name paints nothing and says nothing. Instead copy `make-colors.js` and `make-colors.d.ts` from the skill's folder into your mod's `hooks/` folder, leave them unchanged, and call `makeColors`.[^cc-2-1-337-look]

## Inputs

`makeColors({ label, roles, light, dark, codeTheme?, contrast?, only? })` returns `{ theme, problems }`. Pass `theme` as `colors` to `$.theme.set`. Every color is six-digit hex.[^cc-2-1-337-look]

- **Anchors**, per mode under `gray.anchors`. `surface-0` (the page) and `text-primary` are required. Optional: `surface-1` (cards), `surface-2` (panels), `surface-3` (menus), `text-secondary`, `text-muted`. `surface-0` is the darkest surface in both modes, and each later one is as light or lighter. If you set both `surface-2` and `surface-3`, they must be equal in light mode. Missing anchors are filled in.
- **Roles**: `accent`, `danger`, `success`, `warning`, `pro`. The design system keeps the hue and sets the lightness. Code takes its colors from them: keywords from `accent`, strings from `success`, and so on.
- **`git`** inside a mode, beside `gray`: `added`, `removed`, `modified`, `merged`, `closed`, `conflicting`, `draft`. A top-level `git` throws.
- `codeTheme: { light, dark }` names a highlighting theme; `contrast: 'more'` strengthens borders and focus rings; `only: 'dark'` builds one mode.

```ts
const { theme, problems } = makeColors({
  label: 'Moss',
  roles: { accent: '#3f6f5a', danger: '#a8402f', success: '#4f7d38', warning: '#a5741a', pro: '#6a5490' },
  dark: { gray: { anchors: { 'surface-0': '#161b17', 'surface-3': '#232a24', 'text-primary': '#e6ece4' } } },
})
```

Any mode, role or git color you omit keeps the app's value.

## Reading problems

`makeColors` throws on a color it cannot use and says what to change. Contrast issues go in `problems`, as plain lines. Keep fixing until no line begins with "Desktop won't paint this theme". Any such line means Desktop drops the entire theme. Most often a dark-mode `surface-3` is too light for muted text: keep it close to `surface-0`. Other lines still paint, so an empty list is not the goal.[^cc-2-1-337-look] The bundled `look.ts` toasts that one line while you build.[^cc-2-1-337-examples]

## What good looks like

- **Tint the grays.** Base every surface on the look's hue, with neighbors a few percent of lightness apart.
- **Words come first.** `text-primary` at 7:1 or better on each surface; `text-muted` at 4.5:1 on `surface-0` and `surface-2`.
- **Keep meaning.** `danger` stays red, `success` green, `warning` amber, tuned toward the look.
- **Both modes**, unless the idea cannot work. Make dark a second version of the idea, not an inversion.
- **Your own art.** The spirit of a place or era, never a company's logo, artwork or font.[^cc-2-1-337-look]

## Pitfalls

- Copy the file again when Claude Code updates, and rerun `makeColors`: an old copy falls behind, and an update can retire a color or trip the contrast check.[^cc-2-1-337-look]
- Writing an anchor name such as `surface-0` straight into `colors.inputs` paints nothing. `checkColors(colors)` from the same file names each bad key.
- Four message colors (`bg-user-message` and its siblings) go into `colors.inputs.light` and `.dark` after `makeColors`, which does not take them. See [Message style](/look/theme-style.md).

[^cc-2-1-337-look]: Claude Code 2.1.337, plugin-authoring look.md, "colors", "What good looks like" and "What fails with no error".
[^cc-2-1-337-examples]: Claude Code 2.1.337, examples/look.ts.
