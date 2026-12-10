---
type: Pattern
title: "Pattern: a band row that shares the band"
description: "An AbovePrompt hook that yields to surveys, draws only when it has news, keeps other rows with next(e) and offers a Hide button, as agent-standup-band, ribbon, claude-carbon and remctl do."
tags: [mods, community, views, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-agent-standup-band
    resource: https://github.com/Atoll92/agent-standup
  - id: community-ribbon
    resource: https://github.com/robonuggets/ribbon
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: community-remctl
    resource: https://github.com/viticci/remctl
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: a band row that shares the band

The band above the prompt belongs to everyone: the engine, surveys and every plugin. Well-behaved community bands follow four habits so they never crowd others out.

## The four habits

1. **Yield to a survey.** When `e.props.hasSurvey` is true, return `next(e)` at once.[^cc-2-1-337-types]
2. **Pass when there is nothing to say.** Draw only when the data has news. An empty band costs the person a row.
3. **Keep what is below.** When a hook does draw, it awaits `next(e)` first and places that tree under its own, so rows from the engine and from other plugins stay.
4. **Let the person hide it.** A plain `Button` sets a module flag and invalidates. The flag clears when the news changes.

## How the mods differ

- **agent-standup-band** shows up to three sessions that wait for the person, then "and N more". Its Hide button stores the keys of the waits it hid, so a new wait brings the band back.[^community-agent-standup-band]
- **ribbon** always draws, but folds its card: Hide and Show toggle a stored choice per cache state, and the terminal stays folded because the card is a picture.[^community-ribbon]
- **claude-carbon** draws its band only on the terminal and only while the person turned it on with a command. When `next(e)` returns nothing, it returns its own row alone.[^community-claude-carbon]
- **remctl** draws its band only while its pane is closed, so the same list never shows twice.[^community-remctl]

## Limits

- The band is capped at half the terminal's rows, prompt included. A tree taller than `e.props.maxRows` scrolls.[^cc-2-1-337-types]
- Size text to `e.props.bodyColumns`, not to the viewport, and truncate long lines.
- Another plugin can hide your row with an `AbovePromptList` hook. Do not count on being seen.

## Builds on

- [AbovePrompt and AbovePromptList](/ui/above-prompt.md)
- [Button and Link](/ui/buttons-and-links.md)
- [The ui.render hook](/ui/render-hook.md)

[^community-agent-standup-band]: agent-standup at 42f4b555, `plugin-band/hooks/register.tsx`, read 2026-12-09.
[^community-ribbon]: ribbon at eecb8f9e, `hooks/register.tsx`, read 2026-12-09.
[^community-claude-carbon]: claude-carbon at ffeb97f5, `hooks/mod/register.tsx`, read 2026-12-09.
[^community-remctl]: remctl at b183f017, `plugins/claude-code/hooks/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `AbovePrompt` props `hasSurvey`, `maxRows`, `bodyColumns`.
