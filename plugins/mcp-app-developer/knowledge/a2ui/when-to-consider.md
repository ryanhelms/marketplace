---
type: Integration Guide
title: When to consider A2UI
description: A2UI lets an agent send declarative component descriptions that the client draws with its own native components. CopilotKit 1.71.2 ships a renderer that stays inactive until configured, and this page sets out when A2UI is worth adopting.
tags: [a2ui, generative-ui, copilotkit, native-components, mcp-apps, decision]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:55:49Z"
stale_after: "2027-01-26T22:55:49Z"
sources:
  - id: a2ui-docs
    resource: https://a2ui.org
    title: "A2UI documentation"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: copilotkit-a2ui-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/a2ui-renderer/v/1.71.2
    title: "@copilotkit/a2ui-renderer 1.71.2"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
---

# When to consider A2UI

**A2UI is a declarative UI protocol.** The agent sends JSON that describes components from a catalog the client already trusts. The client draws them with its own native widgets. The agent's response is data, not code that runs in the browser.[^a2ui-docs]

**CopilotKit 1.71.2 installs an A2UI renderer with `@copilotkit/react-core`, but it stays off until you turn it on.**[^copilotkit-react-core-1-71-2]

## What A2UI is

From the A2UI site, read on 2026-10-28:[^a2ui-docs]

- It is Apache 2.0 licensed, created by Google with contributions from CopilotKit and the open-source community.
- v0.9.1 is the current production release, v1.0 is a release candidate, v0.9 is the previous stable version and v0.8 is legacy.
- Messages are a flat, streaming JSON format, so a model can build a UI step by step.
- The agent may use only components from the client's catalog.
- The site names renderers for Angular, Flutter, Lit and Markdown, and says the same response renders on React or native mobile too.
- The site has three guides on combining A2UI with MCP:
  - **"A2UI over MCP"** returns A2UI JSON from MCP tool calls.
  - **"MCP Apps in A2UI"** shows an MCP App as a custom component in an A2UI catalog. It runs in a double-iframe sandbox whose inner frame never gets `allow-same-origin`. The app's actions go to the agent, which updates the shared state.
  - **"A2UI in MCP Apps"** has an MCP App draw A2UI itself. A tool returns an `application/a2ui+json` resource, and the app feeds it to its own A2UI renderer. Its sample sends custom `ui/…` methods to the host. A host that refuses methods it does not list will not run that sample unchanged.

## How it differs from the other two options

| | Native CopilotKit component | MCP App | A2UI |
|---|---|---|---|
| Who writes the UI code | the host's team | the MCP server's team | the catalog's authors; the agent only composes their components |
| Where it runs | the host page | a sandboxed iframe | the host page, as native components |
| What crosses the wire | tool arguments or activity content | tool result plus a `ui://` HTML resource | component descriptions and data |
| Isolation needed | none beyond normal review | a sandbox, CSP, origin-checked messages | no code from the agent runs |
| Other hosts that can show it | none | Claude, ChatGPT, VS Code and other MCP Apps hosts | any client with an A2UI renderer and a matching catalog |
| Look and feel | the design system, exactly | host style variables, mapped to tokens by the view | the catalog's components |

The MCP App column follows the ext-apps v1.7.5 README's list of supported clients.[^ext-apps-repo]

## A2UI in CopilotKit 1.71.2

- `@copilotkit/a2ui-renderer` 1.71.2 is a dependency of `@copilotkit/react-core` 1.71.2. It depends on `@a2ui/web_core` 0.10.4 and `zod ^3.25.75`, and exports `A2UIRenderer`, `A2UIProvider`, `createCatalog`, `basicCatalog` and related helpers.[^copilotkit-a2ui-renderer-1-71-2]
- Its activity type is `a2ui-surface`.[^copilotkit-react-core-1-71-2]
- `CopilotKitProvider` turns it on only when the runtime reports A2UI as enabled, or when the provider's `a2ui` prop has a `catalog`. It then puts the A2UI renderer first among its built-in activity renderers. The app's own `renderActivityMessages` still come before every built-in one.[^copilotkit-react-core-1-71-2]
- A `CopilotKitProvider` with no `runtimeUrl` and no `a2ui` prop leaves A2UI inactive.[^copilotkit-react-core-1-71-2]

## When to consider it

These are this bundle's suggestions. Consider A2UI when most of them hold:

- **The UI should be composed, not coded.** For example, a card that varies with each question, which nobody wants to build as one more native component.
- **The data spans systems.** An MCP App normally talks to its own server. See [One server, one app](/patterns/one-server-one-app.md).
- **Your design system can be the catalog.** Its components would need a mapping to A2UI catalog entries.
- **No other host needs to show it.** If Claude or another MCP host must show it too, an MCP App is the portable choice.
- **An agent you work with already speaks A2UI.**

Do not use it for server-supplied interfaces that should work in every MCP host; those are MCP Apps. Do not use it for fixed host cards either; those stay native components.

## What adopting it would take

A list of the pieces, not a plan:

| Piece | Work |
|---|---|
| Renderer | the CopilotKit `a2ui` prop with a catalog, or your own entry in `renderActivityMessages` |
| Catalog | a mapping from A2UI components to your design-system components, with tests |
| Agent backend | emit the `a2ui-surface` activity from the run |
| Security review | actions from a surface follow the same write rule as apps ([held-write confirmation](/patterns/held-write-confirmation.md)) |

## Related

- [CopilotKit v2 renderers](/copilotkit/renderers.md)
- [Native override pattern](/patterns/native-override.md)
- [MCP Apps overview](/spec/overview.md)

[^a2ui-docs]: A2UI documentation — home page ("Specification Versions", "Secure by Design", "LLM-Friendly", "Framework-Agnostic") and the guides "MCP Apps Integration in A2UI Surfaces" (`/guides/mcp-apps-in-a2ui/`) and "A2UI Dynamic Rendering within MCP Applications" (`/guides/a2ui-in-mcp-apps/`), read 2026-10-28. https://a2ui.org
[^copilotkit-react-core-1-71-2]: `@copilotkit/react-core` 1.71.2 — `dist/copilotkit-qK-Q3rmE.mjs`: `CopilotKitProvider` (`a2uiActive`, `builtInActivityRenderers`, `allActivityRenderers`), `createA2UIMessageRenderer` (`activityType: "a2ui-surface"`); `package.json` (`dependencies`). https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^copilotkit-a2ui-renderer-1-71-2]: `@copilotkit/a2ui-renderer` 1.71.2 — `package.json` (`dependencies`), `dist/index.d.mts` (exports). https://www.npmjs.com/package/@copilotkit/a2ui-renderer/v/1.71.2
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `README.md`, "Supported Clients". https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
