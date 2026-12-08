---
type: Playbook
title: The app's frame is stuck at the wrong size
description: Diagnose an MCP App frame that stays clipped, never shrinks or keeps growing, by checking who owns the size, whether size-changed is sent and handled, and whether the view's CSS feeds the frame's height back into itself.
tags: [mcp-apps, playbook, sizing, container-dimensions, debugging, copilotkit]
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
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
---

# The app's frame is stuck at the wrong size

**Symptom:** one of these:

- the app is cut off at a fixed height, often about 100 px, with a scrollbar
  inside the frame;
- it does not shrink after a drawer or section closes;
- it grows a little more on every change and never stops.

**First move:** find out **who owns the height**. The spec gives two answers.
If the host context's `containerDimensions` has a fixed `height`, the host
owns it and the view fills it. If it has `maxHeight`, or no height at all, the
view owns it. The view then reports its size with
`ui/notifications/size-changed`, and the host MUST update the frame to
match.[^mcp-apps-spec-2026-01-26]

In the frame's console (select the innermost frame in the context menu that
reads `top`), run:

```js
app.getHostContext()?.containerDimensions   // if your view exposes `app`
document.documentElement.scrollHeight        // the height the content needs
```

Then, in the **top** frame's console, run `monitorEvents(window, "message")`
and change something in the view. Look for `ui/notifications/size-changed`
and its `height`. Run `unmonitorEvents(window)` when done.

## Likely causes, most likely first

| # | Cause | Quick tell |
|---|---|---|
| 1 | The host does not handle `size-changed` | Messages arrive; the frame's height does not change |
| 2 | The view does not send it | No `size-changed` messages at all |
| 3 | The host fixed the height | `containerDimensions` has `height` |
| 4 | A feedback loop between the view's CSS and the frame | The reported height never drops, or creeps up |
| 5 | The host's maximum, with no inner scroll | Height stops at `maxHeight`; content clipped |
| 6 | A display-mode change left old dimensions | Wrong size right after leaving full screen |

### 1. The host does not handle `size-changed`

- **Check.** The message log shows `size-changed` with sensible heights, but
  the `<iframe>`'s computed height in Elements stays the same. CopilotKit's
  React renderer starts its frame at 100 px and changes it only on a size
  report, so a dropped report leaves it at 100 px.[^copilotkit-react-core-1-71-2]
- **Fix (host).** Handle the event on the bridge, and size the frame the
  person sees. With two frames (a sandbox proxy and the app inside it), that
  is the **outer** frame. Treat both dimensions as optional: ext-apps 1.7.5
  types them optional,[^ext-apps-1-7-5] while the 2026-01-26 spec's
  notification shows them required.[^mcp-apps-spec-2026-01-26]

  ```ts
  import { AppBridge } from "@modelcontextprotocol/ext-apps/app-bridge";

  export function followViewSize(bridge: AppBridge, frame: HTMLIFrameElement) {
    bridge.addEventListener("sizechange", ({ width, height }) => {
      const style = getComputedStyle(frame);
      const borderBox = style.boxSizing === "border-box";
      if (height !== undefined) {
        const extra = borderBox ? parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth) : 0;
        frame.style.height = `${height + extra}px`;
      }
      if (width !== undefined) frame.style.minWidth = `min(${width}px, 100%)`;
    });
  }
  ```

  The border correction and the `min(…, 100%)` width follow ext-apps
  basic-host, which adds the border on a `border-box` frame "to prevent a
  resize feedback loop".[^ext-apps-basic-host-1-7-5]

### 2. The view does not send it

- **Check.** No `size-changed` messages appear when the content changes.
  - **Was auto-resize turned off, perhaps by accident?** `new App(info)` with no
    options turns it on, because the default options object is
    `{ autoResize: true }`. Passing any options object replaces that default:
    `new App(info, caps, { strict: true })` leaves `autoResize` unset, and the
    view sends nothing.[^ext-apps-repo] `useApp` defaults `autoResize` to
    true.[^ext-apps-1-7-5]
  - **Is the content outside normal flow?** The SDK watches
    `document.documentElement` and `document.body` with a
    `ResizeObserver`.[^ext-apps-1-7-5] Content positioned `fixed` or
    `absolute` does not change their size, so nothing is reported.
- **Fix (view).** Pass `autoResize: true` whenever you pass options, and keep
  the root in normal flow. For an unusual layout, report the size yourself
  with `app.sendSizeChanged({ width, height })`.

### 3. The host fixed the height

