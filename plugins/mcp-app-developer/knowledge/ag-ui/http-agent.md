---
type: Integration Guide
title: HttpAgent without a CopilotKit runtime
description: A frontend can hand @ag-ui/client HttpAgent instances straight to CopilotKitProvider with no CopilotKit runtime; then every runAgent() posts a run to the agent backend, so an MCP App's calls should not go through the agent.
tags: [ag-ui, HttpAgent, copilotkit, runAgent, headers, context]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:56:33Z"
stale_after: "2027-01-26T22:56:33Z"
sources:
  - id: ag-ui-client-0-0-59
    resource: https://www.npmjs.com/package/@ag-ui/client/v/0.0.59
    title: "@ag-ui/client 0.0.59"
  - id: copilotkit-react-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
    title: "@copilotkit/react-core 1.71.2"
  - id: copilotkit-core-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/core/v/1.71.2
    title: "@copilotkit/core 1.71.2"
---

# HttpAgent without a CopilotKit runtime

**CopilotKit can run without its runtime.** A frontend can build `HttpAgent`s from `@ag-ui/client` that post to its own agent backend, and hand them straight to `CopilotKitProvider` through `agents__unsafe_dev_only`. With no `runtimeUrl` set, CopilotKit has no runtime to call.[^copilotkit-react-core-1-71-2]

For MCP Apps this has one main consequence: **every `runAgent()` call is a run of the agent backend.** An app's reads and writes should use the host's own routes, never the agent.

## How `HttpAgent` works

`HttpAgent` posts one `RunAgentInput` as JSON to its `url`, with `Accept: text/event-stream`, and parses the streamed AG-UI events.[^ag-ui-client-0-0-59]

| Member | What it does |
|---|---|
| `new HttpAgent({url, headers?, fetch?, agentId?, description?, threadId?, initialMessages?, initialState?, debug?})` | creates the agent; `headers` is copied |
| `headers` | sent with every run, merged under `Content-Type` and `Accept`; a bearer token goes here |
| `threadId`, `messages`, `state` | what the next run sends (activity messages are left out) |
| `runAgent({runId?, tools?, context?, forwardedProps?, resume?, abortController?})` | runs once; resolves to `{result, newMessages}` |
| `abortRun()` | aborts the request |
| `use(...middlewares)` | wraps the run in middleware |
| `addMessage`, `addMessages`, `setMessages`, `setState` | edit what the next run sends |

`result` is the `result` field of `RUN_FINISHED`. A backend that never sets it returns `undefined` there.[^ag-ui-client-0-0-59]

## Things to know when you wire it

- **The `"default"` agent id.** Several CopilotKit hooks fall back to the agent id `"default"` when the chat configuration names no agent.[^copilotkit-react-core-1-71-2] If you register your agent under another id, also register an agent under `"default"`, or set the chat configuration.
- **Headers get replaced.** CopilotKit assigns `agent.headers` a new object when it registers an agent and whenever its headers change. It builds that object from the headers the agent had the first time CopilotKit saw it, plus CopilotKit's own.[^copilotkit-core-1-71-2] A token you set on the agent after registration can be lost; set it again after the provider mounts.

## What this means for MCP Apps

1. **Do not call `agent.runAgent()` for an app request.** It starts a run in your agent backend. See [proxied requests](/ag-ui/proxied-requests.md).
2. **Do not rely on the `agent` prop an activity renderer receives.** CopilotKit resolves it from the chat configuration's agent id, falling back to `"default"`.[^copilotkit-react-core-1-71-2] Unless you configured it, that may be an agent without the person's token, thread or messages.
3. **Send app calls to the host's own routes**, with the person's credentials added by the page, so the frame never sees them.
4. **Hold `ui/update-model-context` for the next run.** AG-UI's `RunAgentInput.context` (`[{description, value}]`) can carry it, if your backend reads `context`. See [model context updates](/techniques/model-context-updates.md).

## Checks

- With the network panel open, page and drill down in an app. Only the host's app routes appear; no request to the agent endpoint.
- A test sends an app `tools/call` and asserts that the chat agent's `messages` did not change.
- A test asserts that no module of the MCP Apps host calls `runAgent`.

## Related

- [AG-UI events and the mcp-apps activity](/ag-ui/events-and-activities.md)
- [CopilotKit renderers](/copilotkit/renderers.md)

[^ag-ui-client-0-0-59]: `@ag-ui/client` 0.0.59, `dist/index.d.ts` and `dist/index.mjs` — `AgentConfig`, `HttpAgentConfig`, `RunAgentParameters`, `RunHttpAgentConfig`, `RunAgentResult`, `AbstractAgent`, `HttpAgent.requestInit`. https://www.npmjs.com/package/@ag-ui/client/v/0.0.59
[^copilotkit-react-core-1-71-2]: `@copilotkit/react-core` 1.71.2 — `CopilotKitProvider` props (`agents__unsafe_dev_only`, `runtimeUrl`) and `useRenderActivityMessage` (`useCopilotChatConfiguration()?.agentId ?? DEFAULT_AGENT_ID`; `DEFAULT_AGENT_ID` is `"default"` in `@copilotkit/shared`). https://www.npmjs.com/package/@copilotkit/react-core/v/1.71.2
[^copilotkit-core-1-71-2]: `@copilotkit/core` 1.71.2, `src/core/agent-registry.ts` in the package's source map — `applyHeadersToAgent` and the `agentOwnHeaders` snapshot. https://www.npmjs.com/package/@copilotkit/core/v/1.71.2
