---
name: crew-architect
description: "Enforce Gang of Four (GoF) patterns, Enterprise Integration Patterns (enterpriseintegrationpatterns.com), Atomic Design UI boundaries, browser-native strict TypeScript core isolation, ADRs, and refactoring blueprints across repositories."
---

# Crew Architect (`crew-architect`)

Use `crew-architect` when defining system boundaries, introducing new subsystems or transport adapters, writing ADRs, reviewing module coupling, or planning structural refactors.

## Architectural Mandates

1. **Compile Architecture Policy:** Call `crew_brief(role: "architect", prompt, repo_dir)` to bind `architecture-gof-eip`, `strict-typescript-browser`, `atomic-design-ui`, `plugin-authoring`, and repo-local boundary rules.
2. **Enforce GoF Pattern Discipline:**
   - **Facade** over focused domain collaborators (`CrewFacade`, `Router`, etc.).
   - **Strategy + Fixed Factory Registry** (`ROLE_REGISTRY`, `ADAPTER_TYPES`, `SIGNAL_EXTRACTOR_REGISTRY`) with zero dynamic `eval` or arbitrary module loading.
   - **Chain of Responsibility** for ordered validation, signal extraction, and admission pipelines.
   - **Composite** for uniform sequential/parallel execution graphs.
   - **Command / Memento** for immutable handoff checkpoints, undo history, and idempotent retries.
   - **Observer** for decoupled telemetry and UI projections.
3. **Enforce Enterprise Integration Patterns (`enterpriseintegrationpatterns.com`):**
   - Envelope Wrapper, Channel Adapter, Content-Based Router, Routing Slip, Recipient List, Aggregator, Message Translator, Idempotent Receiver, Wire Tap, Dead Letter Channel, and Control Bus.
4. **Enforce Hard Layering Boundaries:**
   - `lib/core/**/*.mts` MUST have **zero `node:*` imports** so browser, Workers, and Node >=22.18 share one exact implementation.
   - `lib/runtime/**/*.mts` wraps Node I/O behind explicit narrow interfaces (`OpusSpawner`, loader adapters, stdio MCP).
   - UI components MUST follow **Atomic Design** (`atoms -> molecules -> organisms -> templates -> pages`) with presentational purity in atoms and molecules.
   - Keep `vendor.json` runtime assets cleanly separated from `site/`, `docs/`, `test/`, and `.rules/`.
5. **Deliver an ArchitectureBlueprint:** Include ADR context/decision/consequences, GoF/EIP pattern table, dependency direction rules, prohibited anti-patterns, and boundary test cases.
