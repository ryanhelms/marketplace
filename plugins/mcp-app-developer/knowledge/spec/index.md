# MCP Apps specification

What the MCP Apps extension (`io.modelcontextprotocol/ui`, stable 2026-01-26) requires of servers, views and hosts. Each concept also notes where the installed SDK, `@modelcontextprotocol/ext-apps` 1.7.5, differs from the text.

## Start here

- [MCP Apps overview](/spec/overview.md) — the four parts, who does what, which versions this bundle describes, and every place the 1.7.5 SDK and the 2026-01-26 text disagree.

## Declaring a view

- [Tool metadata (`_meta.ui`)](/spec/tool-metadata.md) — `resourceUri` links a tool to its view; what goes in the tool result.
- [UI resource](/spec/ui-resource.md) — the `ui://` URI, the `text/html;profile=mcp-app` MIME type, and where `_meta.ui` goes.
- [CSP, permissions, domain and border](/spec/csp-and-permissions.md) — the deny-by-default policy, the four declaration fields, and where the text contradicts itself.
- [Tool visibility](/spec/visibility.md) — `["model"]`, `["app"]` or both, and why the host must enforce it itself.

## Talking to a view

- [Lifecycle](/spec/lifecycle.md) — discovery, the `ui/initialize` handshake, the sandbox proxy, and teardown, in order.
- [View-to-host requests](/spec/view-to-host-requests.md) — `tools/call`, `ui/message`, `ui/update-model-context`, `ui/open-link` and the rest.
- [Host-to-view notifications](/spec/host-to-view-notifications.md) — tool input, result, cancellation, context changes and `ui/resource-teardown`.
- [Host context and theming](/spec/host-context-and-theming.md) — `hostContext` fields, container sizing and the standard CSS variables.
- [Display modes](/spec/display-modes.md) — `inline`, `fullscreen`, `pip`, and who decides.
- [Capability negotiation](/spec/capability-negotiation.md) — the extension in MCP `initialize`, and `appCapabilities` / `hostCapabilities`.

## Trust

- [Security model](/spec/security-model.md) — the threat model and which mitigations the host owns.
