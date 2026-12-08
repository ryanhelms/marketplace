---
type: Technique
title: Single-file bundle with a size budget
description: Build each view into one self-contained HTML file, as the ext-apps examples do, and fail the build when that file grows past a budget the repo sets for itself.
tags: [mcp-apps, technique, build, vite, performance, csp]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:58:43Z"
stale_after: "2027-10-28T22:58:43Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
  - id: ext-apps-repo
    resource: https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
    title: "modelcontextprotocol/ext-apps repository at v1.7.5"
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: vite-plugin-singlefile-2-3-3
    resource: https://www.npmjs.com/package/vite-plugin-singlefile/v/2.3.3
    title: "vite-plugin-singlefile 2.3.3"
---

# Single-file bundle with a size budget

**Inline every script, style and small asset into one HTML file, then measure
that file on every build.** A view has no server of its own to load assets
from, so one file is the shape that works everywhere. The budget stops the
file from quietly growing into a slow first paint.

## Why

- **There is no same-origin server.** The host fetches the view's HTML with
  `resources/read` and hands it to the sandbox as a string. The ext-apps CSP
  guide puts it plainly: the view "runs in a sandboxed iframe with no
  same-origin server".[^ext-apps-repo] A relative `<script src>` has nothing to
  load from.
- **The default policy allows inline code and nothing remote.** With no
  `ui.csp` declared, the spec's default is `default-src 'none'`, scripts and
  styles from `'self'` and inline, images and media from `'self'` and `data:`,
  and `connect-src 'none'`.[^mcp-apps-spec-2026-01-26] It names no `font-src`,
  so `default-src 'none'` blocks fonts, inlined `data:` fonts included. Assets
  from anywhere else need declared domains.
- **A host may allow even less.** A host can refuse declared domains, so a
  single file is the build that runs in every host.
- **The ext-apps examples do it this way.** The v1.7.5 quickstart, basic-host
  and `basic-server-react` all build with `viteSingleFile()` and no options.
  Their `package.json` files declare `vite` `^6.0.0` and
  `vite-plugin-singlefile` `^2.3.0`.[^ext-apps-repo]

## How

1. One Vite entry per view, built with `viteSingleFile()`. The plugin's
   `useRecommendedBuildConfig` option is on by default. It inlines every asset,
   turns off CSS code splitting and inlines dynamic imports.
   `removeViteModuleLoader` (off by default) drops Vite's module loader, which
   a single file does not need.[^vite-plugin-singlefile-2-3-3]
2. A budget file in the repo names the limit per view. **No source sets a size
   number.** Pick one as a team and write it down; do not let a default decide.
3. A script measures raw and gzip size after the build and exits non-zero over
   budget.

```ts
// vite.config.ts — one view per build, chosen by VIEW.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

const view = process.env.VIEW ?? "issue-list";

export default defineConfig({
  plugins: [react(), viteSingleFile({ removeViteModuleLoader: true })],
  build: {
    outDir: `dist/views/${view}`,
    emptyOutDir: true,
    sourcemap: false, // an inline source map would ship inside the HTML
    rollupOptions: { input: `src/views/${view}/index.html` },
  },
});
```

```ts
// scripts/view-budget.ts — run after every view build; fails the build over budget.
import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const budgets: Record<string, { rawKb: number; gzipKb: number }> = JSON.parse(
  readFileSync("view-budgets.json", "utf8"), // for example { "issue-list": { "rawKb": 400, "gzipKb": 120 } }
);

let failed = false;
for (const view of readdirSync("dist/views")) {
  const html = readFileSync(join("dist/views", view, "index.html"));
  const rawKb = html.byteLength / 1024;
  const gzipKb = gzipSync(html).byteLength / 1024;
  const budget = budgets[view];
  if (!budget) { console.error(`${view}: no budget declared`); failed = true; continue; }
  const over = rawKb > budget.rawKb || gzipKb > budget.gzipKb;
  console.log(`${view}: ${rawKb.toFixed(1)} KB raw, ${gzipKb.toFixed(1)} KB gzip ${over ? "OVER" : "ok"}`);
  if (over) failed = true;
  const text = html.toString();
  if (/<script[^>]+\ssrc=/i.test(text) || /<link[^>]+rel=["']?stylesheet[^>]+href=/i.test(text)) {
    console.error(`${view}: loads a script or stylesheet from a URL, so it is not single-file`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
```

The numbers in the comment are placeholders, not a standard.

## Measurable check

- The budget script runs in CI after the view build, and its **exit code**
  gates the job. Read the exit code of the script itself, not of a pipe after
  it.
- Push one view past its budget (inline a large image). The job goes red.
  Then remove the image.
- The built HTML has no `<script src=` and no `<link rel="stylesheet" href=`.
  The script checks both.

## Pitfalls

- **Inlined images and fonts.** The recommended config inlines every asset, so
  a 200 KB PNG ships as about 270 KB of base64. Draw icons as inline SVG.
- **Dynamic `import()`.** It cannot load a separate chunk. The recommended
  config inlines it, so it costs size rather than a request.
- **Shipping a watch build.** The ext-apps examples build with
  `NODE_ENV=development` while watching, which turns on inline source maps and
  turns off minifying.[^ext-apps-repo] Build the shipped file without it.
- **Code that needs `eval`.** ext-apps' `App` sets zod to jitless mode by
  default, so zod works without `'unsafe-eval'`.[^ext-apps-1-7-5] Another
  library that calls `new Function()` fails under the spec's default policy.
- **Data budgets are different.** The 8 KB model budget and the UI data budget
  apply to tool results, not to this HTML. See
  [dual budget](/techniques/dual-budget.md).

## Related

- [Single-file build](/sdk/single-file-build.md) for the SDK side.
- [CSP and permissions](/spec/csp-and-permissions.md).
- [Versioned resource URIs](/techniques/versioned-resource-uris.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification 2026-01-26, "UI Resource Format", Host Behavior: "Restrictive Default" when `ui.csp` is omitted. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-repo]: ext-apps at v1.7.5: `docs/csp-cors.md` ("no same-origin server"); `docs/quickstart.md`; `examples/quickstart/vite.config.ts`, `examples/basic-host/vite.config.ts` and `examples/basic-server-react/vite.config.ts` (`viteSingleFile()` with no options; inline source maps and no minifying when `NODE_ENV` is `development`); their `package.json` files (`vite` `^6.0.0`, `vite-plugin-singlefile` `^2.3.0`). https://github.com/modelcontextprotocol/ext-apps/tree/v1.7.5
[^vite-plugin-singlefile-2-3-3]: vite-plugin-singlefile 2.3.3: `Config` in `dist/esm/declarations/index.d.ts`, `README.md` (option defaults) and `_useRecommendedBuildConfig` in `dist/esm/index.js` (`assetsInlineLimit`, `cssCodeSplit: false`, `inlineDynamicImports`). https://www.npmjs.com/package/vite-plugin-singlefile/v/2.3.3
[^ext-apps-1-7-5]: `AppOptions.allowUnsafeEval` in `dist/src/app.d.ts`: by default the `App` constructor sets `z.config({ jitless: true })`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
