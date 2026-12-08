---
type: Integration Guide
title: CopilotKit and AG-UI versions for MCP Apps
description: CopilotKit 1.71.2 pins AG-UI 0.0.59; CopilotKit's documented MCP Apps path needs runtime 1.76.0, the first release on AG-UI 1.x, which a host that emits the activity and serves app calls itself does not need.
tags: [copilotkit, ag-ui, versions, upgrade, runtime, ext-apps]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
  - id: copilotkit-mcp-apps-docs
    resource: https://docs.copilotkit.ai/generative-ui/mcp-apps
    title: "CopilotKit documentation: MCP Apps"
  - id: copilotkit-runtime-1-76-0
    resource: https://www.npmjs.com/package/@copilotkit/runtime/v/1.76.0
    title: "@copilotkit/runtime 1.76.0"
  - id: copilotkit-react-core-1-76-0
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.76.0
    title: "@copilotkit/react-core 1.76.0"
  - id: ag-ui-mcp-apps-middleware
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
    title: "@ag-ui/mcp-apps-middleware 0.1.2"
  - id: ag-ui-mcp-apps-middleware-0-1-1
    resource: https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.1
    title: "@ag-ui/mcp-apps-middleware 0.1.1"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
---

# CopilotKit and AG-UI versions for MCP Apps

**CopilotKit 1.71.2 pins AG-UI 0.0.59.** CopilotKit's documented MCP Apps path needs `@copilotkit/runtime` 1.76.0 or later, the first release built on `@ag-ui/client` 1.x, because the current middleware needs 1.x.[^copilotkit-mcp-apps-docs][^copilotkit-runtime-1-76-0]

**A host can do without that runtime.** If its backend emits the `mcp-apps` activity itself ([events and activities](/ag-ui/events-and-activities.md)), serves app calls on its own routes, and draws apps with its own renderer ([overriding the renderer](/copilotkit/overriding-the-renderer.md)), a CopilotKit upgrade is not needed for MCP Apps.

## What 1.71.2 pins

| Package | Version | How it gets there |
|---|---|---|
| `@copilotkit/react-core` | 1.71.2 | your app |
| `@copilotkit/core`, `@copilotkit/shared`, `@copilotkit/mcp-apps-renderer`, `@copilotkit/a2ui-renderer` | 1.71.2 | dependencies of react-core, exact |
| `@ag-ui/client`, `@ag-ui/core` | 0.0.59 | dependencies of react-core, exact |
| `@modelcontextprotocol/ext-apps` | 1.7.5 | dependency of the renderer (`^1.7.5`) |

The versions come from the packages' manifests.[^copilotkit-react-core-1-71-2][^copilotkit-mcp-apps-renderer-1-71-2]

**AG-UI cannot move to 1.x without moving CopilotKit.** `@copilotkit/react-core` 1.71.2 depends on `@ag-ui/client` and `@ag-ui/core` at exactly 0.0.59, and `@copilotkit/mcp-apps-renderer` 1.71.2 lists `@ag-ui/client` 0.0.59 as its peer.[^copilotkit-react-core-1-71-2][^copilotkit-mcp-apps-renderer-1-71-2] `react-core` first moved to `@ag-ui/*` 1.0.1 in 1.76.0.[^copilotkit-react-core-1-76-0]

The renderer reports `MCP_APPS_PROTOCOL_VERSION`, taken from ext-apps' `LATEST_PROTOCOL_VERSION`, which is `"2026-01-26"` in 1.7.5.[^copilotkit-mcp-apps-renderer-1-71-2][^ext-apps-1-7-5]

## What 1.76.0 is for

The CopilotKit docs say, for the current release:[^copilotkit-mcp-apps-docs]

- use `@copilotkit/runtime` 1.76.0 or later;
- attach `MCPAppsMiddleware` to a `BuiltInAgent` with `.use(...)`;
- on a runtime connected to CopilotKit Intelligence, configure the servers with the runtime's `mcpApps` option instead.

The npm packages agree, and add detail:

- `@copilotkit/runtime` 1.75.2 still depends on `@ag-ui/client` 0.0.59; 1.76.0 (published 2026-10-01) depends on 1.0.1. Runtime 1.71.2, 1.75.x, 1.76.0 and 1.83.0 all depend on `@ag-ui/mcp-apps-middleware` `^0.1.1`, so the runtime has shipped the middleware since before 1.76.0.[^copilotkit-runtime-1-76-0]
- In 1.76.0, `BuiltInAgent` is exported from `@copilotkit/runtime/v2`. The `CopilotRuntime` option `mcpApps: {servers}` applies `MCPAppsMiddleware` on any runtime that lists servers, not only on an Intelligence one. On an Intelligence runtime it uses `discoveryFailureMode: "throw"` and also applies to proxied requests.[^copilotkit-runtime-1-76-0]
- The middleware's peer range changed in 0.1.2 (published 2026-10-08) to `@ag-ui/client >=1.0.0`.[^ag-ui-mcp-apps-middleware] 0.1.1 declared `>=0.0.40`; whether its code runs on 0.0.59 was not checked.[^ag-ui-mcp-apps-middleware-0-1-1]

