---
type: Reference
title: "claude plugin eval"
description: "claude plugin eval runs a plugin's eval suite against Claude Code and produces scored, reproducible results as JSON and an HTML report; the material only covers it through changelog lines."
tags: [mods, testing, eval, cli]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T2
stability: undocumented
verified_on: "2.1.337"
since: "2.1.269"
changed_in: ["2.1.283", "2.1.299", "2.1.319", "2.1.325", "2.1.327", "2.1.336"]
sources:
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# claude plugin eval

`claude plugin eval` runs a plugin's eval suite against Claude Code and scores the results. It writes them as JSON and an HTML report. It arrived in 2.1.269; the changelog points to `claude plugin eval --help` for usage.[^claude-code-changelog]

Where `claude plugin test` checks a mod's hooks with the engine stubbed beneath them, an eval runs real sessions and grades what happens. The bundled plugin-authoring skill for 2.1.337 does not describe evals, so this concept rests on the changelog alone. Read `--help` on your build before relying on any detail.

## What the changelog says

| Version | Change |
| --- | --- |
| 2.1.269 | Added: scored, reproducible results as JSON and HTML. |
| 2.1.283 | Requires git 2.31 or later when git is installed. |
| 2.1.299 | `--disallow-tools` and a `disallowed_tools` case field keep chosen built-in tools, such as Agent, out of runs. |
| 2.1.299 | A run that ends on an API error scores 0 without grading, and the suite exits 1. |
| 2.1.325 | `--output-dir ''` exits with an error instead of writing into the current folder. |
| 2.1.327 | Its deny rules stay in force over a plugin's permission hook, and it flags calls the hook let through. |
| 2.1.336 | A plugin that managed settings require is loaded, or the case fails with an error. |

[^claude-code-changelog]

## In practice

```sh
claude plugin eval --help
```

- Expect a non-zero exit when any run hits an API error, which makes the command usable in CI.[^claude-code-changelog]
- Use `--disallow-tools` to stop a run reaching for tools your case should not need.[^claude-code-changelog]
- Pass a real folder to `--output-dir`.[^claude-code-changelog]

## Pitfalls

- An older git refuses the run with a message naming the version.[^claude-code-changelog]
- Warnings before 2.1.319 could suggest `max: 0` for a tool that must not be called; that case could never pass.[^claude-code-changelog]
- The suite file format is not in this bundle's sources. Do not guess field names beyond `disallowed_tools`.

## Related

- [What a plugin test holds](/testing/plugin-test.md)
- [Validate a mod](/testing/validate.md)

[^claude-code-changelog]: Claude Code changelog, 2.1.269 to 2.1.336.
