# harness-coordinator

A live board of the agent sessions running on this machine. It shows which sessions need you, groups sessions into scopes with a coordinator each, mirrors a session's terminal as it changes, and lets you type into it.

**Documentation:** [harness-coordinator.helms.ai/docs](https://harness-coordinator.helms.ai/docs) · [Knowledge Graph](https://harness-coordinator.helms.ai/docs/graph) · [`/llms.txt`](https://harness-coordinator.helms.ai/llms.txt) · [Changelog](CHANGELOG.md)

## Install

```bash
claude plugin marketplace add ryanhelms/marketplace
claude plugin install harness-coordinator@ryanhelms
```

Or inside Claude Code: `/plugin install harness-coordinator@ryanhelms`.

### Requirements

| Need | Required | What it gives |
| --- | --- | --- |
| Claude Code 2.1.337+ | Yes | The plugin turns itself off on older versions. |
| macOS or Linux | Yes | Session discovery via `ps` and `tmux` (macOS adds Terminal.app AppleScript support). |
| `tmux` | No | Live pane mirroring, typing, and screen reading for tmux sessions. |
| [`agent-messaging@1`](https://harness-spi.helms.ai/docs) SPI provider | No | Briefs between coordinators and worker sessions (for example `agent-bus`). |

## Documentation Map

Canonical OKF 0.2 documentation lives under `docs/` and is published at [harness-coordinator.helms.ai/docs](https://harness-coordinator.helms.ai/docs):

- **Overview & Capabilities:** `docs/getting-started/overview.md`
- **The Live Board & Mirroring:** `docs/guides/the-board.md`
- **Scopes, Discovery & Spawning:** `docs/guides/scopes-and-spawning.md`
- **State Files, Settings & Limits:** `docs/guides/configuration-and-state.md`
- **Hooks Layout, Pure Libraries & Test Machine:** `docs/architecture/`

## Test

```bash
node scripts/check-atoms.mjs
claude plugin test .
claude plugin validate . --strict
```
