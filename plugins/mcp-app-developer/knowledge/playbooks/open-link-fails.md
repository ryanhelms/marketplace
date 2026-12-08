---
type: Playbook
title: Opening a link from the app fails, or reports a failure when it worked
description: Find out why "Open in Procore" or another link from an MCP App reports an error although the tab opened, or opens nothing at all, from a host that reads window.open's null as failure to a view that opens the window itself inside a frame with no allow-popups.
tags: [mcp-apps, playbook, debugging, open-link, window-open, noopener, sandbox]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-29T21:40:00Z"
stale_after: "2027-10-29T21:40:00Z"
sources:
  - id: whatwg-html
    resource: https://html.spec.whatwg.org/multipage/
    title: "HTML Living Standard (WHATWG)"
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
---

# Opening a link from the app fails, or reports a failure when it worked

**Symptom:** a link control in the app, such as "Open in Procore", either
reports that it could not open the link although the new tab did open, or opens
nothing at all.

**First move:** decide which of the two you have. Watch for a new tab, and read
the answer the view gets to its `ui/open-link` request (the view's console, or
the message log). A tab that opened with an error answer is a host fault
(cause 1). No tab and no `ui/open-link` request is a view fault (cause 2).

## Likely causes, most likely first

| # | Cause | Quick tell |
|---|---|---|
| 1 | The host reads `window.open`'s `null` as a failure | The tab opens, and the view is answered `isError` |
| 2 | The view opens the window itself | No `ui/open-link` leaves the frame; nothing opens |
| 3 | The host refused the URL | No tab; `isError` or an error answer, for this link only |
| 4 | The host does not support opening links | `openLinks` is absent from the host's capabilities |

### 1. The host reads `window.open`'s null as a failure

`window.open(url, "_blank", "noopener,noreferrer")` returns `null` by the HTML
standard, whether or not the tab opened. `noreferrer` implies `noopener`, and
with `noopener` the window open steps return `null` instead of a handle on the
new window.[^whatwg-html] A popup blocker also returns `null`, quietly.[^whatwg-html]

So `const w = window.open(...); if (!w) fail()` reports every link as failed.

- **Check.** Find the host's `ui/open-link` handler and read what it does with
  the return value of `window.open`.
- **Fix.** Treat only a **thrown error** as failure. `window.open` throws a
  `SyntaxError` for a URL it cannot parse,[^whatwg-html] and a policy that
  refuses to open windows at all may throw. Ignore the return value. A host that
  opens with `noopener` cannot tell a blocked tab from an opened one, so it
  answers success. That is the most it can know.

  ```ts
  try {
    window.open(url, "_blank", "noopener,noreferrer");
  } catch {
    return { isError: true };
  }
  return {};
  ```

- **Test it with a double that returns `null`**, as a browser does. A test
  double that returns a window object hides this bug.

### 2. The view opens the window itself

A host may sandbox the app's frame with no `allow-popups`. Without it, the sandboxed
auxiliary navigation browsing context flag is set. It stops the frame from
creating a new window through `window.open()` or a link's `target`, and
`window.open` returns `null`.[^whatwg-html] An `<a href target="_blank">` in the
view opens nothing either.

- **Check.** Search the view's source:

  ```bash
  grep -rnE 'window\.open|target="_blank"' src/
  ```

- **Fix.** Ask the host to open the link: `await app.openLink({ url })`, which
  sends `ui/open-link`.[^ext-apps-1-7-5] A refusal arrives as a JSON-RPC error
  or as `{ isError: true }`, so check both.[^mcp-apps-spec-2026-01-26] See
  [view-to-host requests](/spec/view-to-host-requests.md).

### 3. The host refused the URL

A host may open only URLs it allows, for example only `https` links to the
vendor's own web hosts.

- **Check.** Find out which hosts the host allows, and compare the link's host
  with them.
- **Fix.** Link to an allowed host, or ask the host's operator to allow it. A
  signed file link must come from an allowed host too.

### 4. The host does not support opening links

- **Check.** Read `getHostCapabilities()` after `connect()`: `openLinks` must be
  present.[^ext-apps-1-7-5]
- **Fix.** Hide the link control when `openLinks` is absent. See
  [capability negotiation](/spec/capability-negotiation.md).

## Related

- [Nothing happens when I click in the app](/playbooks/click-does-nothing.md).
- [Record viewer](/patterns/record-viewer.md): the "Open in" action.

[^whatwg-html]: HTML Living Standard, as read on 2026-10-29. "The window open steps": `noreferrer` sets `noopener`; "If targetNavigable is null, then return null"; "If noopener is true and target is not … `_self`, `_parent`, or `_top`, then return null"; a URL that fails to parse throws a "SyntaxError" DOMException (https://html.spec.whatwg.org/multipage/nav-history-apis.html#window-open-steps). "Rules for choosing a navigable": with a popup blocker, or with the sandboxed auxiliary navigation browsing context flag set, no navigable is chosen (https://html.spec.whatwg.org/multipage/document-sequences.html#the-rules-for-choosing-a-navigable). "Sandboxing": that flag "prevents content from creating new auxiliary browsing contexts, e.g. using the target attribute or the window.open() method", and is set unless the `sandbox` attribute contains `allow-popups` (https://html.spec.whatwg.org/multipage/browsers.html#sandboxing).
[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, `ui/open-link`: the result is `{}` on success and a JSON-RPC error if denied or failed: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `App.openLink` (`ui/open-link`, result `{ isError? }`) and `App.getHostCapabilities` in `dist/src/app.d.ts`, and `McpUiHostCapabilities.openLinks`; @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
