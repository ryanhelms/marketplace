---
type: Playbook
title: The app's colours or fonts do not match the host
description: Diagnose an MCP App that stays light in a dark host, shows off-brand colours or the wrong font, by checking what the host sent, whether the SDK accepted it, whether the values resolve inside the frame, and whether the view maps them onto its own design tokens.
tags: [mcp-apps, playbook, theming, design-tokens, dark-mode, debugging, copilotkit]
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
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# The app's colours or fonts do not match the host

**Symptom:** one of these:

- the app stays light while the host is dark, or the reverse;
- its colours are close to the host's but not the same, or plainly off-brand;
- text is hard to read, or invisible, against its background;
- the font differs from the surrounding chat.

**First move:** look at what the host actually sent, from inside the frame.
Select the innermost frame in the console's context menu (the one that reads
`top`) and run:

```js
const ctx = app.getHostContext();                       // if your view exposes `app`
[ctx?.theme, Object.keys(ctx?.styles?.variables ?? {}).length];
getComputedStyle(document.documentElement).getPropertyValue("--color-background-primary");
[document.documentElement.dataset.theme, getComputedStyle(document.documentElement).colorScheme];
```

The four answers tell you which cause below applies. If `ctx` is `undefined`,
the handshake failed: start with cause 2.

## Likely causes, most likely first

| # | Cause | Quick tell |
|---|---|---|
| 1 | The host sends no style variables, or a fixed theme | `styles` empty; `theme` does not follow the host |
| 2 | The host sends a key or value the SDK rejects | `connect()` failed; no host context at all |
| 3 | The host sends values that do not resolve in the frame | The variable reads `var(--…)` or is empty |
| 4 | The view does not apply the theme | No `data-theme`, or `colorScheme` is `normal` |
| 5 | The view ignores the variables | Computed colours are literals from the bundle |
| 6 | The host does not tell live frames about a change | Right on load, wrong after a toggle |
| 7 | A partial set of variables | Background from the host, text from the view |
| 8 | Fonts not applied or blocked | `font-family` falls back; CSP errors for fonts |

### 1. The host sends no style variables, or a fixed theme

CopilotKit 1.71.2's built-in renderer gives the view the host context
`{ theme: "light", platform: "web" }` and nothing else: no `styles`, always
light, and no later update.[^copilotkit-mcp-apps-renderer-1-71-2] Hosts may
send any subset of the variables, or none.[^mcp-apps-spec-2026-01-26]

- **Check.** `ctx.theme` is `"light"` in a dark host, and the variable count is
  0.
- **Fix (host).** Replace or extend the built-in renderer so it sends the
  host's real theme and style variables, and updates live frames (cause 6).
- **Fix (view).** Make the view look right with nothing from the host: give
  every variable a fallback value in the view's own CSS.[^mcp-apps-spec-2026-01-26]

### 2. The host sends a key or value the SDK rejects

In ext-apps 1.7.5, `styles.variables` accepts only the spec's 76 standard
keys, such as `--color-background-primary` and `--font-sans`. `displayMode`
and `availableDisplayModes` accept only `inline`, `fullscreen` and `pip`.
`App.connect()` parses the whole `ui/initialize` result against that schema,
so one unknown key rejects it, and the view gets no host context at
all.[^ext-apps-repo]

- **Check.** The frame's console shows an error from `connect()` naming a
  style key or a display mode. The view draws, if at all, with its own
  defaults.
- **Fix (host).** Send only standard keys. Map design-token names onto them;
  never pass a token name such as `--surface-page` as a key.

### 3. The host sends values that do not resolve in the frame

The frame is a separate document. A value such as `var(--surface-page)` points
at a custom property that exists only in the host's page.

- **Check.** The `getPropertyValue` line above returns `var(--…)` or an empty
  string.
- **Fix (host).** Send resolved values: read each token with
  `getComputedStyle(document.documentElement).getPropertyValue(token)` and send
  the result, or send `light-dark(<light>, <dark>)` values, as the spec
  suggests.[^mcp-apps-spec-2026-01-26] See
  [host style variables](/techniques/host-style-variables.md).

### 4. The view does not apply the theme

