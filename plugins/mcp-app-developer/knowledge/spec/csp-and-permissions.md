---
type: Specification
title: CSP, permissions, domain and border (_meta.ui on the resource)
description: A UI resource declares the external origins, browser permissions, sandbox origin and border it needs, and the host builds a CSP that never allows more than was declared.
tags: [mcp-apps, spec, csp, permissions, sandbox, security]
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
---

# CSP, permissions, domain and border

**The default is deny.** A view may load only from the origins its resource declares in `_meta.ui.csp`. The host MUST build its Content Security Policy from those declarations and MUST NOT allow any domain that was not declared.[^mcp-apps-spec-2026-01-26]

## `_meta.ui.csp`: origins the view needs

| Field | CSP directive(s) | If empty or omitted |
|---|---|---|
| `connectDomains` | `connect-src` (fetch, XHR, WebSocket) | No external connections |
| `resourceDomains` | `script-src`, `style-src`, `img-src`, `font-src`, `media-src` | No external resources |
| `frameDomains` | `frame-src` | `frame-src 'none'` |
| `baseUriDomains` | `base-uri` | `base-uri 'self'` |

`resourceDomains` accepts wildcard subdomains such as `https://*.example.com`.[^mcp-apps-spec-2026-01-26] The 1.7.5 types use the same four field names.[^ext-apps-1-7-5]

### The restrictive default

If `ui.csp` is omitted, the host MUST use this policy:[^mcp-apps-spec-2026-01-26]

```
default-src 'none';
script-src 'self' 'unsafe-inline';
style-src 'self' 'unsafe-inline';
img-src 'self' data:;
media-src 'self' data:;
connect-src 'none';
```

Inline scripts and styles, and `data:` images, are allowed. That is why a [single-file build](/sdk/single-file-build.md) works with nothing declared. The default has no `font-src`, so `default-src 'none'` also blocks fonts, including a font inlined as a `data:` URI. A single-file view should use system or host fonts under this default.

### Host obligations

- The host MUST construct CSP headers from the declared domains.[^mcp-apps-spec-2026-01-26]
- The host MAY restrict further. It MUST NOT allow undeclared domains.[^mcp-apps-spec-2026-01-26]
- The host MUST block connections to undeclared domains.[^mcp-apps-spec-2026-01-26]
- The host SHOULD log CSP configurations for security review, and SHOULD warn users when a view needs external domains.[^mcp-apps-spec-2026-01-26]
- The host MAY keep global domain allowlists or blocklists.[^mcp-apps-spec-2026-01-26]
- The sandbox MUST block dangerous features with `object-src 'none'`.[^mcp-apps-spec-2026-01-26]

### The text is not consistent with itself

The stable text gives three versions of the policy, and they differ:[^mcp-apps-spec-2026-01-26]

| Directive | Restrictive default ("Host Behavior") | Sandbox proxy rules | CSP construction example ("Security Implications") |
|---|---|---|---|
| `connect-src` | `'none'` | from `connectDomains` | `'self'` plus `connectDomains` |
| `font-src` | not set | not stated | `'self'` plus `resourceDomains` |
| `frame-src` | not set | `'none'` unless `frameDomains` | `'none'` unless `frameDomains` |
| `base-uri` | not set | `'self'` unless `baseUriDomains` | `'self'` unless `baseUriDomains` |
| `object-src` | not set | `'none'` | `'none'` |

A host that wants the strict reading uses `connect-src 'none'` when nothing is declared, and still adds `frame-src 'none'`, `object-src 'none'` and `base-uri 'self'`.

## `_meta.ui.permissions`: browser features

| Field | Permission Policy feature |
|---|---|
| `camera: {}` | `camera` |
| `microphone: {}` | `microphone` |
| `geolocation: {}` | `geolocation` |
| `clipboardWrite: {}` | `clipboard-write` |

The host MAY honour these through the inner iframe's `allow` attribute. A view SHOULD NOT assume a permission was granted, and should use JavaScript feature detection instead.[^mcp-apps-spec-2026-01-26]

In 1.7.5, `buildAllowAttribute(permissions)` from `@modelcontextprotocol/ext-apps/app-bridge` turns the object into an `allow` string such as `"microphone; clipboard-write"`, separated by semicolons.[^ext-apps-1-7-5] Use it rather than the specification's example, which joins with spaces and leaves out `clipboard-write`.[^mcp-apps-spec-2026-01-26]

## `_meta.ui.domain`: a stable sandbox origin

`domain` asks for a dedicated origin for the view. It helps with OAuth callbacks, CORS policies and API key allowlists.[^mcp-apps-spec-2026-01-26] Its format is **host-dependent**, and servers MUST consult the host's documentation. The specification's examples are `{hash}.claudemcpcontent.com` and `www-example-com.oaiusercontent.com`. Without it, the host uses its default sandbox origin, typically one per conversation.[^mcp-apps-spec-2026-01-26]

## `_meta.ui.prefersBorder`: visual boundary

`true` asks the host for a visible border and background; `false` asks for none; omitted lets the host decide. The specification recommends setting it explicitly because host defaults differ.[^mcp-apps-spec-2026-01-26]

## What the host tells the view

The host reports what it applied in `hostCapabilities.sandbox` in the `ui/initialize` result: `sandbox.permissions` (granted) and `sandbox.csp` (approved domains).[^mcp-apps-spec-2026-01-26] A view can read this to explain a missing feature rather than fail silently. See [Capability negotiation](/spec/capability-negotiation.md).

## What this means for a server

- Inline everything and declare nothing, unless the view truly needs a live external call.
- Declare **every** origin, including where your JS and CSS come from. The 1.7.5 type docs warn that the view has no same-origin server, so `localhost` in development and your CDN in production must both be declared.[^ext-apps-1-7-5]
- Put the declarations on the `resources/read` contents item ([UI resource](/spec/ui-resource.md)). The 1.7.5 CSP and CORS guide says the same.[^ext-apps-repo]

## What this means for a host

Never widen a policy to make a view work. Fix the declaration instead. See [CSP violation](/playbooks/csp-violation.md).

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26 — "UI Resource Format" (`McpUiResourceCsp`, `UIResourceMeta`), "Host Behavior", "Sandbox proxy" item 5, "Host Capabilities", "Content Security Policy Enforcement". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
[^ext-apps-1-7-5]: `@modelcontextprotocol/ext-apps` 1.7.5 — `dist/src/spec.types.d.ts` (`McpUiResourceCsp` and its note on declaring all origins), `dist/src/app-bridge.d.ts` (`buildAllowAttribute`). https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-repo]: modelcontextprotocol/ext-apps at v1.7.5 — `docs/csp-cors.md` ("CSP & CORS"). https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/csp-cors.md
