---
type: Reference
title: "prompt.compose and the system prompt"
description: "How a mod changes the system prompt: prompt.compose for the whole list of sections, prompt.section for one named section, and prompt.context for the first message's context blocks."
tags: [mods, events, prompt, system-prompt]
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
  - id: cc-2-1-337-skill
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/SKILL.md
---

# prompt.compose and the system prompt

To change the system prompt, hook `prompt.compose`: answer `next(e)`'s `{ sections }` with one added last, replaced or dropped[^cc-2-1-337-skill]. Two narrower events sit beside it: `prompt.section` for one named section, and `prompt.context` for the context blocks of the first user message.

## prompt.compose

Fires when the engine renders a system prompt[^cc-2-1-337-types].

**Input**:

| Field | Meaning |
| --- | --- |
| `model` | The model the request is for; pinned; the matcher key |
| `promptModel` | The model whose prompt is rendered, usually `model` |
| `surfaces` | Where the session draws now; empty where nothing draws |
| `tools` | The names of the tools the request offers |
| `outputStyle` | The chosen output style, or `null` for the default |
| `traits` | `bare`, `lean`, `sdk-preset`, `teammate`, `analysis`, `print`, `skills`, `send-user-message` |

**Result**: `{ sections }`, in the order they are sent. Each section is `{ id, text, scope }`[^cc-2-1-337-types]:

- `id`: no two entries share one. A plugin's ids take the form `<plugin>:<name>`; a bare name belongs to the engine.
- `text`: sent as written. Sections on one side of the cache boundary are joined by a blank line.
- `scope`: `shared` (identical for everyone on this build and model, cached across organizations) or `session` (varies).

Every `shared` section must come before every `session` one. A list with a `shared` section after a `session` one makes the engine skip the hook[^cc-2-1-337-types].

```ts
on('prompt.compose', async ($, e, next) => {
  const { sections } = await next(e)
  return {
    sections: [...sections, { id: 'house-style:rules', text: 'Prefer small functions.', scope: 'session' }],
  }
})
```

Read the ids off `next(e)` rather than hard-coding them: they depend on the prompt composed. The full prompt opens with `intro`, `system`, `doing_tasks`, `actions`, `tools` and `tone`; the short one opens with `lean_body`; `--bare` has one section, `bare`[^cc-2-1-337-types].

## prompt.section

Fires once per named section as the engine assembles it. `e.name` is the section's id, `e.text` the engine's text or `null`[^cc-2-1-337-types]. Answer `{ text }`, or `{ text: null }` to leave the section out. The answer is cached: after `$.ui.invalidate('prompt.section')`, a new answer takes effect only in a new thread or after a compaction, unless the answer sets `breakPromptCache: true`[^cc-2-1-337-types].

## prompt.context

Fires once per conversation, when the engine computes the blocks its first user message carries: `claudeMd`, `userEmail`, `attachedProject`, `currentDate`, each when present[^cc-2-1-337-types]. Append, drop, reorder or rewrite with `next({ ...e, blocks })`. The answer stands until `$.ui.invalidate('prompt.context')`, a compaction or `/clear`.

## When a hook fails

None of the three refuses anything. A hook that fails is skipped, and the text beneath it is sent[^cc-2-1-337-types].

## Pitfalls

- Put a section you add last and mark it `session`; a `shared` section after a `session` one voids your whole answer.
- Text that varies does not belong in a `shared` section: it misses the cross-organization cache for everyone.
- Keep `prompt.section` answers steady. A change breaks the prompt cache only when you ask with `breakPromptCache`.

Related: [prompt.submit](/events/prompt-submit.md), [Every event](/events/overview.md).

[^cc-2-1-337-types]: [Claude Code 2.1.337: types/claude-code.d.ts](/sources/cc-2-1-337-types.md)
[^cc-2-1-337-skill]: [Claude Code 2.1.337: plugin-authoring skill instructions](/sources/cc-2-1-337-skill.md)