What else changed in CopilotKit's React renderer between 1.71.2 and 1.76.0 was not checked. npm `latest` of `@copilotkit/react-core` was 1.83.0 on 2026-10-28.

## What an overriding host relies on in 1.71.2

Re-check each of these on any CopilotKit upgrade:

| Behaviour | Why it matters | Where it is used |
|---|---|---|
| Your activity renderers are checked before the built-ins | your `mcp-apps` renderer must win | [overriding the renderer](/copilotkit/overriding-the-renderer.md) |
| The resolver falls back to the agent id `"default"` | your renderer must not set `agentId` | the same page |
| `MCPAppsActivityContentSchema` fields | the activity content your backend emits | [events and activities](/ag-ui/events-and-activities.md) |
| `agents__unsafe_dev_only` works with no `runtimeUrl` | registering `HttpAgent` without a runtime | [HttpAgent](/ag-ui/http-agent.md) |
| CopilotKit replaces `agent.headers` on registration | a token set on the agent can be lost | the same page |

The source for each is `@copilotkit/react-core` 1.71.2 and the packages it pins.[^copilotkit-react-core-1-71-2]

## Keep one zod when the host imports ext-apps

ext-apps 1.7.5's `app-bridge` imports `zod/v4`, which zod 3.25.76 also provides as a subpath.[^ext-apps-1-7-5] If your frame imports ext-apps directly next to CopilotKit, check with `npm ls zod` that the bundle still holds one zod copy.

## Upgrade checklist

1. Read the CopilotKit and ext-apps changelogs for renderer, resolver and bridge changes.
2. Run `npm ls zod`.
3. Run the test that pins the renderer order: your renderer draws an `mcp-apps` activity, and no element has `data-testid="mcp-app-iframe"`.
4. Load an app in a real browser and check it draws and answers.
5. Moving to AG-UI 1.x is its own change across the backend, the frontend and CopilotKit. Do not mix it into an MCP Apps change.

## Related

- [The AG-UI MCP Apps middleware](/ag-ui/mcp-apps-middleware.md)
- [CopilotKit's built-in renderer](/copilotkit/builtin-mcp-apps-renderer.md)
- [Capability negotiation](/spec/capability-negotiation.md)

[^copilotkit-mcp-apps-docs]: CopilotKit docs, "MCP Apps": "Use `@copilotkit/runtime` 1.76.0 or later. The current middleware release needs `@ag-ui/client` 1.x", the `BuiltInAgent` `.use()` example, and "Using Intelligence?". Read 2026-10-28; the page describes the current release, not 1.71.2. https://docs.copilotkit.ai/generative-ui/mcp-apps
[^copilotkit-runtime-1-76-0]: `@copilotkit/runtime` 1.76.0 — `package.json` `dependencies` (and `npm view` of 1.71.2 to 1.75.2 for comparison), `package.json` `exports` (`./v2`), `dist/agent/index.d.mts` (`BuiltInAgent`), `dist/v2/runtime/core/runtime.d.mts` (`CopilotRuntimeMiddlewares.mcpApps`) and `dist/v2/runtime/handlers/shared/agent-utils.mjs` (`configureAgentForRequest`). https://www.npmjs.com/package/@copilotkit/runtime/v/1.76.0
[^copilotkit-react-core-1-76-0]: `@copilotkit/react-core` 1.76.0 — `dependencies` (`@ag-ui/client` and `@ag-ui/core` `1.0.1`), from `npm view`. https://www.npmjs.com/package/@copilotkit/react-core/v/1.76.0
[^copilotkit-react-core-1-71-2]: `@copilotkit/react-core` 1.71.2 — `package.json` `dependencies` (`@ag-ui/client` and `@ag-ui/core` `0.0.59`; `@copilotkit/core`, `@copilotkit/shared`, `@copilotkit/mcp-apps-renderer` and `@copilotkit/a2ui-renderer` `1.71.2`), `CopilotKitProvider`, `useRenderActivityMessage`. https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^copilotkit-mcp-apps-renderer-1-71-2]: `@copilotkit/mcp-apps-renderer` 1.71.2 — `package.json` (`dependencies`, `peerDependencies`) and `dist/session.mjs` (`MCP_APPS_PROTOCOL_VERSION`). https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
[^ag-ui-mcp-apps-middleware]: `@ag-ui/mcp-apps-middleware` 0.1.2 — `package.json` `peerDependencies` (`@ag-ui/client >=1.0.0`, `rxjs 7.8.1`). https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.2
[^ag-ui-mcp-apps-middleware-0-1-1]: `@ag-ui/mcp-apps-middleware` 0.1.1 — `peerDependencies` (`@ag-ui/client >=0.0.40`), from `npm view`; the package itself was not read. https://www.npmjs.com/package/@ag-ui/mcp-apps-middleware/v/0.1.1
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `LATEST_PROTOCOL_VERSION` in `dist/src/spec.types.d.ts`; the `zod/v4` import in `dist/src/app-bridge.js`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
