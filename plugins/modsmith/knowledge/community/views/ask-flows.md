---
type: Pattern
title: "Pattern: short $.ui.ask flows"
description: "Asking the person a yes-or-cancel, a pick or a multi-pick in the engine's own question dialog and treating a dismissal as 'no', as cache-tax, filetree, work-mode and compact-adviser do."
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
  - id: community-cache-tax
    resource: https://github.com/karanb192/cache-tax
  - id: community-filetree
    resource: https://github.com/data-goblin/claude-code-filetree
  - id: community-work-mode
    resource: https://github.com/danyuchn/claude-work-mode
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: short $.ui.ask flows

`$.ui.ask(question, options)` shows the engine's own question dialog and resolves to the label the person chose, or to text they typed under "Other". It rejects when the person dismisses it, and in a `-p` run where no one can answer.[^cc-2-1-337-types] Community mods wrap it the same way.

## How it works

1. Write the labels as constants and compare the answer with them exactly. Free text under "Other" matches none.
2. Put the choice you recommend first.
3. Catch the rejection and treat it as the safe answer: cancel, keep, or do nothing.
4. Pass `header` with the mod's name so the person knows who asks.

A small example built from the types:

```ts
const YES = "Write it"
const pick = await $.ui.ask("Add the keys to keybindings.json?",
  { header: "my-mod", options: [YES, "Cancel"] }).catch(() => "")
if (pick !== YES) return { text: "Nothing changed." }
```

## How the mods differ

- **cache-tax** asks in `prompt.submit` when sending now would cost a full cache rebuild. The options are "Send anyway" and keep the prompt. A dismissal returns null, and the mod then follows its own fallback.[^community-cache-tax]
- **filetree** asks before it edits the person's `keybindings.json`, with three options when keys clash. After the answer, it reads the file again and stops if it changed while the dialog was up.[^community-filetree]
- **work-mode** uses `multiSelect: true` so the person ticks any mix of modes. The answer comes back comma-joined.[^community-work-mode]
- **compact-adviser** wraps a yes-or-cancel confirm inside its settings pane, then reopens the pane, because the dialog took the keyboard.[^community-compact-adviser]

## Limits

- Two to four options only.
- In a hook that holds a tool call, a pane with `focus` is refused while no surface is attached; ask with `$.ui.ask` there instead.[^cc-2-1-337-types]
- Do not use a question to stand in for a permission prompt or to approve tool calls on the person's behalf.

## Builds on

- [Input, Select and lists](/ui/fields-and-lists.md)
- [Notices and asks](/api/ui-notices.md)
- [Prompt and turn](/api/prompt-and-turn.md)

[^community-cache-tax]: cache-tax at e9446e02, `hooks/register.ts`, read 2026-12-09.
[^community-filetree]: claude-code-filetree at d7f49f9f, `hooks/keybind.ts`, read 2026-12-09.
[^community-work-mode]: claude-work-mode at e19eda1e, `plugins/work-mode/hooks/tempo.ts`, read 2026-12-09.
[^community-compact-adviser]: compact-adviser at 26bbe42e, `packages/claude-mod/hooks/register.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `ui.ask`, `AskOptions`, `ui.open`.
