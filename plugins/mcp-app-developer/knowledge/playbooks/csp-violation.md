---
type: Playbook
title: The console reports a CSP violation
description: Trace a "Refused to connect", "Refused to load" or "Refused to frame" error in an MCP App to the declared domains, where they were declared, how they were written, what the host allows, or the page's own policy.
tags: [mcp-apps, playbook, csp, security, debugging, sandbox]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T23:06:10Z"
stale_after: "2027-10-28T23:06:10Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: copilotkit-mcp-apps-renderer-1-71-2
    resource: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
    title: "@copilotkit/mcp-apps-renderer 1.71.2"
---

# The console reports a CSP violation

**Symptom:** the frame's console shows one of these, and part of the view is
missing:

- `Refused to connect to 'https://…' because it violates … "connect-src …"`
- `Refused to load the image / font / stylesheet / script '…'`
- `Refused to frame '…' because it violates … "frame-src …"`

**First move:** read the directive the message names and the exact origin it
refused. Then find what the host was told to allow. The spec's rules: the host
builds the CSP from the resource's declared domains, MUST block connections to
undeclared ones, and MAY restrict further but MUST NOT allow undeclared
domains.[^mcp-apps-spec-2026-01-26]

If the host will not allow the domain, do not fight it. Move the call into an
app-only tool on the server, which the view reaches over the bridge (see
[app-only tools](/techniques/app-only-tools.md)).

## Likely causes, most likely first

| # | Cause | Quick tell |
|---|---|---|
| 1 | The origin is not declared, or is in the wrong list | The resource's `_meta.ui.csp` lacks it |
| 2 | The CSP is declared on the tool, not the resource | `csp` sits next to `resourceUri` in the tool's `_meta.ui` |
| 3 | The origin is written wrongly | No scheme, a path, quotes, spaces or a bare `*` |
| 4 | The host narrowed it | Declared, but missing from what the host approved |
| 5 | A redirect reached another host | Network shows a 3xx to an undeclared origin |
| 6 | The page's own policy blocks the sandbox frame | "Refused to frame" in the **top** frame's console |
| 7 | The frame inherits a stricter policy | A `srcdoc` frame inside a page with its own CSP |

### 1. The origin is not declared, or is in the wrong list

| Browser does | List | CSP directive |
|---|---|---|
| `fetch`, XHR, WebSocket | `connectDomains` | `connect-src` |
| Images, scripts, styles, fonts, media | `resourceDomains` | `img-src`, `script-src`, `style-src`, `font-src`, `media-src` |
| Nested iframes | `frameDomains` | `frame-src` (`'none'` when omitted) |
| `<base href>` | `baseUriDomains` | `base-uri` (`'self'` when omitted) |

- **Check.** Print what the server declares. This script reads every UI
  resource over stdio:

  ```ts
  // scripts/print-ui-csp.ts. Run with: npx tsx scripts/print-ui-csp.ts
  import { Client } from "@modelcontextprotocol/sdk/client/index.js";
  import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
  import { getToolUiResourceUri } from "@modelcontextprotocol/ext-apps/app-bridge";

  const client = new Client({ name: "csp-check", version: "0.0.0" });
  await client.connect(new StdioClientTransport({ command: "node", args: ["dist/server.js", "--stdio"] }));
  const { tools } = await client.listTools();
  const uris = new Set(tools.map((t) => getToolUiResourceUri(t)).filter(Boolean) as string[]);
  for (const uri of uris) {
    const { contents } = await client.readResource({ uri });
    console.log(uri, JSON.stringify(contents[0]?._meta?.ui ?? null));
  }
  await client.close();
  ```

  Replace the command and arguments with however your server starts on stdio.
  In ext-apps basic-host, the host page's console also logs `Loading sandbox
  proxy...` with the CSP for each render.[^ext-apps-basic-host-1-7-5]
- **Fix.** Add the exact origin to the right list on the resource content.

### 2. The CSP is declared on the tool, not the resource

- **Check.** Search the server for `csp` inside a `registerAppTool` call. In
  ext-apps 1.7.5 the tool's `_meta.ui.csp` is typed `never`. Hosts read the CSP
  from the `resources/read` content item, with the `resources/list` entry as a
  fallback, and ignore it on the tool. The content item's `_meta.ui` wins over
  the listing's.[^ext-apps-1-7-5]
- **Fix.** Move it into the `contents[]` item that `registerAppResource`'s
  callback returns.

### 3. The origin is written wrongly

- **Check.** Each entry must be an origin such as `https://api.example.com`.
  The spec allows `https://*.example.com` for subdomains in
  `resourceDomains`.[^mcp-apps-spec-2026-01-26] basic-host silently drops any
  entry that contains `;`, a quote, a space or a newline.[^ext-apps-basic-host-1-7-5]
