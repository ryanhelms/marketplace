---
type: Pattern
title: Record viewer
description: A view that shows one vendor record in full, opens its links through the host, and hands the record back to the conversation only when the person asks.
tags: [mcp-apps, pattern, record, open-link, model-context, display-modes]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:06:10Z"
stale_after: "2027-10-28T23:06:10Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# Record viewer

**Show one record completely, and keep the model's copy short.** The tool
result carries the whole record in `structuredContent` and a few lines of text
for the model. The view draws sections, attachments and links. It talks back to
the conversation in three deliberate ways: open a link, tell the model what is
selected, or send a follow-up.

## Problem

A functional test with forty lines, or an RFI with its replies, is too long for
a chat answer and too structured for prose. The person wants to scan it,
compare parts of it and open the source system. The model needs to know which
record is on screen, not every line of it.

## Solution

| Need | Use | Why |
|---|---|---|
| Full record on screen | `structuredContent` | The spec keeps `structuredContent` out of the model's context.[^mcp-apps-spec-2026-01-26] |
| Short answer for the model and text-only hosts | `content` text | Tools MUST return meaningful content even when a UI is shown.[^mcp-apps-spec-2026-01-26] |
| Open the record in the vendor's system | `App.openLink` | The host decides, and may refuse. Check `isError`.[^ext-apps-1-7-5] |
| Tell the model what the person selected | `App.updateModelContext` | The host uses it in future turns, without starting one. Each update replaces the last.[^mcp-apps-spec-2026-01-26] |
| Ask a question about the record | `App.sendMessage` | It adds a user message, and the host answers it.[^mcp-apps-spec-2026-01-26] |
| Read a long record | `App.requestDisplayMode({ mode: "fullscreen" })` | Only when the host lists `fullscreen` in `availableDisplayModes`. The answer names the mode the host actually set.[^ext-apps-1-7-5] |

Two rules keep it safe and accurate:

- **Open vendor file links, never embed them.** Under the spec's default CSP
  the view cannot load content from another origin unless the resource
  declares that origin in `_meta.ui.csp`.[^mcp-apps-spec-2026-01-26] A
  pre-signed download link can also expire while the view is still open.
- **Expect the host to filter links.** CopilotKit 1.71.2's built-in renderer
  refuses `javascript:`, `data:`, `vbscript:`, `blob:` and `file:` links, and
  opens the rest with `noopener,noreferrer`.[^copilotkit-mcp-apps-renderer-1-71-2]
  Other hosts may allow fewer links.

## Structure

- **Header**: the record's title, status and owner, always visible.
- **Sections**: collapsible groups, for example a test's steps, its attempts
  and its linked issues.
- **Actions**: "Open in the vendor's system" (`openLink`), "Ask about this"
  (`sendMessage`), and "Full screen" when the host offers it.
- **Selection**: clicking a failed line updates the model context with the
  line's id and text, so the next question can say "this line".

## When not to use

- **The record is short.** Three fields read fine as text. The text fallback
  is the whole answer.
- **The host has a native card for this `resourceUri`.** Let the host draw it
  (see [native override](/patterns/native-override.md)).
- **The person must change the record.** Viewing and writing are different
  risks. A write goes through
  [held-write confirmation](/patterns/held-write-confirmation.md).

## Sketch

```ts
import { App } from "@modelcontextprotocol/ext-apps";

type TestLine = { id: string; step: number; text: string; passed: boolean };
type FunctionalTest = { id: string; title: string; webUrl: string; lines: TestLine[] };

const app = new App(
  { name: "Functional test reviewer", version: "1.0.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
);
let record: FunctionalTest | undefined;

app.addEventListener("toolresult", (result) => {
  if (result.isError) return showFailed(result.content); // the tool's own text
  record = result.structuredContent as FunctionalTest;
  render(record);
});

export async function openInVendor() {
  if (!record) return;
  const { isError } = await app.openLink({ url: record.webUrl });
  if (isError) showCopyableLink(record.webUrl); // the host refused; let the person copy it
}

export async function selectLine(line: TestLine) {
  if (!record || !app.getHostCapabilities()?.updateModelContext) return;
  try {
    await app.updateModelContext({
      content: [{
        type: "text",
        text: `The person selected step ${line.step} of test ${record.id} ("${record.title}"): ${line.text}`,
      }],
    });
  } catch {
    // The host refused the update. Selection stays local; nothing else breaks.
  }
}

export async function askAbout() {
  if (!record) return;
  await app.sendMessage({
    role: "user",
    content: [{ type: "text", text: `Why did test ${record.id} ("${record.title}") fail?` }],
  });
}

export async function toggleFullscreen() {
  const ctx = app.getHostContext();
  const next = ctx?.displayMode === "fullscreen" ? "inline" : "fullscreen";
  if (!ctx?.availableDisplayModes?.includes(next)) return;
  const { mode } = await app.requestDisplayMode({ mode: next });
  document.body.dataset.mode = mode; // the host may answer with a different mode
}

await app.connect();
// render, showFailed and showCopyableLink are this view's own functions.
```

The new `App` passes `availableDisplayModes` as an app capability, its second
argument.[^ext-apps-1-7-5] `sendMessage` takes an array of content blocks in
1.7.5, while the 2026-01-26 spec shows one content object.[^ext-apps-1-7-5][^mcp-apps-spec-2026-01-26]

## Checks

- **The model's copy is short.** A test asserts the tool's text stays under
  the budget you set (for example 8 KB) for the longest fixture record, and that it names the record's
  id, title and result.
- **A refused link still helps.** Point the view at a link the host refuses: a
  `file:` URL under CopilotKit's renderer. The view shows the URL to copy instead of doing
  nothing.
- **Selection makes no chat message.** Click a line. No new message appears in
  the transcript. Ask "what does this line test?" and the run's input carries
  the selection.
- **No embedded signed URLs.** Search the view's built HTML and the
  `structuredContent` fixtures for `<img src=` or `<iframe src=` pointing at a
  vendor file host. There should be none.

## Related

- [Model context updates](/techniques/model-context-updates.md).
- [Display modes](/spec/display-modes.md) and
  [view-to-host requests](/spec/view-to-host-requests.md).
- [CxAlloy functional test reviewer](/examples/cxalloy-functional-test-reviewer.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: "Data Passing", `_meta.ui.csp` and the default CSP, "Best Practices" (`structuredContent` "not added to model context"); "Graceful Degradation"; and `ui/update-model-context` and `ui/message` under "Requests (View → Host)": https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `App.openLink`, `App.updateModelContext`, `App.sendMessage`, `App.requestDisplayMode`, `App.getHostCapabilities` and the `App` constructor in `dist/src/app.d.ts`; `McpUiOpenLinkResult`, `McpUiAppCapabilities.availableDisplayModes` and `McpUiRequestDisplayModeResult` in `dist/src/spec.types.d.ts`, @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^copilotkit-mcp-apps-renderer-1-71-2]: `MCP_OPEN_LINK_BLOCKED_SCHEMES` in `dist/constants.mjs`, and `bridge.onopenlink` in `bindMcpApp`, `dist/session.mjs`, @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
