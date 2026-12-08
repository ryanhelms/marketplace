---
type: Technique
title: "Dev loop: a harness, ext-apps basic-host and Claude over stdio"
description: Develop an app in three loops, fastest first - a hot-reloading harness page, ext-apps basic-host for the real handshake and sandbox, and Claude over stdio for a real host.
tags: [mcp-apps, technique, dev-loop, vite, basic-host, claude-desktop]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:58:43Z"
stale_after: "2027-10-28T22:58:43Z"
sources:
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: vite-server-options
    resource: https://vite.dev/config/server-options
    title: "Vite server options (checked against Vite 7.3.6)"
  - id: mcp-connect-local-servers
    resource: https://modelcontextprotocol.io/docs/develop/connect-local-servers
    title: "Connect to local MCP servers (modelcontextprotocol.io)"
---

# Dev loop: a harness, ext-apps basic-host and Claude over stdio

**Use three loops, fastest first.** Loop A hot-reloads the app in a harness.
Loop B runs the real handshake and a sandbox in ext-apps basic-host. Loop C
checks the finished app in Claude over stdio. Then check it in each host you
target.

| Loop | What it proves | Change to visible | Reached at |
|---|---|---|---|
| A. Harness with Vite hot reload | Layout, states, theming, partial input | A hot reload | The Vite dev server, `/harness.html` |
| B. ext-apps basic-host | The handshake, a two-frame sandbox, CSP from `_meta.ui.csp`, calls to your server | A rebuild and a new tool call | `http://localhost:8080` |
| C. Claude over stdio | A real host's theme, sizing and link policy | A rebuild and a restart | No network: stdio |

## Why

- **An app needs a host to start.** `App.connect()` performs the
  `ui/initialize` handshake with its parent window.[^ext-apps-1-7-5] Opened on
  its own, the app has no parent to answer, so plain `vite dev` shows nothing
  useful.
- **basic-host is the reference test host.** The ext-apps testing guide uses
  it to call a tool and see the app in a sandboxed iframe, with panels for the
  tool input, the result, messages and model-context updates.[^ext-apps-repo]
- **Claude runs local servers over stdio.** Claude Desktop starts the server
  from `claude_desktop_config.json` and must be fully quit and restarted to
  load changes.[^mcp-connect-local-servers] Stdio needs no port at all.

## How

### Loop A: a harness page with hot reload

Add a dev-only `harness.html` beside the app. It embeds the app and plays the
host with an `AppBridge` given a `null` client, answering tool calls from
fixtures.[^ext-apps-1-7-5] The app is an ordinary page on the Vite dev server,
so hot reload works inside the iframe.

```ts
// src/dev/harness.ts — dev only; never shipped.
import { AppBridge, PostMessageTransport, type McpUiHostContext } from "@modelcontextprotocol/ext-apps/app-bridge";
import { fixtures } from "./fixtures.js"; // { input, result, calls: Record<toolName, CallToolResult> }

const iframe = document.querySelector<HTMLIFrameElement>("#app")!; // <iframe id="app"> with no src yet
const context: McpUiHostContext = {
  theme: "light",
  platform: "web",
  displayMode: "inline",
  availableDisplayModes: ["inline", "fullscreen"],
  containerDimensions: { maxHeight: 2000 },
};

const bridge = new AppBridge(null, { name: "harness", version: "0.0.0" },
  { serverTools: {}, openLinks: {}, logging: {}, updateModelContext: { text: {} } },
  { hostContext: context });

bridge.oncalltool = async ({ name }) =>
  fixtures.calls[name] ?? { isError: true, content: [{ type: "text", text: `no fixture for ${name}` }] };
bridge.onupdatemodelcontext = async (params) => { console.info("[harness] context", params); return {}; };
bridge.addEventListener("sizechange", ({ height }) => {
  if (height !== undefined) iframe.style.height = `${height}px`;
});
bridge.addEventListener("initialized", async () => {
  await bridge.sendToolInputPartial({ arguments: { projectName: "Tower" } }); // exercise streaming
  await bridge.sendToolInput({ arguments: fixtures.input });
  await bridge.sendToolResult(fixtures.result);
});

// Listen first, then load: the app sends ui/initialize as soon as its script runs.
await bridge.connect(new PostMessageTransport(iframe.contentWindow!, iframe.contentWindow!));
iframe.src = "/index.html";

// A theme toggle on the page: bridge.setHostContext({ ...context, theme: "dark" })
```

`PostMessageTransport` posts to `"*"`, which is fine for a dev harness. A
production host should use a transport that names the target origin.

Give the dev server a fixed port, so links and bookmarks keep working:

```ts
// vite.config.ts (dev server part)
export default {
  server: {
    host: "127.0.0.1",
    port: 5180,
    strictPort: true, // fail loudly rather than move to another port
  },
};
```

Each option exists in Vite 7.3.6.[^vite-server-options]

This loop does not enforce any CSP and has no sandbox. Loop B does.

### Loop B: ext-apps basic-host

basic-host serves two origins: the host page, and a sandbox proxy page whose
CSP header it builds from the resource's `_meta.ui.csp`. The proxy page draws
the app in an inner frame.[^ext-apps-basic-host-1-7-5]

1. **Clone ext-apps at the tag that matches the installed SDK**, in a scratch
   folder: `git clone --branch v1.7.5
   https://github.com/modelcontextprotocol/ext-apps.git`. On `main`,
   basic-host is version 2.0.4 and depends on ext-apps `^2.0.0`.[^ext-apps-repo]
