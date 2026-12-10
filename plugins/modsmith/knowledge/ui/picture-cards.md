---
type: Technique
title: "Picture cards: a Button holding Box and Image"
description: "How a Button that holds a Box, an Image or a still Svg becomes one pressable card, what it may contain, and how each surface draws it."
tags: [mods, ui, Button, Image, card]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
since: "2.1.337"
sources:
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Picture cards: a Button holding Box and Image

Put a `Box`, an `Image` or a still `Svg` inside a `Button` and the whole thing becomes one control: a card. Use it for a gallery of tiles, a list of recent files with thumbnails, or any choice that reads better as a picture. Cards arrived in 2.1.337.[^claude-code-changelog]

## How it draws

The card's children stack as a block. It is named by its `label`, or else by its texts and `alt`s.[^cc-2-1-337-reference]

| Surface | Draws |
| --- | --- |
| desktop | grows its button around the card, with no chrome (like `plain`) |
| terminal | the card, with a bar at its left marking the focus |
| vscode, mobile | the label alone |

Every surface also falls back to the label where the card would paint nothing. So a card holding only an `Svg` needs a `label`.

```tsx
const { Box, Button, Image, Text } = $.ui.resolve(e)
return (
  <Box flexDirection="row" gap={2}>
    {shots.map(shot => (
      <Button key={shot.id} label={shot.name} onPress={() => openShot(shot.id)}>
        <Box flexDirection="column">
          <Image source={{ png: shot.png }} columns={16} rows={6} alt={shot.name} />
          <Text dimColor>{shot.name}</Text>
        </Box>
      </Button>
    ))}
  </Box>
)
```

## What a card may hold

- Strings, `Text`, `Box`, `Image` and a still `Svg`. Any other element inside a Button is refused.[^cc-2-1-337-reference]
- A `Box` inside may not scroll, blur, be absolute, have an offset or negative spacing, or use a hover `display`.
- A card needs a `key` or a `label`. Its address must not come from text that changes.

Above the question dialog, a card counts as many rows as it holds.[^cc-2-1-337-reference]

## Pitfalls

- **Surfaces disagree in the sources.** The 2.1.337 changelog line describes cards "in the terminal". reference.md also describes a desktop drawing. Test on each surface you target.[^claude-code-changelog]
- An `Image` draws its `alt` where the terminal has no graphics protocol, and VS Code and mobile always draw the `alt`. The card still works there, by its label. See [Media elements](/ui/media-elements.md).
- The `ImageProps` type requires `columns`, `rows` and `alt` on every `Image`.[^cc-2-1-337-types]
- A card is still a Button: its press raises `ui.press` with the card's `key`. See [Buttons and links](/ui/buttons-and-links.md).

[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render", the Button paragraph.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ButtonProps`, `ImageProps`.
[^claude-code-changelog]: Claude Code changelog, 2.1.337: picture cards.
