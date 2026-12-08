---
type: Technique
title: Debounce and cache against vendor rate limits
description: Keep an interactive app inside a vendor's request limits by debouncing input, collapsing duplicate calls, caching per caller on the server and slowing down when the server reports a low budget.
tags: [mcp-apps, technique, rate-limits, caching, performance]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:58:43Z"
stale_after: "2027-10-28T22:58:43Z"
sources:
  - id: ext-apps-1-7-5
    resource: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
    title: "@modelcontextprotocol/ext-apps 1.7.5"
  - id: ext-apps-patterns-1-7-5
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
    title: "ext-apps Patterns guide at v1.7.5"
---

# Debounce and cache against vendor rate limits

**An interactive app can spend a vendor's whole request budget in seconds.
Make each settled intent cost one call.** Debounce typing, collapse identical
calls in flight, drop stale answers, cache per caller on the server, and slow
down when the server says the budget is low.

## Why

- **Vendor limits are often small and shared.** A vendor API typically limits
  requests per account, and every client pointed at that account shares the
  limit. Do not loop reads against a real vendor.
- **An app multiplies calls.** One app call per keystroke turns a ten-letter
  search into ten vendor reads. Paging through every page to count rows does
  the same.
- **The answer can report the budget.** `callServerTool` returns the server's
  `CallToolResult`, `_meta` included, if the host passes it through
  whole.[^ext-apps-1-7-5] A server that puts the vendor's remaining budget in
  `_meta` (for example `_meta.rateLimit`, a convention of your own, not a spec
  field) lets the app slow down before calls fail.

## How

| Layer | Do this | Saves |
|---|---|---|
| App | Debounce text input (about 300 ms); apply a filter only when it settles | One call per keystroke |
| App | Collapse identical calls in flight; ignore answers older than the latest request | Duplicate and out-of-order calls |
| App | Read the budget from `_meta`; disable "Load more" and say why when `remaining` is low | Calls that would fail |
| Server | Cache reads per caller and arguments for a short time | Repeat drill-downs into the same record |
| Host | Admit app calls inside the person's own vendor allowance | One person's app starving the stack |
| Everyone | Do not poll a rate-limited vendor | A steady drain on the hourly budget |

The ext-apps guide shows polling with app-only tools.[^ext-apps-patterns-1-7-5]
Against a rate-limited vendor, poll only when the person asks (a Refresh
button), never on a timer.

```ts
// App side: one call per settled intent, newest answer wins.
import { App } from "@modelcontextprotocol/ext-apps";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

// The shape your own server puts in _meta.rateLimit; not a spec type.
type RateLimit = { remaining?: number; limit?: number; resetsAt?: number | string; retryAfterMs?: number };

export function makeCaller(app: App, onBudget: (rl: RateLimit) => void) {
  const inFlight = new Map<string, Promise<CallToolResult>>();
  let latest = 0;

  return async function call(name: string, args: Record<string, unknown>) {
    const key = JSON.stringify([name, args]);
    const ticket = ++latest;
    let pending = inFlight.get(key);
    if (!pending) {
      pending = app.callServerTool({ name, arguments: args })
        .finally(() => inFlight.delete(key));
      inFlight.set(key, pending);
    }
    const result = await pending;
    const rl = (result._meta as { rateLimit?: RateLimit } | undefined)?.rateLimit;
    if (rl) onBudget(rl);
    return ticket === latest ? result : undefined; // a newer request superseded this one
  };
}

export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms = 300) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...a: A) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
```

```ts
// Server side: a short cache, keyed by caller and arguments. Never shared across people.
const TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: unknown }>();

export async function cachedRead<T>(callerId: string, key: string, read: () => Promise<T>): Promise<T> {
  const k = `${callerId}\u0000${key}`;
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await read();
  cache.set(k, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value!); // keep it bounded
  return value;
}
```

`callerId` must come from the verified identity the server already uses for
the vendor call, never from the tool's arguments.

## Measurable check

- **Typing costs one call.** Type a ten-letter search with the network panel
  open. One app call goes out after you stop.
- **The server agrees.** Log one line per tool call on the server. Count the
  lines for that search: one.
- **A repeat drill-down is a cache hit.** Open the same record twice within
  the TTL. The vendor fake, or the vendor's request log, shows one read.
- **Low budget is visible.** Feed the app a result whose
  `_meta.rateLimit.remaining` is 1. "Load more" is disabled, with a reason.
- **No timers against a limited vendor.** Leave the app open for five minutes.
  No calls go out.

## Pitfalls

- **A cache shared across people.** Under delegated identity, two people may
  see different records for the same arguments. Key the cache by caller.
- **Caching writes.** Cache reads only, and drop the record's entry after a
  confirmed write.
- **Stale answers painting over fresh ones.** Without the "newest wins" check,
  a slow first page can overwrite a later filter's result.
- **Hidden retries.** If the server's vendor client already retries 429 and
  5xx answers, do not add a second retry loop in the app; show the failure.
- **Counting from pages.** A figure that needs every page should come from a
  server tool that reads them under its own budget, or from the vendor's
  `total`, not from the app paging through everything.

## Related

- [List, filter, drill](/patterns/list-filter-drill.md).
- [App-only tools](/techniques/app-only-tools.md).
- [Procore RFI aging](/examples/procore-rfi-aging.md).

[^ext-apps-1-7-5]: `App.callServerTool` in `dist/src/app.d.ts`: "Tool execution result", a `CallToolResult`. https://www.npmjs.com/package/@modelcontextprotocol/ext-apps/v/1.7.5
[^ext-apps-patterns-1-7-5]: ext-apps `docs/patterns.md` at v1.7.5, "Polling for live data". https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/docs/patterns.md
