# Crew

Context-driven multi-harness Role Skills engine for **Google Antigravity**, **Claude Code**, and **OpenAI Codex** — built on browser-native strict TypeScript (`erasableSyntaxOnly`), Gang of Four & Enterprise Integration Patterns, centralized `plugin-site-rulebook-hub` + `plugin-rulebook-hub` compilation, automatic turn-start prompt hooks, and guarded Claude Opus `designer` delegation.

**Documentation:** [crew.helms.ai/docs](https://crew.helms.ai/docs) · [Knowledge Graph](https://crew.helms.ai/docs/graph) · [`/llms.txt`](https://crew.helms.ai/llms.txt)

## Install

### Claude Code

```bash
/plugin install crew --marketplace ryanhelms/marketplace
```

### OpenAI Codex

```bash
codex plugin marketplace add https://github.com/ryanhelms/marketplace
# Then enable crew@ryanhelms via /plugins
```

### Google Antigravity

```bash
cp -R plugins/crew ~/.gemini/config/plugins/crew
```

## Quick Commands

```bash
node scripts/crew.mts status --repo .
node scripts/crew.mts route "Plan and implement a new strict TypeScript module with OKF docs" --repo .
node scripts/crew.mts compile architect --repo .
npm run typecheck && npm test && npm run site:test
```
