---
type: Pattern
title: "Pattern: ask a side question over the transcript with $.model.fork"
description: "Using $.model.fork to ask the model one tool-less question about the session so far, for an advisory audit or a small cache-warming request, as just-do-it, cache-tax, nateherkai's cache-keeper, tokendoctor and token-optimizer do."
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
  - id: community-just-do-it
    resource: https://github.com/Lifecycle-Innovations-Limited/claude-ops
  - id: community-cache-tax
    resource: https://github.com/karanb192/cache-tax
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: community-tokendoctor
    resource: https://github.com/localixai/tokendoctor
  - id: community-token-optimizer
    resource: https://github.com/alexgreensh/token-optimizer
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: ask a side question over the transcript with $.model.fork

`$.model.fork({ prompt })` asks the model one question with the whole session as its context, and no tools. The answer does not enter the transcript. Because it reuses the session's own prefix, the request is served mostly from the prompt cache.[^cc-2-1-337-types]

## How it works

1. Build a short prompt. Say that the reply is advice, that the model must not call tools, and what shape the reply takes (for example a first line of one fixed word).
2. Call `$.model.fork({ prompt, effort: 'low' })` from a command, a timer, or after a turn ends.
3. Branch on `isAnswered`. When true, read `text` and `usage`. When false, read `reason`; a fork adds `nothing-to-fork` before the first reply and after `/clear`.[^cc-2-1-337-types]
4. Show the answer to the person or store it. Record `usage`, so the cost is visible.

```ts
const r = await $.model.fork({ prompt: 'Advice only, no tools. Is the task done? First line: YES, NO or UNSURE.', effort: 'low' })
const verdict = r.isAnswered ? r.text.split('\n')[0] : `no answer (${r.reason})`
$.ui.toast(`Check: ${verdict}`)
```

## How the mods differ

- **just-do-it** runs a read-only audit. It hands the model the task's done-criteria as data, asks whether the work so far covers each, and records the verdict and token use through its own bridge. The verdict is advice only.[^community-just-do-it]
- **cache-tax**, **cache-keeper** (in nateherkai/claude-code-mods), **tokendoctor** and **token-optimizer** send a tiny fork while the person is idle, to keep the prompt cache warm. They price each request from `usage` and stop when it no longer pays. This use belongs to [sessions](/community/sessions/index.md); it is listed here because it is the same call.[^community-cache-tax][^community-claude-code-mods-nateherkai][^community-tokendoctor][^community-token-optimizer]

## Limits

- A fork costs a request. Do not run one each turn without a reason the person would agree with.
- The model sees the whole transcript, personal data included. Do not send a fork's answer anywhere the transcript could not go.
- A fork cannot act. If the answer should change something, show it to the person and let them decide.

## Builds on

- [$.model](/api/model.md)
- [Turn events](/events/turn-lifecycle.md)

[^community-just-do-it]: claude-ops at 5dc9529b, `claude-ops/skills/ops-jdi/plugin/hooks/register.tsx`, read 2026-12-09.
[^community-cache-tax]: cache-tax at e9446e02, `hooks/register.ts`, read 2026-12-09.
[^community-claude-code-mods-nateherkai]: nateherkai/claude-code-mods at 33a936f2, `cache-keeper/hooks/register.mjs`, read 2026-12-09.
[^community-tokendoctor]: tokendoctor at 1546fbe3, `plugins/tokendoctor/hooks/keepalive.ts`, read 2026-12-09.
[^community-token-optimizer]: token-optimizer at 21c31fe1, `desktop/token-optimizer-desktop/hooks/register.tsx`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `model.fork`, `ModelForkResult`.