- **Check.** `containerDimensions` contains `height`. Then the host, not the
  view, decides the size; the spec's view guidance is to fill it with
  `100vh`.[^mcp-apps-spec-2026-01-26]
- **Fix (host).** For inline display, send `maxHeight` rather than `height`,
  so the view can drive it. Keep a fixed `height` for full screen.

### 4. A feedback loop between the view's CSS and the frame

The SDK measures the height the content needs (it sets `<html>` to
`max-content` for a moment) and reports only when the size has
changed.[^ext-apps-repo] Two loops survive that:

- **It never shrinks.** The view gives `body`, or a child, `height: 100vh` or
  `min-height: 100vh` while the host is flexible. `100vh` is the frame's own
  height, so the content always needs at least the current height.
- **It creeps up.** The host sets the frame's height to the reported height on
  a `border-box` frame with a border. Each report loses the border, the
  content reflows, and the next report is a little larger.
- **Fix (view).** Apply `100vh` only when `containerDimensions` has a fixed
  `height`, as the spec's sample does.[^mcp-apps-spec-2026-01-26]

  ```ts
  import { App } from "@modelcontextprotocol/ext-apps";

  export function applyContainer(app: App) {
    const dims = app.getHostContext()?.containerDimensions;
    const root = document.documentElement.style;
    root.height = dims && "height" in dims ? "100vh" : "";
    root.maxHeight = dims && "maxHeight" in dims && dims.maxHeight ? `${dims.maxHeight}px` : "";
  }
  // Call after connect() and on every "hostcontextchanged" event.
  ```

- **Fix (host).** Add the border on a `border-box` frame, as in cause 1.

### 5. The host's maximum, with no inner scroll

- **Check.** The frame stops at `containerDimensions.maxHeight` and the rest is
  cut off. basic-host sends `maxHeight: 6000` by
  default.[^ext-apps-basic-host-1-7-5]
- **Fix (view).** Give long content its own scroll area inside the maximum,
  or offer full screen when the host lists it in `availableDisplayModes`.

### 6. A display-mode change left old dimensions

- **Check.** The size is wrong only after switching between inline and full
  screen. The last `host-context-changed` carried `displayMode` but no new
  `containerDimensions`.
- **Fix (host).** Send new `containerDimensions` after the layout has changed.
  basic-host does this from a `ResizeObserver` on the frame, because sending
  them with the display-mode answer races the layout.[^ext-apps-basic-host-1-7-5]

## After the fix

- Open and close a drawer: the frame grows and shrinks with it.
- Resize the window: the view re-flows and the reported width follows.
- Leave the view alone: no `size-changed` messages arrive while nothing
  changes, because the SDK sends only on a change.[^ext-apps-repo]

## Related

- [Host context and theming](/spec/host-context-and-theming.md) (container
  dimensions) and [display modes](/spec/display-modes.md).
- [App bridge](/sdk/app-bridge.md) and [React hooks](/sdk/react-hooks.md)
  (`useAutoResize`).
- [Blank iframe](/playbooks/blank-iframe.md), cause 6.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Container Dimensions": "Dimension Modes", "View Behavior" (the `100vh` sample) and "Host Behavior" ("hosts MUST listen for `ui/notifications/size-changed`"); and `ui/notifications/size-changed` under "MCP Apps Specific Messages": https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `AppOptions.autoResize`, `App.setupSizeChangedNotifications` and `App.sendSizeChanged` in `dist/src/app.d.ts`; `McpUiSizeChangedNotification` in `dist/src/spec.types.d.ts`; `UseAppOptions.autoResize` in `dist/src/react/useApp.d.ts`; @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: `src/app.ts` at v1.7.5: the `App` constructor's default `options = { autoResize: true }`, `connect()` calling `setupSizeChangedNotifications` only `if (this.options?.autoResize)`, and `setupSizeChangedNotifications` (the `max-content` measurement; "Only send if size actually changed"): https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/app.ts
[^ext-apps-basic-host-1-7-5]: ext-apps `examples/basic-host/src/implementation.ts` at v1.7.5: `onsizechange` with the `border-box` correction and `min(…, 100%)` width, `containerDimensions: { maxHeight: 6000 }`, and the `ResizeObserver` on the iframe: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/examples/basic-host/src/implementation.ts
[^copilotkit-react-core-1-71-2]: `MCPAppsActivityRenderer` in `dist/copilotkit-qK-Q3rmE.mjs`: `iframe.style.height = "100px"` at creation, then the reported height from `onSizeChanged`; @copilotkit/react-core 1.71.2: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
