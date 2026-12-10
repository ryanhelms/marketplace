---
type: Reference
title: "Box and Text: layout and words"
description: "The key props of Box (flex layout, spacing, borders, scrolling, hover, placement) and Text (color, weight, wrapping, maxLines), the two elements every tree is built from."
tags: [mods, ui, elements, Box, Text, layout]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.290", "2.1.299", "2.1.326"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Box and Text: layout and words

`Box` lays things out and `Text` holds words. Every surface has both, so most trees are only these two plus a few controls. A `Box` follows flexbox rules, as in Ink; sizes count in character cells.[^cc-2-1-337-types]

## Box

| Group | Props |
| --- | --- |
| Flex | `flexDirection`, `flexGrow`, `flexShrink`, `flexWrap`, `alignItems`, `alignSelf`, `justifyContent` |
| Spacing | `gap`, `columnGap`, `rowGap`, `margin*`, `padding*` |
| Size | `width`, `height`, `minWidth`, `minHeight` (cells or a percent string) |
| Frame | `borderStyle`, `borderColor`, `borderDimColor`, `backgroundColor` |
| Overflow | `overflow` (`visible` or `hidden`), `overflowX="scroll"`, `overflowY="scroll"` |
| Placement | `position: 'absolute'` with `top`, `left`, `right`, `bottom`; `anchor: 'above'` |
| Other | `key`, `display` (`flex` or `none`), `hover`, `mono`, `blur` |

Spacing takes a number of cells or a step name: `xs`, `sm`, `md`, `lg`, `xl`. The terminal and VS Code turn a step into cells; desktop and the phones use their own scale.[^cc-2-1-337-types]

A color prop takes a theme key such as `success`, `error` or `promptBorder`, which follows the person's theme, or a raw color like `"red"` or hex.[^cc-2-1-337-types] The `ThemeKey` type lists the keys, so an editor can complete them.

### Hover cards and glows

A keyed `Box` scopes `hover` styles. A `Box` drawn `position: "absolute"` with offsets paints over its surroundings without moving them, so `display: "none"` plus `hover: { display: "flex" }` makes a card that appears over a hovered glyph. A glow is a placed `Box` of fills with `blur` under sharp text: desktop softens it and other surfaces draw it sharp.[^cc-2-1-337-reference]

## Text

| Group | Props |
| --- | --- |
| Color | `color`, `backgroundColor`, `dimColor`, `inverse` |
| Type | `size` (`caption` to `title`), `weight`, `bold`, `italic`, `underline`, `strikethrough`, `mono`, `tabular` |
| Fit | `wrap` (`wrap`, `end`, `middle`, `truncate` and others), `maxLines`, `dir` |
| Other | `hover` |

Set `maxLines` to keep a `Text` to a few rows.[^cc-2-1-337-reference]

```tsx
<Box flexDirection="column" gap={1} borderStyle="round" paddingX={1}>
  <Text bold color="claude">Deploy</Text>
  <Text dimColor maxLines={2}>{summary}</Text>
</Box>
```

## Pitfalls

- A `borderStyle` the terminal does not know draws no border, and the debug log names the ten it knows (`single`, `double`, `round`, `bold` and so on).[^cc-2-1-337-reference]
- An older build refuses `overflowX`, `maxLines` and `wrap="clip"`, which arrived in 2.1.326. Add a `.catch` that draws without them.[^claude-code-changelog]
- `dimColor` text looked like plain text on dark ANSI and 16-color terminals before 2.1.299.[^claude-code-changelog]
- Theme keys as types (`ThemeKey`, `Color`) arrived in 2.1.290.[^claude-code-changelog]
- A `Box` inside a `Button` may not scroll, blur, be absolute or have an offset. See [Picture cards](/ui/picture-cards.md).

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `BoxProps`, `TextProps`, `Space`, `Color`, `ThemeKey`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^claude-code-changelog]: Claude Code changelog, 2.1.290, 2.1.299 and 2.1.326.
