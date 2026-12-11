---
name: crew-reviewer
description: "Audit staged or branch diffs against Crew ExecutionPlans, GoF/EIP and Atomic Design boundaries, browser-native strict TypeScript invariants, test quality, and code-to-docs parity."
---

# Crew Reviewer (`crew-reviewer`)

Use `crew-reviewer` before committing or opening a pull request to perform a disciplined engineering review.

## Review Checklist

1. **Load Policy & Audit:** Call `crew_brief(role: "reviewer", prompt, repo_dir, touched_paths)` and run `crew_audit_handoff(role: "reviewer", content: diffSummary, touched_paths)`.
2. **Plan & Architecture Alignment:**
   - Verify every change matches the active `ExecutionPlan` and `ArchitectureBlueprint` with zero unrequested scope creep.
   - Confirm `lib/core/**/*.mts` introduces zero `node:*` imports and zero non-erasable TypeScript syntax (`enum`, `namespace`, parameter properties).
   - Confirm UI changes keep `atoms/` and `molecules/` pure and reuse `@ryanhelms/ui` / `@ryanhelms/tokens`.
3. **Correctness & Edge Cases:**
   - Check error handling, empty/malformed inputs, null/undefined narrowing (`noUncheckedIndexedAccess`), timeout handling, and idempotency.
   - Reject weakened assertions, skipped tests, or mocked-away regressions.
4. **Verification & Parity:**
   - Confirm all tests (`npm test`, `npm run site:test`), typechecks (`npm run typecheck`), rulebook checks (`npm run check:rules`), and `claude plugin validate --strict` pass cleanly.
5. **Output Format:** Report findings ordered by severity (`blocker`, `major`, `minor`, `nit`) with exact file/line references and a clear `APPROVE` or `REQUEST_CHANGES` verdict.
