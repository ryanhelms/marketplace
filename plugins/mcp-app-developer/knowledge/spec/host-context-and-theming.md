---
type: Specification
title: Host context and theming
description: The host tells the view about the tool call, theme, CSS variables, fonts, display mode, container size, locale and device through hostContext, and updates it with partial host-context-changed notifications.
tags: [mcp-apps, spec, host-context, theming, css-variables, container-dimensions]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:53:28Z"
stale_after: "2027-01-26T22:53:28Z"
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
---

# Host context and theming

**`hostContext` is everything the view knows about where it is running.** The host SHOULD send it in the `ui/initialize` result and MAY update it later with `ui/notifications/host-context-changed`.[^mcp-apps-spec-2026-01-26] Every field inside it is optional, so a view needs a sensible default for each.

## The fields

| Field | Type | Meaning |
|---|---|---|
| `toolInfo` | `{ id?: RequestId, tool: Tool }` | The tool call that created this view, including the JSON-RPC id of the `tools/call` request |
| `theme` | `"light" \| "dark"` | Current colour theme |
| `styles.variables` | `Record<McpUiStyleVariableKey, string \| undefined>` | Standard CSS custom properties |
| `styles.css.fonts` | `string` | `@font-face` rules and/or `@import` statements |
| `displayMode` | `"inline" \| "fullscreen" \| "pip"` | How the view is shown now |
| `availableDisplayModes` | `string[]` | Modes the host supports |
| `containerDimensions` | see below | Fixed or maximum width and height |
| `locale` | `string` (BCP 47) | For example `"en-CA"` |
| `timeZone` | `string` (IANA) | For example `"America/Toronto"` |
| `userAgent` | `string` | Host application identifier |
| `platform` | `"web" \| "desktop" \| "mobile"` | For responsive layout |
| `deviceCapabilities` | `{ touch?, hover? }` | Input capabilities |
| `safeAreaInsets` | `{ top, right, bottom, left }` | Safe area boundaries in pixels |

All fields are from the specification's `HostContext`.[^mcp-apps-spec-2026-01-26]

### How 1.7.5 differs

- `McpUiHostContext` also has an index signature, and its schema passes unknown top-level fields through, for forward compatibility.[^ext-apps-1-7-5][^ext-apps-repo]
- `availableDisplayModes` is typed as the three modes, not `string[]`. The 1.7.5 `App` validates the context against its schema, so one unknown mode string makes it reject the whole context. In the `ui/initialize` result that makes `App.connect()` fail.[^ext-apps-repo]
- The `ui/initialize` result must carry `hostContext` in 1.7.5, even though the specification only says SHOULD. Send at least `{}`. See [Capability negotiation](/spec/capability-negotiation.md).

## Container dimensions

Each axis is independent and has three modes:[^mcp-apps-spec-2026-01-26]

| Mode | Field | Who sets the size |
|---|---|---|
| Fixed | `height` or `width` | The host. The view fills it. |
| Flexible | `maxHeight` or `maxWidth` | The view, up to the maximum. |
| Unbounded | omitted | The view, with no limit. |

When a dimension is flexible, the host MUST listen for `ui/notifications/size-changed` and resize the iframe.[^mcp-apps-spec-2026-01-26]

## Theming with CSS variables

Hosts can pass any subset of the standard variables, or no `styles` at all.[^mcp-apps-spec-2026-01-26] Hosts should write theme-aware values with CSS `light-dark()`.[^mcp-apps-spec-2026-01-26] The standard keys fall into these groups:[^mcp-apps-spec-2026-01-26]

| Group | Key pattern | Variants |
|---|---|---|
| Background | `--color-background-*` | primary, secondary, tertiary, inverse, ghost, info, danger, success, warning, disabled |
| Text | `--color-text-*` | primary, secondary, tertiary, inverse, info, danger, success, warning, disabled, ghost |
| Border | `--color-border-*` | primary, secondary, tertiary, inverse, ghost, info, danger, success, warning, disabled |
| Ring | `--color-ring-*` | primary, secondary, inverse, info, danger, success, warning |
| Font family | `--font-sans`, `--font-mono` | — |
| Font weight | `--font-weight-*` | normal, medium, semibold, bold |
| Text size / line height | `--font-text-{xs,sm,md,lg}-size`, `--font-text-{xs,sm,md,lg}-line-height` | — |
| Heading size / line height | `--font-heading-{xs,sm,md,lg,xl,2xl,3xl}-size`, `--font-heading-{…}-line-height` | — |
| Radius | `--border-radius-*` | xs, sm, md, lg, xl, full |
| Border width | `--border-width-regular` | — |
| Shadow | `--shadow-*` | hairline, sm, md, lg |

