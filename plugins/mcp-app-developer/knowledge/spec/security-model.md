---
type: Specification
title: Security model
description: MCP Apps treats every view as untrusted code — sandboxed iframes, a separate-origin proxy on web hosts, host-built CSP, auditable JSON-RPC, predeclared templates and host-enforced visibility.
tags: [mcp-apps, spec, security, sandbox, threat-model]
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
  - id: mcp-spec-tools
    resource: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
    title: "MCP specification 2025-11-25: Tools"
---

# Security model

**The host treats every view as untrusted code from a server it may not fully trust.** The view runs in a sandboxed iframe, reaches the network only through declared origins, and can act only through JSON-RPC messages the host checks.[^mcp-apps-spec-2026-01-26]

## Threats the specification names

- A malicious server delivers harmful HTML.
- A compromised view tries to escape the sandbox.
- A view tries to run tools it should not.
- A view exfiltrates sensitive host data.
- A view phishes or socially engineers the user.

All five are from the specification's threat model.[^mcp-apps-spec-2026-01-26]

## Mitigations and who owns them

| Mitigation | Rule | Owner |
|---|---|---|
| Iframe sandbox | All view content MUST render in sandboxed iframes with restricted permissions. The sandbox limits the view from reaching or changing the host; all communication goes through `postMessage`. | Host |
| Separate-origin proxy | A web-page host MUST use a sandbox proxy on a different origin, with `allow-scripts` and `allow-same-origin`. | Host |
| CSP from declarations | The host MUST enforce CSP from resource metadata and MUST block connections to undeclared domains. | Host |
| Auditable messages | All view-to-host traffic is MCP JSON-RPC. The host should validate every incoming message, reject malformed ones, and log view-initiated calls. | Host |
| Predeclared templates | The host receives templates before the tool runs. It can review them, hash them, warn users, and keep allowlists or blocklists by hash. | Host |
| Visibility | The host MUST keep non-`"model"` tools out of the agent's list and MUST reject view calls to non-`"app"` tools. | Host |
| Consent | The host MAY ask the user before acting on `ui/message`, and MAY block forwarded messages or require approval for them. | Host |

Every rule in the table comes from the specification.[^mcp-apps-spec-2026-01-26] Details: [CSP and permissions](/spec/csp-and-permissions.md), [Lifecycle](/spec/lifecycle.md) (sandbox proxy), [Visibility](/spec/visibility.md).

## Risks the sandbox does not remove

- **Social engineering.** A view can still show misleading content. Hosts should mark sandboxed UI boundaries clearly.[^mcp-apps-spec-2026-01-26]
- **Resource use.** A view can burn CPU and memory. Hosts should set resource limits.[^mcp-apps-spec-2026-01-26]

## Message checks: the SDK transport is not enough

- The 1.7.5 `PostMessageTransport(eventTarget, eventSource)` drops any message whose `event.source` is not the window it was given. A view passes `window.parent`; a host passes `iframe.contentWindow`.[^ext-apps-1-7-5]
- It does not check `event.origin`.[^ext-apps-repo] It **sends** every message with `postMessage(message, "*")`; its own doc comment says that makes messages visible to all frames.[^ext-apps-1-7-5]
- The specification's no-SDK sketch also posts to `'*'`. It shows that no SDK is required; it is not a model for a host.[^mcp-apps-spec-2026-01-26]

So a host that needs origin checks must add them itself: accept a message only from its own frame's window and expected origin, and post to that origin rather than `"*"`.

## Server-side duties still apply

The core MCP rules hold for every call a view makes. Servers MUST validate tool inputs, implement access controls, rate-limit tool invocations and sanitize tool outputs.[^mcp-spec-tools] Clients SHOULD prompt for user confirmation on sensitive operations.[^mcp-spec-tools]

## What this means for hosts, servers and views

- **Host:** enforce visibility and server scoping yourself ([App bridge](/sdk/app-bridge.md)).
- **Server:** never let a view-only path skip an authorization check, and never accept a write just because it came from a view. See [Held-write confirmation](/patterns/held-write-confirmation.md).
- **View:** keep no secrets in the HTML. It is fetched as a resource, and the host may cache and review it.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "Security Implications" (Threat Model, Mitigations 1 to 4, Other risks), "Sandbox proxy", "Resource Discovery" (Visibility), "`ui/message`" (Host behavior), "Transport Layer". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/message-transport.d.ts` (`PostMessageTransport` "Security" note, constructor `eventSource`, `send`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `src/message-transport.ts` (`PostMessageTransport` message listener and `send`). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/src/message-transport.ts
[^mcp-spec-tools]: MCP specification 2025-11-25, Tools — "Security Considerations". https://modelcontextprotocol.io/specification/2025-11-25/server/tools
