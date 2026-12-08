---
type: Technique
title: Host style variables instead of shipped brand CSS
description: Style apps with your own design tokens and let the spec's host CSS variables override them when a host sends any, so one app matches each host and still looks right where the host sends nothing.
tags: [mcp-apps, technique, theming, design-tokens, dark-mode, adapter]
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
---

# Host style variables instead of shipped brand CSS

**Build the app on your own design tokens, and let the host's style variables
override them when the host sends any.** The app ships its token CSS as the
fallback. On connect and on every host-context change, it copies the host's
values onto the token names. A host that sends nothing gets your default look;
a host that sends its own values gets its own colours and fonts.

## Why

- **The spec defines one set of names.** Hosts may pass CSS custom properties
  in `hostContext.styles.variables`: 76 names, from
  `--color-background-primary` to `--shadow-lg`, covering colours, type, border
  radius, border width and shadows. Spacing is left out on
  purpose.[^mcp-apps-spec-2026-01-26] The 1.7.5 `McpUiStyleVariableKey` type
  lists the same 76 names.[^ext-apps-1-7-5]
- **Hosts may send any subset, or none.** Apps "should set default fallback
  values" for the variables they use.[^mcp-apps-spec-2026-01-26]
- **Components usually read token names**, such as `--surface-page`,
  `--text-body` and `--border-default`, not the spec's names. Something has to
  translate. The app keeps the mapping itself, as below.
- **The theme switch can line up.** ext-apps' `applyDocumentTheme` sets
  `data-theme` and `color-scheme` on the root element.[^ext-apps-1-7-5] Scope
  your token CSS's dark theme under `:root[data-theme="dark"]` and the same
  call switches it.

## How: the app side

```ts
// src/view/hostTheme.ts
import "./tokens.css"; // your token CSS: light values plus a :root[data-theme="dark"] block
import {
  App, applyDocumentTheme, applyHostFonts,
  type McpUiHostContext, type McpUiStyleVariableKey,
} from "@modelcontextprotocol/ext-apps";

/** Token name -> host variable. An example mapping; keep the real one in one tested file. */
export const TOKEN_FROM_HOST: Record<string, McpUiStyleVariableKey> = {
  "--surface-page": "--color-background-primary",
  "--surface-subtle": "--color-background-secondary",
  "--text-heading": "--color-text-primary",
  "--text-body": "--color-text-primary",
  "--text-muted": "--color-text-secondary",
  "--text-error": "--color-text-danger",
  "--border-default": "--color-border-primary",
  "--font-body": "--font-sans",
  "--radius-sm": "--border-radius-sm",
  "--radius-md": "--border-radius-md",
  "--radius-lg": "--border-radius-lg",
};

export function applyHostTheme(ctx: McpUiHostContext | undefined) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme); // switches the token theme too
  const vars = ctx.styles?.variables;
  const root = document.documentElement.style;
  for (const [token, hostVar] of Object.entries(TOKEN_FROM_HOST)) {
    const value = vars?.[hostVar];
    if (value) root.setProperty(token, value);   // host value wins
    else root.removeProperty(token);             // fall back to the token's own value
  }
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts); // injected once only
}

/** getHostContext() merges each change into what it holds, so re-read it. */
export async function connectWithHostTheme(app: App) {
  app.addEventListener("hostcontextchanged", () => applyHostTheme(app.getHostContext()));
  await app.connect();
  applyHostTheme(app.getHostContext());
}
```

In React, `useHostStyles(app, app?.getHostContext())` applies the spec
variables, the theme and the fonts for you.[^ext-apps-1-7-5] It sets the spec's
names, not your token names, so the token mapping above is still needed if your components
read token names.

## How: the host side

The app is another document. A value such as `var(--surface-page)` means
nothing inside it, so send resolved values.

