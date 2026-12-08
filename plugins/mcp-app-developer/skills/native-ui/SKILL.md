---
name: native-ui
description: Draw a CopilotKit native component in your own chat on the same contract an MCP App uses - a tool-call renderer (defineToolCallRenderer) fed by the tool's structuredContent, a cross-system card for a tool your own backend owns, or a native override registered for one app's exact ui:// resourceUri with the sandboxed app and the text as fallbacks. Use when a chat you own should draw a result with its own design-system components instead of, or ahead of, an MCP App. Not for the app's own view (build-view), the host plumbing (host-agui), or deciding the surface (design).
allowed-tools: "Read Glob Grep Bash Edit Write ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_example"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-host
  when-to-use: Use when design has chosen a native card, for a cross-system view or to override one MCP App's view inside a chat you own.
  argument-hint: "[tool name or ui:// resourceUri]"
  compatibility: "Claude Code with Node.js 20+ and Git in the chat app's repository; a browser tab on the chat running locally; the plugin's mcp-apps-kb MCP server, or Read and Grep on the bundle."
  invocation: "model-and-user"
  model: "inherit"
---

# Draw a native card on the MCP App contract

A native card reads the same `structuredContent` an app would. Your chat then draws it with its
own design-system components and keeps the app and the text as fallbacks. A native card exists
only in your host; every other host keeps rendering the app (`patterns/native-override`).

## Ground the work in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. `kb_search`, then `kb_read` on the concepts below.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder), and say you used the fallback.
4. Cite concept IDs and source ids. Name a gap instead of answering from memory.

## Read first

`copilotkit/renderers`, `copilotkit/versions`, `copilotkit/overriding-the-renderer`,
`patterns/native-override`, `patterns/one-server-one-app`, `patterns/text-fallback`,
`techniques/host-style-variables`, `techniques/loading-states`, `ag-ui/events-and-activities`.
Also read the chat repo's own `CLAUDE.md` or `AGENTS.md` and its component conventions.

## Pick the kind

| Need | Kind | Where it plugs in |
|---|---|---|
| A view across systems (for example Procore, ACC and CxAlloy together) | a tool-call renderer for a tool your own agent backend owns, which holds every connection and does the join (`patterns/one-server-one-app`) | `defineToolCallRenderer` from `@copilotkit/react-core/v2` (1.71.2) |
| Your chat's own look for one MCP App | a native override for that app's exact `ui://…/v<major>` | one handler in the renderer chain, before the sandboxed app and the text (`patterns/native-override`) |
| A new kind of surface, later (A2UI) | an activity renderer | `renderActivityMessages` on `CopilotKitProvider`, without touching the transcript |

A confirmation for an app's write is never a new native component per app. The host has one
confirmation card, drawn from what the backend stored (`patterns/held-write-confirmation`,
`mcp-app-developer:host-agui`).

## Steps

1. **Open the page first.** Run the chat locally and keep a browser tab on it, signed in. Look
   after each visible change. If you cannot see it, say so.
2. **Take the contract from the server.** Use the tool's `outputSchema`. A server on
   `@ryanhelms/mcp-kit` also exports the activity content's types and JSON Schema from
   `@ryanhelms/mcp-kit/apps/contract`, which imports nothing, so the browser gets no zod and no
   server code with it. Record a fixture from the real server's `structuredContent` and scrub it.
3. **Validate in the browser with the zod CopilotKit and AG-UI already ship.** Keep one zod in the
   browser bundle (`copilotkit/versions`). If that copy is zod 3, use no zod 4 API: `z.looseObject`,
   `z.strictObject`, `z.toJSONSchema`, `z.iso.*`, top-level string formats or `.meta()`. A JSON
   Schema validator against the `outputSchema` is the other option.
4. **Keep presentation apart from data.** The card's presentational parts import no feature code;
   data and handlers stay in the feature that owns them. Use the chat's own design-system
   components and tokens; no hex values.
5. **Draw three states** (`techniques/loading-states`). Loading is a static skeleton in the shape
   of the card, with nothing looping. Empty and failed are different states, and failed shows the
   tool's text.
6. **Register the override in order.** The renderer chain tries the native handler, then the
   sandboxed app, then the text. A test pins that order. Register by the exact versioned URI, so a
   `v2` falls back to the app until it has its own handler. Data that fails the card's schema also
   falls through to the app.
7. **Keep the conversation path.** "Ask about this" goes through the chat's normal send path as
   the person's message. A selection becomes run context (AG-UI `RunAgentInput.context`), not a
   visible message.

## Checks that can fail

- A test renders the card from the recorded fixture, and the fixture validates against the
  `outputSchema`. Break one field and watch the test fail first.
- The renderer-chain order test fails if a handler moves. A `v2` activity and an activity whose
  data fails the schema both reach the sandboxed app.
- `npm ls zod` shows one copy in the browser bundle.
- Screenshots in light and dark theme show the card.

## Never

- Parse the model's text to draw a card. Draw from `structuredContent`.
- Build one option-heavy universal card for every app; each native card is its own component.
- Copy a component library's code into the chat, or add a second zod.
- Register a native override that reads a second server's data. That is a cross-system card for a
  tool your backend owns, a separate tool.

## Hand-offs

`mcp-app-developer:design` if the surface is not settled, `mcp-app-developer:host-agui` for
renderer plumbing, `mcp-app-developer:test` for browser checks, `mcp-app-developer:review` before
the PR.
