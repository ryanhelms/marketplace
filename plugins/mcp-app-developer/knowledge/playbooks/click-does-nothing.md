---
type: Playbook
title: Nothing happens when I click in the app
description: Find out why a button such as Search or Book does nothing in an MCP App, most often a form submit that the frame's sandbox blocks before any handler runs, and how to test for it where jsdom cannot.
tags: [mcp-apps, playbook, debugging, sandbox, forms, events, testing]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-29T21:40:00Z"
stale_after: "2027-10-29T21:40:00Z"
sources:
  - id: whatwg-html
    resource: https://html.spec.whatwg.org/multipage/
    title: "HTML Living Standard (WHATWG)"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
---

# Nothing happens when I click in the app

**Symptom:** the app draws, but a control does nothing when you click it or
press Enter: Search, Book, Apply or a row action. No request leaves the frame,
nothing changes, and no error shows. The same view may pass every jsdom test
and work in another host.

**First move:** search the view's source for a form submit. It is the most
likely cause in a host that sandboxes the frame strictly, and a grep finds it
in seconds:

```bash
grep -rnE '<form|requestSubmit|type="submit"|\.submit\(' src/
```

Any line it prints is a control that a frame without `allow-forms` will not
run.

## Likely causes, most likely first

| # | Cause | Quick tell |
|---|---|---|
| 1 | The control submits a `<form>` | The grep above prints a line; no `tools/call` leaves the frame; the handler's first line never runs |
| 2 | The call failed, and the view ignores the failure | A `tools/call` left the frame, but the view shows nothing new |
| 3 | A write is waiting for its confirm card | A `tools/call` for a write, answered `pending` |
| 4 | The control opens a link or a popup itself | The control calls `window.open` or is an `<a target="_blank">` |

### 1. The control submits a form

A host may sandbox the app's frame with `allow-scripts` and nothing else, with
no `allow-forms`.

Without `allow-forms`, the HTML standard sets the frame's sandboxed forms
browsing context flag. The form submission algorithm checks that flag and
returns **before** it fires the `submit` event.[^whatwg-html] So:

- an `onSubmit` handler never runs, even one that calls `preventDefault()` and
  never meant to navigate;
- pressing Enter in a text field submits the form implicitly, so it does nothing
  too;
- `form.requestSubmit()` and `form.submit()` run the same algorithm and stop at
  the same check.[^whatwg-html]

**Why other places did not show it.**

- jsdom renders the view into a document with no sandbox, so the `submit` event
  fires there and the test passes.
- CopilotKit 1.71.2's built-in renderer gives both of its frames
  `allow-forms`.[^copilotkit-mcp-apps-renderer-1-71-2] A form that works under
  it can still do nothing in a stricter host.

- **Check.** Run the grep above. In devtools, select the app's frame in the
  Console (in a host with two frames, the inner one), put a breakpoint or a
  `console.log` on the handler's first line, and click. If it never runs, this
  is the cause.
- **Fix.** Do not use `<form>` or `type="submit"` in a view.
  - Use `<button type="button">` with a click handler. A `<button>` with no
    `type` is a submit button.
  - For Enter in a text field, add a keydown handler that calls the same
    function when `event.key === "Enter"`.
  - Keep validation in the handler, since the browser's form validation no
    longer runs.

  ```tsx
  <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") search(); }} />
  <button type="button" onClick={search}>Search</button>
  ```

### 2. The call failed, and the view ignores the failure

In 1.7.5, `callServerTool` throws on a transport failure and when the host
refuses the call. It returns a tool's own failure as `isError: true`.[^ext-apps-1-7-5]
A view that only awaits the call, with no `catch` and no `isError` check, shows
nothing in either case.

A host may refuse a call before it reaches the server, for example when the
tool's `_meta.ui.visibility` does not list `"app"`. See
[visibility](/spec/visibility.md).

- **Check.** In the frame's console, look for an unhandled rejection. In the
  network panel, find the app's `tools/call` and read its answer.
- **Fix.** Catch the error and check `isError`. Show the failed state with the
  tool's own text, not a silent no-op.

### 3. A write is waiting for its confirm card

A host that holds an app's writes for confirmation runs nothing until the
person confirms, and may show its confirmation outside the frame. A person
looking only at the frame may think nothing happened.

- **Check.** Look around the frame for the host's confirmation. In the network
  panel, read the call's answer.
- **Fix.** Show the pending state in the view, and point to the confirmation.
  See [held write confirmation](/patterns/held-write-confirmation.md).

### 4. The control opens a link or a popup itself

A frame with no `allow-popups` cannot open a tab itself. See
[opening a link fails](/playbooks/open-link-fails.md).

## Test for it where it can fail

jsdom cannot catch cause 1. Before calling a view done, render the built file in
a real browser inside a frame sandboxed with exactly `sandbox="allow-scripts"`,
click every control, and press Enter in every text field. Each one must send
the message it is for.

A check that a click "did nothing wrong" proves nothing. Assert that the
expected `tools/call` (or `ui/message`) left the frame.

## Related

- [The app's iframe is blank](/playbooks/blank-iframe.md).
- [Dev loop](/techniques/dev-loop.md).

[^whatwg-html]: HTML Living Standard, "Sandboxing" (the sandboxed forms browsing context flag, set unless the `sandbox` attribute contains `allow-forms`) and "Form submission algorithm" (step 4 returns when that flag is set, before the `submit` event is fired; implicit submission and `requestSubmit()` run the same algorithm), as read on 2026-10-29: https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#form-submission-algorithm
[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp` in `dist/session.mjs` and the sandbox page in `dist/sandbox.mjs`: both frames get `sandbox="allow-scripts allow-same-origin allow-forms"`; @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^ext-apps-1-7-5]: `App.callServerTool` in `dist/src/app.d.ts`: it throws on transport failure and host rejection, and returns a tool's own failure as `isError: true`; @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
