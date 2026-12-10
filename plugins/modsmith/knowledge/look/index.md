# Look

How a mod changes the look of a session in the desktop and mobile apps: colors, backdrops, glass, message style and sound.

## Setting a look

- [Setting a theme with $.theme.set](/look/theme-set.md) - one call at `session.start`, `isDrawn`, and what fails with no error.
- [Making colors with makeColors](/look/make-colors.md) - anchors, roles, the problems list and what a good palette looks like.

## Behind the chat

- [Backdrops and moving scenes](/look/backdrops-and-scenes.md) - a `Backdrop` hook drawing an animated Svg or Shader, and its limits.
- [Still grounds and frosted glass](/look/grounds-and-glass.md) - color, gradient and vector grounds, and glass over a scene.

## Rows and sound

- [Message style: restyling the conversation's rows](/look/theme-style.md) - bubbles, type and tool rows with no render hook.
- [Theme sound: ambience and audio cues](/look/theme-sound.md) - an ambience and cues made from numbers, with a fallback for older builds.

## Patterns from Anthropic's plugins

- [Pattern: per-project themes (theme-examples)](/look/per-project-themes.md) - one choice per project or session, kept in `$.store` and reapplied each session.
