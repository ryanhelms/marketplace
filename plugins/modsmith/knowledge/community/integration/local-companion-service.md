---
type: Pattern
title: "Pattern: talk to a local companion service over loopback HTTP"
description: "A mod that keeps its real logic in a separate program on the same machine and reaches it with $.http.fetch on 127.0.0.1, with a port and token found at start, as pii-guard, terminal-browser, codex-attachment-manager and habblaud do."
tags: [mods, community, integration, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:30:00Z"
stale_after: "2027-03-09T03:30:00Z"
source_tier: T4
stability: fragile
verified_on: "2.1.337"
sources:
  - id: community-pii-guard
    resource: https://github.com/danyuchn/pii-guard
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-codex-attachment-manager
    resource: https://github.com/chipfighter/context-attachment-manager
  - id: community-habblaud
    resource: https://github.com/marmottajr/habblaud
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
---

# Pattern: talk to a local companion service over loopback HTTP

Several mods are thin front ends. The real work runs in a separate program on the same machine: a privacy checker, a browser, an image server, a web dashboard. The mod reaches it with `$.http.fetch` to `127.0.0.1`. This keeps heavy code and other languages out of the hooks module.

## How it works

1. **Find the service.** Read its port and a secret token at start. The mods do this three ways: a state file the service writes, a JSON line the launcher prints, or a fixed port.
2. **Send each request** with `$.http.fetch('http://127.0.0.1:<port>/...', { method, headers, body, timeoutMs })`. Put the token in an `Authorization` header, so other local programs cannot drive the service.[^cc-2-1-337-types]
3. **Bound the wait.** Pass `timeoutMs`, or race the fetch against a short timer. A hook that hangs on a dead service holds up the session.
4. **Forget the port on failure.** Clear the cached port and token when a request fails; the service may have restarted on a new port.
5. **Choose what failure means.** A display mod shows "offline" and polls less often. A guard refuses the call.

## How the mods differ

- **pii-guard** reads the port and token from a state file in the service's home folder, which a `$.env.get` variable can move. If `$.http.fetch` is refused, it retries the same request through a tiny Python script run with `$.process.run`. A guarded call fails closed when both fail.[^community-pii-guard]
- **terminal-browser** starts its bridge with `$.process.run`, reads the port and a token from the JSON line the launcher prints, and then polls the bridge's state with a bearer token.[^community-terminal-browser]
- **codex-attachment-manager** uses a fixed port and asks a health route before it opens its panel.[^community-codex-attachment-manager]
- **habblaud** polls a summary from its local dashboard every few seconds, slows down when the dashboard is offline, and gives each request a short timeout.[^community-habblaud]

## Limits

- Bodies are capped at 4 MiB and requests time out after 30 seconds by default.[^cc-2-1-337-types]
- Another mod's `http.fetch` hook can refuse or rewrite the request; a refusal reads as a 403.[^cc-2-1-337-types] Some runs refuse non-essential traffic even to loopback, which is why pii-guard keeps its second route.[^community-pii-guard]
- Nothing in the types promises the service is running. Tell the person how to start it, in the toast or the refusal text.
- A fixed port can clash with another program. Prefer a port the service picks and reports.
- Mask credentials with `$.session.redact` before you send text out, and do it before you build the JSON body.[^cc-2-1-337-types]

## Builds on

- [$.http](/api/http.md)
- [$.process](/api/process.md)
- [$.settings, $.env and $.config](/api/settings-env-config.md)

[^community-pii-guard]: pii-guard at 6f10a064, `examples/claude-code-mod/hooks/register.ts`, read 2026-12-09.
[^community-terminal-browser]: terminal-browser at 866db6bf, `claude-code-plugin/hooks/register.tsx`, read 2026-12-09.
[^community-codex-attachment-manager]: context-attachment-manager at de620b2f, `hooks/register.js`, read 2026-12-09.
[^community-habblaud]: habblaud at 17d4cf15, `mod/habblaud/hooks/register.ts`, read 2026-12-09.
[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `http.fetch`, `session.redact`.
