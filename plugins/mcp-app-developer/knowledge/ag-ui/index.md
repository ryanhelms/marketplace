# AG-UI

How MCP Apps travel over AG-UI 0.0.59, the protocol between an agent backend and a chat frontend. AG-UI carries events and state; the frontend decides how to draw them.

- [AG-UI events and the mcp-apps activity](/ag-ui/events-and-activities.md) — `ACTIVITY_SNAPSHOT`, `ACTIVITY_DELTA`, `RunAgentInput`, and the content of an `mcp-apps` activity.
- [The AG-UI MCP Apps middleware](/ag-ui/mcp-apps-middleware.md) — what `@ag-ui/mcp-apps-middleware` 0.1.2 does to model and UI results, and its limits.
- [Proxied MCP requests](/ag-ui/proxied-requests.md) — `forwardedProps.__proxiedMCPRequest`, who sends and answers it, and what happens when the agent endpoint does not understand it.
- [HttpAgent without a CopilotKit runtime](/ag-ui/http-agent.md) — handing `HttpAgent` straight to CopilotKit, and why an app's calls should not go through `runAgent()`.