2. **Tell it where your server is, as the browser sees it.** basic-host
   connects to MCP servers from the browser, using `SERVERS`, a JSON array of
   URLs (default `http://localhost:3001/mcp`).[^ext-apps-basic-host-1-7-5]
3. **Start it.** The host listens on 8080 and the sandbox on 8081 (`HOST_PORT`,
   `SANDBOX_PORT`). At v1.7.5 the host expects the sandbox at
   `http://localhost:8081/sandbox.html` (`SANDBOX_PROXY_BASE_URL`), and the
   sandbox accepts only a `localhost` or `127.0.0.1` referrer
   (`ALLOWED_REFERRER_PATTERN`).[^ext-apps-basic-host-1-7-5] Open it on
   `localhost`; serving it under another hostname means editing both.
4. **Rebuild the app on change** with `vite build --watch`, and have the server
   read the HTML file on each `resources/read` while you develop. Call the tool
   again in basic-host to see the change.

**basic-host needs bun.** Its `serve` script is `bun --watch serve.ts`, and
`start` and `dev` both run it, although the testing guide lists only Node.js as
a prerequisite.[^ext-apps-basic-host-1-7-5][^ext-apps-repo] The first line of
`serve.ts` names `npx tsx`, so `npx tsx serve.ts` after `npm run build` may work
without bun; that is not verified.

### Loop C: Claude over stdio

Add the server to `~/Library/Application Support/Claude/claude_desktop_config.json`
with absolute paths, then fully quit and restart Claude Desktop after each
server rebuild.[^mcp-connect-local-servers]

```json
{
  "mcpServers": {
    "my-server-dev": {
      "command": "node",
      "args": ["/absolute/path/to/my-server/dist/server.js", "--stdio"],
      "env": { "NODE_ENV": "development" }
    }
  }
}
```

The `--stdio` flag and the path are placeholders for however your server
selects its stdio transport. Keep secrets out of this file.

The ext-apps testing guide lists Claude as an MCP Apps host for local stdio
servers and links Claude's desktop-extension documentation for
that.[^ext-apps-repo] That a server added through `claude_desktop_config.json`
renders its app is not verified here; if it does not, package the server as a
desktop extension.

## Measurable check

- **Loop A reloads.** Save a style change; the harness updates without a full
  page reload.
- **Loop B proves the sandbox.** In devtools, the app's frame sits inside a
  frame on `localhost:8081`, and the top page is on `localhost:8080`.
- **Loop C proves a real host.** The tool's answer shows the app in Claude.

## Pitfalls

- **basic-host is looser than many hosts.** Its sandbox policy allows
  `'unsafe-eval'`, `blob:` and `data:` scripts and `connect-src 'self'`, and its
  inner frame has `allow-scripts allow-same-origin allow-forms`.[^ext-apps-basic-host-1-7-5]
  An app that uses `eval` or `localStorage` can work in Loop B and fail in a
  stricter host. Test in each host you target.
- **A server that checks `Origin`.** basic-host calls your server from the
  browser, with the server URL only.[^ext-apps-basic-host-1-7-5] A server that
  rejects unknown origins or needs a bearer token will refuse it; allow the
  basic-host origin in development, or use Loop C.
- **The wrong SDK line.** A basic-host from `main` speaks ext-apps 2.x while
  your app uses 1.7.5. Pin the clone to the matching tag.
- **Vite moved ports.** Without `strictPort`, Vite takes the next free port
  and anything pointing at the old one finds nothing.[^vite-server-options]

## Related

- [Single-file budget](/techniques/single-file-budget.md): what Loops B and C
  load.
- [Blank iframe](/playbooks/blank-iframe.md) and
  [CSP violation](/playbooks/csp-violation.md).

[^ext-apps-repo]: ext-apps at v1.7.5: `docs/testing-mcp-apps.md` ("Test with basic-host", its prerequisites and debugging panels; "Test with an MCP Apps-compatible host", Claude's local stdio servers). `examples/basic-host/package.json` on `main`, read on 2026-10-28: version 2.0.4, `@modelcontextprotocol/ext-apps` `^2.0.0`. https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-basic-host-1-7-5]: ext-apps `examples/basic-host` at v1.7.5: `README.md` (the double-iframe pattern); `serve.ts` (`HOST_PORT` 8080, `SANDBOX_PORT` 8081, `SERVERS`, the CSP header built from `?csp=`, first line `#!/usr/bin/env npx tsx`); `src/implementation.ts` (`SANDBOX_PROXY_BASE_URL`, `new StreamableHTTPClientTransport(serverUrl)` in the browser); `src/sandbox.ts` (`ALLOWED_REFERRER_PATTERN`, the inner frame's `sandbox`); `package.json` (`serve` runs bun). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
[^ext-apps-1-7-5]: `App.connect` in `dist/src/app.d.ts`; the `AppBridge` constructor with a `null` client, `oncalltool`, `onupdatemodelcontext`, `sendToolInputPartial`, `sendToolInput`, `sendToolResult` and `setHostContext` in `dist/src/app-bridge.d.ts`; `PostMessageTransport` in `dist/src/message-transport.d.ts`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^vite-server-options]: Vite server options `server.host`, `server.port` and `server.strictPort`, checked against `dist/node/index.d.ts` of Vite 7.3.6. https://vite.dev/config/server-options
[^mcp-connect-local-servers]: "Connect to local MCP servers", read on 2026-10-28: the config file's macOS location, the `mcpServers` key, absolute paths (Troubleshooting), and "completely quit Claude Desktop and restart it". https://modelcontextprotocol.io/docs/develop/connect-local-servers
