# Harness Router plugin architecture: roadmap

Status: pending · Created 2026-12-08 · Design: `plugins/harness-router/design/plugin-architecture.md` (branch `docs/harness-router-plugin-architecture`)

The design's nine build phases are five independently shippable plans. Two are planned in detail here. Plan the next one only when the previous one ships: each depends on code that does not exist yet.

## Goal

Harness Router runs as a locked kernel with internal, private and third-party plugins that share one SDK, with a replaceable configuration store, released from its own repository.

## Plans

| Plan | Covers design phases | Ships | Status | Depends on |
|---|---|---|---|---|
| [A. Move the repository](plan-a-move-repository/plan.md) | 0 | `ryanhelms/harness-router` with CI and releases; thin marketplace wrapper | planned | - |
| [B. Open the kernel seams](plan-b-kernel-seams/plan.md) | 1–3 | Decision extensions, capability registry, `config.Backend` and `Tx`, slot registry, broker | planned | A |
| C. Ship the SDK and the first private plugin | 3 (built-ins), 4–5 | Built-ins registered as slots; `sdk/` schema, codegen, Go runtime, `testkit`, import-boundary test; `images` extracted with `images.worker`, `Host.State()`, UI panel | outline | B |
| D. Open the third-party host | 6–7 | Shadow mode, evaluation sets, process host with sandbox-enforced locality, limits, revocation; TypeScript and Python SDKs; public repository | outline | C |
| E. Complete the plugin surface | 8 | `native-sessions`, `tier-first-gateway`, adapter extraction, config layers and remote stores, `kernel.rules.matcher`, `kernel.state`, sinks, native-turn v2 | outline; split into several plans when reached | D |

## Dependency graph

```
A ──► B ──► C ──► D ──► E
            │           ▲
            └───────────┘  (E's private extractions can start after C; its third-party-facing parts need D)
```

## Why this order

- **A first.** The module rename touches nearly every `.go` file. Doing it before the refactors avoids rebasing every later branch.
- **B before C.** The SDK and every extraction depend on the registry, broker and backend interfaces.
- **C before D.** Third-party plugins must reuse contracts already proven by internal and private plugins.
- **Shadow mode (D) before any non-internal plugin reaches the hot path.** The design makes this a requirement.

## Outline: Plan C entry and exit

- Entry: B shipped; slot registry and broker benchmarks within budget.
- Exit: `images` runs as a private plugin; disabling it leaves provider-first routing working; `sdk/go` tagged `sdk/go/v0.1.0`; conformance suite runs against one example plugin.

## Outline: Plan D entry and exit

- Entry: C shipped; signing key decision made (see decisions).
- Exit: a third-party voter runs sandboxed in shadow mode, then live for one workspace; private turns never reach it; TypeScript and Python SDKs pass conformance; repository public.

## Outline: Plan E

Split per extraction when reached: one plan each for `native-sessions`, `tier-first-gateway`, config layers and remote stores, and native-turn v2.
