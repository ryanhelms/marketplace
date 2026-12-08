---
type: Technique
title: Model context updates instead of chat noise
description: Tell the model what the person is looking at with ui/update-model-context, which shapes the next turn without adding a message or starting a run.
tags: [mcp-apps, technique, model-context, conversation, tokens, security]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:58:43Z"
stale_after: "2027-10-28T22:58:43Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# Model context updates instead of chat noise

**When the person selects something, update the model's context. Do not post
a chat message.** `ui/update-model-context` replaces the app's previous context
and waits for the next question. `ui/message` adds a message and, in most
hosts, starts a reply. Use the first for "what is on screen", and the second
only when the person asks for an answer.

## Why

| Method (1.7.5 call) | Adds a message | Starts a model turn | Each call |
|---|---|---|---|
| `ui/update-model-context` (`App.updateModelContext`) | No | No | Overwrites the previous context from this app |
| `ui/message` (`App.sendMessage`) | Yes | Usually: the spec says it triggers follow-ups | Adds one message |
| `notifications/message` (`App.sendLog`) | No | No | A log line for the host |

The spec's host rules make context updates cheap:[^mcp-apps-spec-2026-01-26]

- the host SHOULD give the context to the model in future turns;
- it MAY defer it until the next user message, including one sent by
  `ui/message`;
- if several updates arrive before that message, it SHOULD send only the last;
- it MAY dedupe identical updates, and MAY show them to the person.

So selecting ten rows in a row costs nothing until the person asks a question,
and then costs one context block.

## How

1. Check the host offers it: `app.getHostCapabilities()?.updateModelContext`.
   Call it only after `connect()` resolves. Before the handshake, 1.7.5 logs a
   warning, or throws if the `App` was made with `strict: true`.[^ext-apps-1-7-5]
   An options object replaces the default `{ autoResize: true }`, so pass
   `autoResize: true` with `strict`.[^ext-apps-repo]
2. Wait for the selection to settle, then send one update.
3. Write the context as a short text block. The ext-apps guide suggests YAML
   front matter followed by a sentence.[^ext-apps-patterns-1-7-5]
4. For a large hand-off, set the context first, then send a brief `ui/message`
   such as "Summarise this". That is the guide's recipe for large follow-up
   messages.[^ext-apps-patterns-1-7-5]

```ts
import { App } from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Planner board", version: "1.0.0" });
let pending: ReturnType<typeof setTimeout> | undefined;

type Card = { id: string; title: string; bucket: string; due?: string };

export function onSelectionChange(planName: string, cards: Card[]) {
  if (!app.getHostCapabilities()?.updateModelContext) return; // the host does not take it
  clearTimeout(pending);
  pending = setTimeout(() => void sendContext(planName, cards), 400);
}

async function sendContext(planName: string, cards: Card[]) {
  const shown = cards.slice(0, 20); // keep it small: ids and titles, not whole records
  const text = [
    "---",
    `plan: ${planName}`,
    `selected-count: ${cards.length}`,
    "---",
    `The person has selected ${cards.length} task(s) on the board:`,
    ...shown.map((c) => `- ${c.id} "${c.title}" in ${c.bucket}${c.due ? `, due ${c.due}` : ""}`),
  ].join("\n");
  try {
    await app.updateModelContext({ content: [{ type: "text", text }] });
  } catch {
    // Rejected or not handled: the selection stays local and the app carries on.
  }
}

await app.connect();
```

## Measurable check

- **No transcript noise.** Select and deselect cards ten times. The transcript
  gains no message, and no model run starts.
- **The next turn knows.** Ask "when are these due?". The run input carries the
  last context, and the answer names the selected tasks.
- **Only the last update counts.** Change the selection three times, then ask.
  The model sees the final selection only.
- **Size stays bounded.** An app test asserts the context text stays under a
  few kilobytes for the largest selection fixture.

## Pitfalls

- **Not every host handles it.** CopilotKit 1.71.2's built-in renderer
  advertises `openLinks`, `logging` and `message`, and registers no handler for
  `ui/update-model-context`.[^copilotkit-mcp-apps-renderer-1-71-2] Check the
  capability and catch the error.
- **It is untrusted text.** The context comes from code a vendor serves, and it
  reaches the model's next turn. Treat it as untrusted input.
- **Errors the person must see.** The ext-apps guide uses a context update to
  tell the model the app is degraded.[^ext-apps-patterns-1-7-5] Show the person
  the failure in the app as well.
- **Secrets and tokens.** Never put them in the context. It reaches the model,
  and the spec lets a host show it to the person.
- **`ui/message` for every click.** It clutters the transcript and starts a run
  each time. In CopilotKit's renderer a `ui/message` with `role: "user"` starts
  a follow-up run by default.[^copilotkit-mcp-apps-renderer-1-71-2]

## Related

- [View-to-host requests](/spec/view-to-host-requests.md).
- [Record viewer](/patterns/record-viewer.md): selection plus "Ask about this".
- [App re-asks the question](/playbooks/app-reasks-question.md): when an app's
  call starts a run it should not.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "MCP Apps Specific Messages", Requests (View → Host): `ui/update-model-context` and its host behaviour, and `ui/message`. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `App.updateModelContext`, `App.sendMessage`, `App.sendLog` and `App.getHostCapabilities` in `dist/src/app.d.ts`; `AppOptions.strict` there (a host-bound call before the handshake warns, or throws with `strict: true`); `McpUiHostCapabilities.updateModelContext` in `dist/src/spec.types.d.ts`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: `src/app.ts` at v1.7.5: the constructor's `options` default `{ autoResize: true }` applies only when no options object is passed, and `connect()` starts auto-resize only if `options.autoResize` is set. https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps `docs/patterns.md` at v1.7.5: "Passing contextual information from the App to the model", "Sending large follow-up messages", "Giving errors back to the model". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp` in `dist/session.mjs`: host capabilities `{ openLinks, logging, message }`; handlers for `ui/message`, open-link, tool calls, size and logging only; a follow-up run when `followUp` is unset and `role` is `"user"`. https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