`light-dark()` needs `color-scheme`, and a view's own dark theme is often
scoped to a `data-theme="dark"` attribute. ext-apps' `applyDocumentTheme` sets both the
`data-theme` attribute and `color-scheme` on the document
element.[^ext-apps-1-7-5]

- **Check.** `dataset.theme` is undefined, or `colorScheme` is `normal`.
- **Fix (view).** Call `applyDocumentTheme(ctx.theme)` after `connect()` and
  on each `hostcontextchanged` event, or use `useHostStyles(app,
  app?.getHostContext())` in React.[^ext-apps-1-7-5] Scope the view's own dark
  values to `:root[data-theme="dark"]` so they apply once the attribute is set.

### 5. The view ignores the variables

- **Check.** In Elements, select a heading inside the frame and read the
  computed `color`. Trace it in the Styles pane: a hex value written in the
  view's own CSS means the host was never consulted.
- **Fix (view).** Read colours through CSS variables. Map the host's
  variables onto the view's own token names, with the view's values as
  fallbacks.

### 6. The host does not tell live frames about a change

- **Check.** In the **top** frame's console, run `monitorEvents(window,
  "message")` and toggle the host's theme. No
  `ui/notifications/host-context-changed` appears.
- **Fix (host).** Notify every live frame on a change rather than remounting
  it: a theme switch should reach a live frame without a remount. With `AppBridge.setHostContext`, pass the whole
  context each time: it replaces the stored context and sends only the fields
  that changed.[^ext-apps-1-7-5]

### 7. A partial set of variables

The spec warns that a host passing some colour variables but not others can
clash with the view's own defaults.[^mcp-apps-spec-2026-01-26]

- **Check.** List what arrived:
  `Object.keys(app.getHostContext()?.styles?.variables ?? {})`. Background
  keys without the matching text keys, or the reverse, is the tell.
- **Fix.** Map whole families together: background, text and border. On the
  host, send each family complete.

### 8. Fonts not applied or blocked

- **Check.** The computed `font-family` of `body` is the fallback. The frame's
  console may show `Refused to load the font …`.
- **Fix (view).** Apply `styles.css.fonts` with `applyHostFonts`, and use
  `var(--font-sans, <fallback>)` in CSS.[^ext-apps-1-7-5]
- **Know the policy.** The spec's default CSP has no `font-src`, so under it
  even a `data:` font falls to `default-src 'none'`.[^mcp-apps-spec-2026-01-26]
  A host may add `font-src data:` to its default, in which case a font
  inlined as a `data:` URL loads. A font from another origin needs that origin in the resource's `resourceDomains` (see
  [CSP violation](/playbooks/csp-violation.md)).

## After the fix

- Toggle the host between light and dark: the view follows at once, with no
  reload and no new `resources/read`.
- In each host you target, check body text against its background in both
  themes.

## Related

- [Host context and theming](/spec/host-context-and-theming.md).
- [React hooks](/sdk/react-hooks.md).
- [Host style variables](/techniques/host-style-variables.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: "Theming", "Host Behavior" (any subset; the clash warning; `light-dark()`) and "View Behavior" (fallback values); and the "Restrictive Default" CSP under "UI Resource Format", "Host Behavior", which lists no `font-src`: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `applyDocumentTheme` ("Sets the `data-theme` attribute and CSS `color-scheme` property") and `applyHostFonts` in `dist/src/styles.d.ts`; `useHostStyles` in `dist/src/react/useHostStyles.d.ts`; `AppBridge.setHostContext` in `dist/src/app-bridge.d.ts`; @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: `src/generated/schema.ts` at v1.7.5: `McpUiStylesSchema` (a record keyed by `McpUiStyleVariableKeySchema`, a closed union of 76 literal keys), `McpUiDisplayModeSchema`, and `McpUiInitializeResultSchema`, which `App.connect()` in `src/app.ts` passes to `request`: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/generated/schema.ts
[^copilotkit-mcp-apps-renderer-1-71-2]: `bindMcpApp` in `dist/session.mjs`: `new AppBridge(null, …, { hostContext: { theme: "light", platform: "web" } })`, with no later host-context update; @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