That is 76 keys. The 1.7.5 type `McpUiStyleVariableKey` has exactly the same 76.[^ext-apps-1-7-5]

Spacing is left out on purpose: the specification says layouts break when spacing varies from the original design. There is also no shared component library.[^mcp-apps-spec-2026-01-26]

### Use only the standard key names

- **View:** set your own fallback value for every variable you use, because a host may send some, all or none. Partial sets can clash, for example some colour variables without the rest.[^mcp-apps-spec-2026-01-26]
- **View:** the specification's own fallback example writes `--border-radius-small`, which is not a standard key. The standard key is `--border-radius-sm`.[^mcp-apps-spec-2026-01-26]
- **Host:** send no other keys in `styles.variables`. The 1.7.5 schema accepts only the 76 standard keys. One extra key makes the `App` reject the whole host context, and in the `ui/initialize` result that makes `connect()` fail.[^ext-apps-repo]

```css
:root {
  --color-background-primary: light-dark(#ffffff, #0f1720);
  --color-text-primary: light-dark(#14202b, #f4f6f8);
  --border-radius-sm: 6px;
}
.card {
  background: var(--color-background-primary);
  color: var(--color-text-primary);
  border-radius: var(--border-radius-sm);
}
```

### Fonts

`styles.css.fonts` may hold `@font-face` rules, `@import` statements, or both. The view injects it, for example with `applyHostFonts()`.[^mcp-apps-spec-2026-01-26] Fonts loaded from another origin still need that origin in the resource's CSP ([CSP and permissions](/spec/csp-and-permissions.md)).

## SDK helpers (1.7.5)

| Helper | Import | What it does |
|---|---|---|
| `applyHostStyleVariables(styles, root?)` | `@modelcontextprotocol/ext-apps` | Sets each defined variable on `document.documentElement`, or on `root` |
| `applyHostFonts(fontCss)` | same | Injects the font CSS |
| `applyDocumentTheme(theme)` / `getDocumentTheme()` | same | Sets `data-theme` and the CSS `color-scheme` on the root element, or reads the theme |
| `useHostStyleVariables`, `useHostFonts`, `useHostStyles`, `useDocumentTheme` | `@modelcontextprotocol/ext-apps/react` | The same, as React hooks |

`useHostStyleVariables` applies the theme with `applyDocumentTheme`, which sets `color-scheme`, so `light-dark()` values resolve correctly.[^ext-apps-1-7-5] See [React hooks](/sdk/react-hooks.md).

## What this means for a host

- Send `theme` and a complete set of the colour variables you use, not a few, to avoid clashes.
- Send `containerDimensions`, so the view knows whether to fill the space or report its size.
- Update with `setHostContext()` (1.7.5), which sends only the fields that changed.[^ext-apps-1-7-5]

## What this means for a view

Apply the initial context from `getHostContext()`, then apply each change in `onhostcontextchanged`.[^ext-apps-patterns-1-7-5] See [Theme mismatch](/playbooks/theme-mismatch.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Host Context in `McpUiInitializeResult`", "Container Dimensions", "Theming" (Current Standardized Variables, Host Behavior, View Behavior), "Custom Fonts", "Design Decisions" §4. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/spec.types.d.ts` (`McpUiHostContext`, `McpUiStyleVariableKey`), `dist/src/styles.d.ts` (`applyHostStyleVariables`, `applyHostFonts`, `applyDocumentTheme`, `getDocumentTheme`), `dist/src/react/useHostStyles.d.ts`, `dist/src/app-bridge.d.ts` (`setHostContext`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/generated/schema.ts` (`McpUiHostContextSchema`, `McpUiStylesSchema`, `McpUiInitializeResultSchema`), `src/app.ts` (`App.connect`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps Patterns guide at v1.7.5 — "Adapting to host context (theme, styling, fonts, and safe areas)". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
