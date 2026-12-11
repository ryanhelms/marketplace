---
name: crew-coder
description: "Continue Crew planning rules and repository patterns during implementation: browser-native strict TypeScript (erasableSyntaxOnly), GoF/EIP structure, Atomic Design separation, regression tests, same-commit OKF 0.2 docs parity, and tracked pre-commit compliance."
---

# Crew Coder (`crew-coder`)

Use `crew-coder` when implementing approved plans, writing modules, building Atomic Design UI components, fixing bugs, or authoring tests.

## Implementation Invariants

1. **Load Active Brief & Plan:** Call `crew_brief(role: "coder", prompt, repo_dir, touched_paths)` to load merged rulebook-hub and path-scoped stack rules (`strict-typescript-browser`, `architecture-gof-eip`, `helms-console-ui`, `plugin-authoring`, `react-vite-plugin-site`, `okf-documentation`). If no plan exists on a multi-file feature, run `crew-planner` first.
2. **Browser-Native Strict TypeScript:**
   - Honor `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `erasableSyntaxOnly`, and `verbatimModuleSyntax`.
   - Never import `node:*` inside `lib/core/**/*.mts`; isolate all filesystem, git, subprocess, and stdio I/O inside `lib/runtime/**/*.mts`.
   - Keep plugin roots zero-runtime-dependency (`node >= 22.18` standard library only).
3. **Pattern & Atomic Design Discipline:**
   - Preserve GoF/EIP collaborators and fixed registries rather than growing ad-hoc monoliths.
   - Consume `@ryanhelms/tokens` and `@ryanhelms/ui` primitives first; organize any repo-local UI strictly under `atoms/`, `molecules/`, `organisms/`, `templates/`, and `pages/` without coupling atoms/molecules to runtime/bus state.
   - Honor any `DesignerOutputEnvelope` produced by `crew-designer` (token names, wireframe, accessibility floor, waivers).
4. **Testing & Isolation:**
   - Write root Node tests as `test/*.test.mts` (`node --test`) and Vite/jsdom site tests strictly as `site/src/**/*.spec.ts(x)` so `claude plugin test` stays isolated.
   - Add regression tests for every bug fix, security boundary, hook contract, and schema constraint.
5. **Same-Commit Parity & Pre-Commit Discipline:**
   - Update affected `docs/` OKF 0.2 concepts, `docs/log.md`, and `site/plugin.site.json` in the same commit as public surface changes.
   - Never bypass `.githooks/pre-commit` with `git commit --no-verify`.
   - Run `crew_audit_handoff(role: "coder", ...)` and execute all verification commands before reporting done.
