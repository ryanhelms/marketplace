---
type: SDK Reference
title: Single-file build (Vite and vite-plugin-singlefile)
description: Build each view into one self-contained HTML file with vite-plugin-singlefile, so it runs under the restrictive default CSP with no domain declarations.
tags: [mcp-apps, sdk, build, vite, vite-plugin-singlefile, csp]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:55:49Z"
stale_after: "2027-01-26T22:55:49Z"
sources:
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-basic-host-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
    title: "ext-apps basic-host example at v1.7.5"
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: vite-build-options
    resource: https://vite.dev/config/build-options
    title: "Vite build options (checked against Vite 7.3.6)"
---

# Single-file build

**Bundle each view into one HTML file with every script and style inlined.** The specification's default CSP allows inline scripts and styles and no other origin, so a single file needs no `_meta.ui.csp` at all.[^mcp-apps-spec-2026-01-26] The ext-apps v1.7.5 quickstart does this with Vite and `vite-plugin-singlefile`.[^ext-apps-repo]

## Setup

The v1.7.5 quickstart installs these. `express`, `cors`, `tsx`, `concurrently`, `cross-env` and the `@types/*` packages are for its HTTP server and scripts.[^ext-apps-repo]

```bash
npm install @modelcontextprotocol/ext-apps @modelcontextprotocol/sdk express cors
npm install -D typescript vite vite-plugin-singlefile @types/express @types/cors @types/node tsx concurrently cross-env
```

Its `examples/quickstart/package.json` at v1.7.5 asks for `vite ^6.0.0` and `vite-plugin-singlefile ^2.3.0`.[^ext-apps-repo]

The core of its `vite.config.ts`:

```ts
// vite.config.ts
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const INPUT = process.env.INPUT;
if (!INPUT) throw new Error("INPUT environment variable is not set");

export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    rollupOptions: { input: INPUT },
    outDir: "dist",
    emptyOutDir: false,
  },
});
```

The full quickstart config also adds a log prefix, an inline source map in development, and no minifying in development.[^ext-apps-repo]

```json
{
  "type": "module",
  "scripts": {
    "build": "tsc --noEmit && tsc -p tsconfig.server.json && cross-env INPUT=mcp-app.html vite build"
  }
}
```

`INPUT` names the HTML entry to bundle. The HTML loads the view's module with `<script type="module" src="/src/mcp-app.ts">`, and the plugin inlines it. The server then reads `dist/mcp-app.html` and returns it as the resource `text` ([Server helpers](/sdk/server-helpers.md)).[^ext-apps-repo]

## Why single-file

- **CSP.** A view has no same-origin server, so every origin it loads from must be declared, including where bundled JS and CSS would be served: `localhost` in development, a CDN in production.[^ext-apps-repo] Inlining removes the need.
- **Review and caching.** Resources are declared ahead of tool calls, so a host can prefetch the template, review it, hash it and cache it apart from the data.[^mcp-apps-spec-2026-01-26]
- **No `unsafe-eval` needed.** 1.7.5's `App` turns on zod's `jitless` mode by default, so it parses messages without `new Function()`.[^ext-apps-repo]

## Gotchas

- **One view per build.** The quickstart builds the one entry that `INPUT` names. For several views, run the build once per view, and keep `emptyOutDir: false` as the quickstart does.[^ext-apps-repo] Vite otherwise empties `outDir` before each build when it sits inside the project root, which deletes the views built before.[^vite-build-options] Check that each output file has no `<script src>` or `<link href>` left pointing elsewhere.
- **Fonts.** The specification's default policy has no `font-src`, so fonts fall back to `default-src 'none'`, which blocks a font inlined as a `data:` URL as well as a remote one.[^mcp-apps-spec-2026-01-26] Prefer the host's fonts (`styles.css.fonts`, [Host context and theming](/spec/host-context-and-theming.md)) or a system font stack.
- **Images.** The specification's default has `img-src 'self' data:`, so small images inlined as `data:` URLs load.[^mcp-apps-spec-2026-01-26]
- **Size.** Everything the view imports ends up in one string, sent in each `resources/read` of the view. Watch the size of the built file. See [Single-file budget](/techniques/single-file-budget.md).
- **Bundled dependencies.** Without a bundler, `@modelcontextprotocol/ext-apps/app-with-deps` and `/react-with-deps` are prebuilt with their dependencies.[^ext-apps-1-7-5] Loading them from a CDN means declaring that CDN in `resourceDomains`, which a host may refuse. Inline them.
- **No secrets.** The file is sent to the host as resource content, so anything the build inlines ships with it, such as a `VITE_*` environment variable. Check the built file for secrets before you ship it.
- **Node version.** The v1.7.5 quickstart asks for Node.js 18 or later, but `@modelcontextprotocol/ext-apps` 1.7.5 declares `engines.node >=20`.[^ext-apps-repo][^ext-apps-1-7-5] Use Node 20 or later.
- **New build, new URI.** Hosts may cache the resource. When a build changes the view in a way an old copy would break, change the major version in the `ui://` URI. See [Versioned resource URIs](/techniques/versioned-resource-uris.md).

## Testing the built file

The v1.7.5 testing guide gives two routes.[^ext-apps-repo]

- **basic-host.** Clone the ext-apps repository, run `npm install` at its root, then in `examples/basic-host` run `SERVERS='["http://localhost:3001/mcp"]' npm start` and open `http://localhost:8080`. `SERVERS` already defaults to that one URL. Its `serve` script runs `bun`, and it serves its sandbox proxy on port 8081.[^ext-apps-basic-host-1-7-5]
- **A real host.** Remote hosts cannot reach `localhost`, so expose the server with `npx cloudflared tunnel --url http://localhost:3001` and add the tunnel URL, with `/mcp`, as a remote MCP server.[^ext-apps-repo]

For a fuller development loop, see [Dev loop](/techniques/dev-loop.md).

[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `docs/quickstart.md` ("Prerequisites", "Set up the project", "Build the View"), `examples/quickstart/package.json` and `vite.config.ts`, `docs/csp-cors.md`, `docs/testing-mcp-apps.md` ("Test with basic-host", "Expose local servers with `cloudflared`"), `src/spec.types.ts` (`McpUiResourceCsp` note), `src/app.ts` (`allowUnsafeEval`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `package.json` (`exports`, `engines`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-basic-host-1-7-5]: ext-apps basic-host at v1.7.5 — `package.json` (`serve` script), `serve.ts` (`HOST_PORT`, `SANDBOX_PORT`, `SERVERS`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5/examples/basic-host
[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "UI Resource Format", "Host Behavior" (restrictive default CSP), "Design Decisions" §1 "Predeclared Resources vs. Inline Embedding", "Mitigations" §3 "Predeclared Resource Review". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^vite-build-options]: Vite build options — `build.emptyOutDir` ("true when outDir is a sub directory of project root"; the same default is in Vite 7.3.6's `dist/node/index.d.ts`). https://vite.dev/config/build-options
