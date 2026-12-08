# MCP Apps SDK

How to use `@modelcontextprotocol/ext-apps` 1.7.5. Names and signatures come from the 1.7.5 type declarations and the TypeScript source at tag `v1.7.5`. The full examples in Server helpers, App class, React hooks and App bridge were type-checked against 1.7.5 in an empty directory. The signature listings and the Vite config were not.

## Servers

- [Server helpers](/sdk/server-helpers.md) — `registerAppTool`, `registerAppResource` and `getUiCapability` from `@modelcontextprotocol/ext-apps/server`.
- [Single-file build](/sdk/single-file-build.md) — bundling a view into one HTML file with Vite and `vite-plugin-singlefile`.

## Views

- [App class](/sdk/app-class.md) — the view's connection: listeners, `connect()`, `callServerTool` and the other requests, and how to check which of them a host accepts.
- [React hooks](/sdk/react-hooks.md) — `useApp`, `useHostStyles` and the other hooks from `@modelcontextprotocol/ext-apps/react`.

## Hosts

- [App bridge](/sdk/app-bridge.md) — `AppBridge` from `@modelcontextprotocol/ext-apps/app-bridge`, why a host should give it a `null` client, and what it leaves to the host (visibility, frames, CSP, origins).
