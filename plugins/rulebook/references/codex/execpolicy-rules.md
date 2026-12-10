---
provider: codex
topic: execpolicy-rules
title: "OpenAI Codex: .codex/rules/*.rules Starlark Execpolicy (Not Prompt Rules)"
summary: "Distinguishes Codex's experimental Starlark execpolicy (.codex/rules/*.rules) from Markdown prompt instructions; covers prefix_rule, network_rule, trust gates, requirements.toml, and compound shell splitting."
tags:
  - codex
  - execpolicy
  - starlark
  - prefix-rule
  - security
  - approvals
  - sandbox
verified: "2026-12-10"
sources:
  - "https://learn.chatgpt.com/docs/agent-configuration/rules.md"
  - "https://learn.chatgpt.com/docs/agent-approvals-security.md"
  - "https://learn.chatgpt.com/docs/enterprise/managed-configuration.md"
---

# OpenAI Codex: `.codex/rules/*.rules` Starlark Execpolicy

> **Critical boundary**: `.codex/rules/` is **NOT** a Markdown prompt-instructions directory. It holds **Starlark execution policy files (`*.rules`)** that control whether shell commands or network requests are allowed outside the sandbox, require approval, or are forbidden. Any `.md` file placed inside `.codex/rules/` is silently ignored.

## Locations, Layering & Symlink Behavior

Codex scans top-level `*.rules` files (flat, non-recursive, lexicographical, **symlinks are NOT followed** because `collect_policy_files()` checks `DirEntry::file_type().is_file()`):

1. **System / Team**: `/etc/codex/rules/*.rules` (Unix) or `%ProgramData%\OpenAI\Codex\rules\*.rules` (Windows).
2. **User**: `$CODEX_HOME/rules/*.rules` (default `~/.codex/rules/`; TUI approvals append to `~/.codex/rules/default.rules`).
3. **Project (trusted only)**: `<dir>/.codex/rules/*.rules` from project root down to CWD. Skipped completely if the project `.codex/` layer is untrusted.
4. **Admin `requirements.toml` (`[rules]`)**: Merged overlay from `/etc/codex/requirements.toml`, Cloud Agent Security, or MDM. Only permits `decision = "prompt"` or `"forbidden"` (never `"allow"`).

## Starlark Syntax & Built-ins

```python
prefix_rule(
    pattern = ["gh", "pr", ["view", "list"]],
    decision = "prompt",                        # "allow" (default) | "prompt" | "forbidden"
    justification = "Viewing PRs requires approval",
    match = ["gh pr view 7888"],                # validated on load
    not_match = ["gh pr --repo foo view 7888"], # validated on load
)
```

Additional built-ins in Codex's parser: `network_rule(host, protocol, decision, justification)` and `host_executable(name, paths)`.

## Evaluation Semantics & CLI Testing

- **Strictest decision wins**: `forbidden` > `prompt` > `allow`.
  - Under `approval_policy = "never"` (or granular `rules = false`), `prompt` decisions become forbidden.
- **Compound shell wrappers (`bash -lc`, `zsh`, `sh`)**: Linear chains of plain words joined by `&&`, `||`, `;`, or `|` are split via tree-sitter and evaluated per subcommand (strictest wins). Advanced shell syntax (`$VAR`, redirections, subshells, `if`/`for`) is evaluated conservatively as a single command.
- **Test locally**:
  ```bash
  codex execpolicy check --pretty --rules ~/.codex/rules/default.rules -- gh pr view 7888
  ```
- **Status**: Marked experimental in official Codex docs. Rulebook never writes `.md` files into `.codex/rules/` and preserves all `.codex/rules/*.rules` untouched during migration and sync.
