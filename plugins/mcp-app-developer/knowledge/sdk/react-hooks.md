---
type: SDK Reference
title: React hooks (@modelcontextprotocol/ext-apps/react)
description: useApp creates and connects an App once per mount, and useHostStyles, useHostStyleVariables, useHostFonts, useDocumentTheme and useAutoResize apply host theming and sizing in React views.
tags: [mcp-apps, sdk, react, hooks, typescript]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:55:49Z"
stale_after: "2027-01-26T22:55:49Z"
sources:
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
---

# React hooks

**Use `useApp` to create and connect the `App`, and add listeners in its `onAppCreated` callback.** Then call `useHostStyles(app, app?.getHostContext())` for theming. The hooks are optional; `App` works with any framework.[^ext-apps-repo]

## Import paths (1.7.5)

| Path | Use |
|---|---|
| `@modelcontextprotocol/ext-apps/react` | With a bundler. Re-exports everything from the main entry point, so `App`, the style helpers and the types come from here too. |
| `@modelcontextprotocol/ext-apps/react-with-deps` | The same with the SDK and zod bundled in. It still imports `react`. |

`react` and `react-dom` 17, 18 or 19 are optional peer dependencies.[^ext-apps-1-7-5]

## The hooks

| Hook | Signature | What it does |
|---|---|---|
| `useApp` | `useApp({ appInfo, capabilities, onAppCreated?, autoResize?, strict? }): { app, isConnected, error }` | Creates an `App`, connects it to `window.parent`, reports the state |
| `useHostStyles` | `useHostStyles(app, initialContext?)` | Runs the next two hooks |
| `useHostStyleVariables` | `useHostStyleVariables(app, initialContext?)` | Sets `styles.variables` on `document.documentElement`, and the `data-theme` attribute and `color-scheme` from `theme` |
| `useHostFonts` | `useHostFonts(app, initialContext?)` | Adds `styles.css.fonts` as a `<style>` element |
| `useDocumentTheme` | `useDocumentTheme(): "light" \| "dark"` | The document's theme, updated when `data-theme` or the `class` attribute changes |
| `useAutoResize` | `useAutoResize(app, elementRef?)` | Starts size reporting by hand; rarely needed |

All signatures are in `dist/src/react/*.d.ts`.[^ext-apps-1-7-5] In `useApp`, `autoResize` defaults to `true`, `capabilities` is required, and `app` is `null` until `connect()` has finished. Every other hook accepts a `null` app.[^ext-apps-repo]

## Minimal view

```tsx
import { useState, type ReactElement } from "react";
import { useApp, useHostStyles } from "@modelcontextprotocol/ext-apps/react";

type Rfi = { id: string; subject: string; daysOpen: number };
type RfiPage = { projectId: string; rows: Rfi[]; next?: string };

export function RfiAgingView(): ReactElement {
  const [page, setPage] = useState<RfiPage | null>(null);
  const [failed, setFailed] = useState(false);

  const { app, isConnected, error } = useApp({
    appInfo: { name: "rfi-aging", version: "1.0.0" },
    capabilities: { availableDisplayModes: ["inline"] },
    onAppCreated: (created) => {
      // Runs before connect(), so the first result cannot be missed.
      created.addEventListener("toolresult", (result) => {
        if (result.isError) setFailed(true);
        else setPage(result.structuredContent as RfiPage);
      });
      created.addEventListener("toolcancelled", () => setFailed(true));
    },
  });

  // `app` stays null until connect() has finished, so this applies the context from the handshake.
  useHostStyles(app, app?.getHostContext());

  if (error || failed) return <p role="alert">The RFI list could not be loaded.</p>;
  if (!isConnected || !page) return <RfiSkeleton />;
  return <RfiTable rows={page.rows} />;
}

declare function RfiSkeleton(): ReactElement;
declare function RfiTable(props: { rows: Rfi[] }): ReactElement;
```

This snippet was type-checked with TypeScript 5.9.3 (`strict`, `skipLibCheck`, `jsx: react-jsx`) against `@modelcontextprotocol/ext-apps` 1.7.5, `@modelcontextprotocol/sdk` 1.30.0, `react` 19 and `@types/react` 19, in an empty directory.

## Gotchas

- **`useApp` runs once.** Its effect has no dependencies, so it ignores option changes after the first mount, to avoid reconnect loops.[^ext-apps-repo]
- **The `App` is closed on unmount.** The 1.7.5 code closes it in the effect's cleanup, and also closes it straight after the handshake if the component unmounted meanwhile. The hook's doc comment says the opposite, that the `App` is not closed; the code, published the same way in `dist/src/react/index.js`, is what runs.[^ext-apps-repo][^ext-apps-1-7-5]
- **React Strict Mode connects twice in development.** The first `App` is closed and a second one sends `ui/initialize` again. 1.7.5's `AppBridge` warns about a second `ui/initialize` and answers it normally.[^ext-apps-repo]
- **Only `autoResize` and `strict` pass through.** For `allowUnsafeEval` or other `AppOptions`, create the `App` yourself. If you turn auto-resize off there, `useAutoResize(app)` turns it back on.[^ext-apps-repo]
- **Add listeners in `onAppCreated`.** It runs after the `App` is created and before the handshake. A listener added later in a `useEffect` can miss the one-shot tool events, and `app` is `null` until the handshake is over anyway.[^ext-apps-repo]
- **`hostcontextchanged` carries only what changed.** If you keep host context in React state, merge it: `setCtx(prev => ({ ...prev, ...partial }))`. The `useApp` example in the 1.7.5 source does exactly that. `app.getHostContext()` is already merged.[^ext-apps-repo]
- **Fonts are applied once.** `applyHostFonts` adds a `<style id="__mcp-host-fonts">` and does nothing if that element already exists. So a later `styles.css.fonts` from the host is ignored until the view reloads.[^ext-apps-repo]
- **`useAutoResize`'s `elementRef` is unused.** The hook always observes `document.body` and `document.documentElement`; the source says passing a ref only causes extra effect runs.[^ext-apps-repo]

[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/react/index.d.ts`, `useApp.d.ts`, `useHostStyles.d.ts`, `useDocumentTheme.d.ts`, `useAutoResize.d.ts`; `dist/src/react/index.js` (the `useApp` cleanup) and `react-with-deps.js` (imports); `package.json` (`exports`, `peerDependencies`, `peerDependenciesMeta`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/react/useApp.tsx` (`useApp`, its doc comment and example), `src/react/useHostStyles.ts`, `src/react/useDocumentTheme.ts`, `src/react/useAutoResize.ts`, `src/styles.ts` (`applyDocumentTheme`, `applyHostFonts`), `src/app-bridge.ts` (`_oninitialize`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