```ts
import { AppBridge, type McpUiHostContext, type McpUiStyles } from "@modelcontextprotocol/ext-apps/app-bridge";

const HOST_FROM_TOKEN: Partial<Record<keyof McpUiStyles, string>> = {
  "--color-background-primary": "--surface-page",
  "--color-text-primary": "--text-body",
  "--color-text-secondary": "--text-muted",
  "--color-border-primary": "--border-default",
  "--font-sans": "--font-body",
};

export function hostStyles(): McpUiStyles {
  const computed = getComputedStyle(document.documentElement);
  const variables: Partial<McpUiStyles> = {};
  for (const [hostVar, token] of Object.entries(HOST_FROM_TOKEN)) {
    const value = computed.getPropertyValue(token!).trim();
    if (value) variables[hostVar as keyof McpUiStyles] = value;
  }
  return variables as McpUiStyles;
}

/** setHostContext replaces the whole context, so pass all of it every time. */
export function pushTheme(bridge: AppBridge, base: McpUiHostContext, theme: "light" | "dark") {
  bridge.setHostContext({ ...base, theme, styles: { variables: hostStyles() } });
}
```

`setHostContext` sends the app only the fields that were added or changed, and
the new context "fully replaces the internal state".[^ext-apps-1-7-5] The spec
says hosts should use `light-dark()` values, so one set works in both
themes.[^mcp-apps-spec-2026-01-26] Sending the current theme's resolved values
and sending them again on every change, as above, also works.

## Measurable check

- **Every mapped name exists.** A test reads the token CSS and asserts each
  token in `TOKEN_FROM_HOST` is defined there. TypeScript already checks each
  host name against `McpUiStyleVariableKey`. Rename a token; the test fails.
- **Values arrive resolved.** In devtools, pick the frame's context in the
  console and run
  `getComputedStyle(document.documentElement).getPropertyValue('--surface-page')`.
  It returns a colour, not an empty string or a `var(...)`.
- **Toggle without remount.** Switch the host to dark. The app changes theme,
  and the network panel shows no new `resources/read` or tool call.
- **Contrast holds.** Check the app's text against its background in both
  themes in each host you target, against the contrast targets your design
  system sets.

## Pitfalls

- **One unknown key fails the handshake.** A 1.7.5 `App` validates the host
  context with zod, and `styles.variables` may hold only the 76 standard names.
  One extra key, such as a token name, makes `McpUiHostContextSchema` reject the
  whole context (`unrecognized_keys`), so the app's `connect()`
  fails.[^ext-apps-1-7-5] A host maps tokens onto standard names and sends
  nothing else, as `HOST_FROM_TOKEN` does above.
- **Partial sets clash.** The spec warns that a host sending some colour
  variables but not others can mix host and app colours.[^mcp-apps-spec-2026-01-26]
  Map a family (background and text together), not one variable.
- **Fonts change only once.** `applyHostFonts` injects its `<style>` the first
  time and ignores later calls.[^ext-apps-1-7-5] A host that changes fonts
  mid-session is not followed.
- **Fonts blocked by policy.** Host font CSS that loads from another origin
  needs that origin allowed. The spec's default policy names no `font-src`, so
  `default-src 'none'` blocks fonts unless the resource declares
  them.[^mcp-apps-spec-2026-01-26] A brand font in your tokens renders only
  where it is allowed, already installed or inlined.
- **Hard-coded hex in the app.** It ignores the host entirely and breaks dark
  mode.
- **Shared names.** If a token uses a spec name, such as `--font-mono`,
  applying the host's variables directly overwrites the token's value. That is the intended result; know that it happens.

## Related

- [Host context and theming](/spec/host-context-and-theming.md).
- [React hooks](/sdk/react-hooks.md).
- [Theme mismatch](/playbooks/theme-mismatch.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "Theming": "Current Standardized Variables", Host Behavior (any subset; clashes; `light-dark()`), View Behavior (fallback values); "UI Resource Format", Host Behavior (the restrictive default policy, with no `font-src`); and "Design Decisions" item 4 (spacing excluded). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `McpUiStyleVariableKey` in `dist/src/spec.types.d.ts`; `McpUiStylesSchema`, a `z.record` keyed by the 76 literal names, and `McpUiHostContextSchema` in `dist/src/generated/schema.d.ts` (parsing a context with one extra key fails with `unrecognized_keys`, checked against the installed 1.7.5 on 2026-10-28); `applyDocumentTheme`, `applyHostStyleVariables` and `applyHostFonts` ("only injected once") in `dist/src/styles.d.ts`; `useHostStyles` in `dist/src/react/useHostStyles.d.ts`; `App.getHostContext` in `dist/src/app.d.ts`; `AppBridge.setHostContext` in `dist/src/app-bridge.d.ts`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
