# CopilotKit

How CopilotKit 1.71.2 draws MCP Apps in a chat, what its built-in renderer does, and how a host replaces it.

- [CopilotKit v2 renderers](/copilotkit/renderers.md) — tool-call renderers, activity renderers and interrupts, and how each is resolved.
- [CopilotKit's built-in MCP Apps renderer (1.71.2)](/copilotkit/builtin-mcp-apps-renderer.md) — which agent it uses, its nested `srcdoc` sandbox and CSP, which bridge handlers it wires, and its inline styling.
- [CopilotKit and AG-UI versions for MCP Apps](/copilotkit/versions.md) — 1.71.2 and AG-UI 0.0.59, what runtime 1.76.0 changes, and an upgrade checklist.
- [Overriding CopilotKit's MCP Apps renderer](/copilotkit/overriding-the-renderer.md) — register an `mcp-apps` renderer with no `agentId`, and what the replacement must do.