- **Fix.** Write origins only: scheme, host, and port if it is not the
  default. No paths, no trailing slash, no bare `*`.

### 4. The host narrowed it

- **Check.** Log `app.getHostCapabilities()?.sandbox?.csp` once after
  `connect()`. A host that fills it lists the domains it
  approved.[^ext-apps-1-7-5] A host MAY approve fewer domains than the
  resource declares.[^mcp-apps-spec-2026-01-26]
- **Fix.** Ask the host's operator to approve the domain, or prefer an
  app-only tool.

### 5. A redirect reached another host

- **Check.** In Network, the request answered 301, 302 or 307 to another
  origin.
- **Fix.** Declare the final origin too, where the host allows it. For a file
  link, open it with `app.openLink` rather than embedding it.

### 6. The page's own policy blocks the sandbox frame

- **Check.** The **top** frame's console shows `Refused to frame '…'` naming
  the sandbox proxy's origin. The host page's own `frame-src` lacks it.
- **Fix.** This is a host change: add the sandbox origin to the host page's
  `frame-src`. A refusal that names `frame-ancestors` is the other wall: the
  proxy page does not list the host page's origin as an allowed parent.

### 7. The frame inherits a stricter policy

- **Check.** The frame is a `srcdoc` document inside a page with its own CSP.
  CopilotKit 1.71.2's built-in renderer loads its sandbox that way. Its sandbox
  policy adds only the resource's `resourceDomains`, and only to `script-src`
  and `frame-src`; it sets `connect-src *`.[^copilotkit-mcp-apps-renderer-1-71-2]
  The policy of the page that hosts the `srcdoc` frame applies as well.
- **Fix.** Use a host that loads the sandbox from a separate origin and builds
  the CSP from all four lists.[^mcp-apps-spec-2026-01-26]

## After the fix

- Reload, and confirm the violation is gone and the feature works.
- Confirm the negative still holds: an origin you did **not** declare is still
  refused: an undeclared `fetch` from the view must still be blocked.

## Related

- [CSP and permissions](/spec/csp-and-permissions.md) and
  [UI resource](/spec/ui-resource.md).
- [Security model](/spec/security-model.md).
- [Blank iframe](/playbooks/blank-iframe.md), causes 2 and 3.

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26: `McpUiResourceCsp` (the four lists, the subdomain wildcard and the omitted defaults) and "Host Behavior" under "UI Resource Format"; "Content Security Policy Enforcement" under "Security Implications": https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `McpUiToolMeta.csp?: never` and `McpUiHostCapabilities.sandbox.csp` in `dist/src/spec.types.d.ts`; `McpUiAppResourceConfig._meta` ("the content-item value takes precedence") in `dist/src/server/index.d.ts`; `App.getHostCapabilities` in `dist/src/app.d.ts`, @modelcontextprotocol/ext-apps 1.7.5: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-basic-host-1-7-5]: ext-apps `examples/basic-host` at v1.7.5: `sanitizeCspDomains` and `buildCspHeader` in `serve.ts`; the `Loading sandbox proxy...` log in `src/implementation.ts`: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
[^copilotkit-mcp-apps-renderer-1-71-2]: `buildSandboxHTML` in `dist/sandbox.mjs` and `bindMcpApp` in `dist/session.mjs`, @copilotkit/mcp-apps-renderer 1.71.2: https://www.npmjs.com/package/@copilotkit/mcp-apps-renderer/v/1.71.2
