# Testing

How to check a mod before and while it runs: validation, type-checking, tests, evals and the failure lines the engine writes.

## Static checks

- [Validate a mod](/testing/validate.md) - what `claude plugin validate` reports, gating hooks, `--json` and `--strict`.
- [Type-check a mod](/testing/type-checking.md) - the laid types, `tsc -p`, and the header `tsconfig.json`.

## Tests and evals

- [What a plugin test holds](/testing/plugin-test.md) - `claude plugin test`, the test's `$` and `on`, mounting per surface.
- [Seed stored values in a test](/testing/seeding-stored-values.md) - answering `state.get` and `mock.store` with what an older version kept.
- [claude plugin eval](/testing/plugin-eval.md) - scored runs of an eval suite, from the changelog.

## Reading failures

- [Failure lines and the debug log](/testing/failure-lines-and-debug.md) - dim transcript lines and `claude --debug`.
