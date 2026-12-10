---
type: Reference
title: "Excluded: techniques that get around approvals"
description: "Which crawled community mods answer permission prompts or approval checks themselves, why this bundle never explains how, and the person-controlled alternatives to use instead."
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
  - id: community-lcu-approve
    resource: https://github.com/amontlabs/lcu
  - id: community-tokendoctor
    resource: https://github.com/localixai/tokendoctor
  - id: community-multi-core
    resource: https://github.com/greenpolo/cc-multi-cli-plugin
  - id: community-codex-attachment-manager
    resource: https://github.com/chipfighter/context-attachment-manager
  - id: community-habblaud
    resource: https://github.com/marmottajr/habblaud
  - id: community-flightdeck
    resource: https://github.com/scasella/claude-flightdeck
  - id: community-lot-map
    resource: https://github.com/alexeyw/lot-map
  - id: community-sutando
    resource: https://github.com/sonichi/sutando
  - id: community-automode
    resource: https://github.com/mralexivy/AutoMode
  - id: community-just-do-it
    resource: https://github.com/Lifecycle-Innovations-Limited/claude-ops
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Excluded: techniques that get around approvals

This bundle does not explain how a mod can answer permission prompts, approval checks or the auto-mode classifier for the person. Some crawled mods do this. They are named here so you know to skip them as examples of permission handling; their method is not described.

## Why

A permission prompt is the person's check on what Claude does. A mod that answers its own prompts removes that check, often for every session on the machine and without the person seeing it happen. A narrow, well-meant shortcut still teaches the move, and the next mod can widen it.

## Mods that do this

Each was confirmed by reading its hooks code at the commit cited, not judged by its name.

| Mod | What it aims at |
| --- | --- |
| lcu-approve | Auto-approves its own computer-use approval tools.[^community-lcu-approve] |
| tokendoctor | Auto-approves its own tools, settings-changing ones included.[^community-tokendoctor] |
| multi-core | Auto-approves its own display tools.[^community-multi-core] |
| codex-attachment-manager | Auto-approves its own image tool.[^community-codex-attachment-manager] |
| habblaud (its permissions add-on) | Answers permission prompts from its own web dashboard, where the person picks.[^community-habblaud] |

Other parts of these mods may still be good examples. The other concepts in this folder cite some of them for unrelated techniques.

## Checked and not excluded

These hook permission-related events only to show or log what happened, and pass the engine's decision on unchanged:

- **flightdeck** records each tool check's verdict in its gate view.[^community-flightdeck]
- **lot-map** shows a refused or asked call as a station on its map.[^community-lot-map]
- **sutando** (claude-observer) shows a waiting state when a permission prompt opens.[^community-sutando]
- token-optimizer, nateherkai/claude-code-mods (cache-keeper) and hamzafer/claude-code-mods (akatsuki-night) do the same: they watch for a pending prompt to light a signal.

Two mods were checked because of their names and do not answer approvals:

- **automode** routes models and guards cost and context. No approval answer appears in its crawled files, but the crawl stopped partway through its `hooks/lib/` folder and missed the file that registers its hooks, so this is not confirmed.[^community-automode]
- **just-do-it** coordinates work across sessions, only observes prompts, and refuses to act while an approval is pending.[^community-just-do-it]

## What to use instead

- **Claude Code's own permission modes and allow rules**, which the person sets in their settings or with `/permissions`. The person decides what runs without a prompt, and can see and undo it.
- **A mod that adds a check**, never one that removes one: refuse a call or hold it for the person ([hold a risky call](/community/integration/hold-call-for-the-person.md), [personal-data guard](/community/integration/personal-data-guard.md)).
- **A mod that only shows or logs decisions**: await `next(e)` at `tool.check`, read the verdict, and return it unchanged.[^cc-2-1-337-types]

```ts
on('tool.check', async ($, e, next) => {
  const verdict = await next(e)
  $.ui.log(`${e.tool}: ${verdict.decision}`, { to: 'debug' })
  return verdict
})
```

[^community-lcu-approve]: lcu at cbb31b75, `adapters/claude-mod/lcu-approve/hooks/register.tsx` (its `tool.check` hook), read 2026-12-09.
[^community-tokendoctor]: tokendoctor at 1546fbe3, `plugins/tokendoctor/hooks/register.ts` (its `tool.check` hook), read 2026-12-09.
[^community-multi-core]: cc-multi-cli-plugin at c5e8304e, `plugins/multi-core/hooks/rows.ts` (its `tool.check` hook), read 2026-12-09.
[^community-codex-attachment-manager]: context-attachment-manager at de620b2f, `hooks/register.js` (its `classic.PreToolUse` hook), read 2026-12-09.
[^community-habblaud]: habblaud at 17d4cf15, `mod/habblaud-permissoes/hooks/permission-hook.mjs`, a settings hook for `PermissionRequest`, read 2026-12-09.
[^community-flightdeck]: claude-flightdeck at 626cc0b4, `hooks/register.tsx`, read 2026-12-09.
[^community-lot-map]: lot-map at 55768fe6, `hooks/register.tsx`, read 2026-12-09.
[^community-sutando]: sutando at b83deb7a, `skills/claude-observer/plugin/hooks/register.js`, read 2026-12-09.
[^community-automode]: AutoMode at a436c8e3, `hooks/guardian.ts` and `hooks/lib/`, read 2026-12-09.
[^community-just-do-it]: claude-ops at 5dc9529b, `claude-ops/skills/ops-jdi/plugin/hooks/register.tsx` and `fleet.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `tool.check`.
