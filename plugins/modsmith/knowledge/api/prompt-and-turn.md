---
type: Reference
title: "$.prompt and $.turn: submit, fill and abort"
description: "How a mod submits a prompt, reads and writes the prompt box, suggests or paints text, composes the system prompt, and cancels the running turn."
tags: [mods, api, prompt, turn]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.299", "2.1.333"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
  - id: official-code-modernization-1-2-0
    resource: https://github.com/anthropics/claude-plugins-official/tree/main/plugins/code-modernization
---

# $.prompt and $.turn: submit, fill and abort

Use `$.prompt` to send the model a prompt of the mod's own, or to work with the person's prompt box. Use `$.turn.abort` to cancel the main loop's running turn.[^cc-2-1-337-types]

## $.prompt methods

| Call | Returns |
| --- | --- |
| `submit({ text, asUser?, wait?, consent? })` | resolves as the prompt's turn starts; raised as `prompt.submit` |
| `read()` | `{ text, cursor }`: the draft so far; `{ text: '', cursor: 0 }` with no box |
| `fill({ text, mode?, cursor? })` | puts text in the box: `replace` (default), `append` or `insert`; answers `isFilled` |
| `paint({ text, decorations })` | sets this mod's decorations over the draft; answers `isPainted` |
| `suggest({ text })` | the dim suggestion that Tab takes; answers `isShown` |
| `media({ id })` | one attached image or document, base64, 4 MiB a call |
| `compose(facts?)` | the system prompt's `sections` as the engine would compose them |

[^cc-2-1-337-types]

## Submitting

`submit` queues a prompt. When the session goes idle, that prompt starts its own turn, so background work can wake a quiet session. The model reads it framed as a message from your plugin; `asUser: true` sends it bare as the person's words. With `wait: false` (2.1.333) it joins the running turn after the tool calls under way instead.[^cc-2-1-337-reference][^cc-2-1-337-types]

```ts
on("session.start", async ($, e, next) => {
  const started = await next(e)
  $.clock.every(15 * 60_000, async () => {
    const { exitCode } = await $.process.run(["npm", "test", "--silent"])
    if (exitCode !== 0) void $.prompt.submit({ text: "The test suite now fails. Find out why." })
  })
  return started
})
```

Anthropic's code-modernization mod uses `submit` with `wait: false` in its tests.[^official-code-modernization-1-2-0]

## The prompt box

`read` never rejects. After `fill`, the caret sits just after the text for `insert`, and at the end in other modes; `cursor` stands it elsewhere. `isFilled: false` with `refusal: 'unanswered'` means no app replied to the request, so the text may still have arrived.[^cc-2-1-337-reference]

## $.turn.abort

`$.turn.abort({ turnId })` cancels the main loop's running turn and stops its tools, with no interruption marker. Take `turnId` from a `turn.start` hook where `e.agentId` is absent. It rejects when that id is not the running turn's.[^cc-2-1-337-types]

## Pitfalls

- `media` answers only inside a `prompt.submit` hook, and `{ deny }` once the submission has settled (2.1.299).[^cc-2-1-337-types]
- To hand the model text with the person's next prompt instead of a turn of your own, a `prompt.submit` hook adds `context`.[^cc-2-1-337-types]
- `paint` is dropped at the draft's next change, so repaint after every key. With another mod hooking `prompt.read` it always answers false.[^cc-2-1-337-reference]
- `consent` (2.1.333) applies only to a prompt sent in answer to the person's own act. How it bears on approvals is excluded from this bundle.[^claude-code-changelog]

[^cc-2-1-337-types]: Claude Code 2.1.337 `types/claude-code.d.ts`.
[^cc-2-1-337-reference]: Claude Code 2.1.337 `reference.md`.
[^claude-code-changelog]: Claude Code changelog.
[^official-code-modernization-1-2-0]: code-modernization 1.2.0, `tests/register.test.ts`.
