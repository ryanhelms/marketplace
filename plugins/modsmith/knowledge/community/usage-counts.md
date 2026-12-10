---
type: Reference
title: "What community mods use: the $ methods and events in 45 mods"
description: "Counts of the $ methods and events used by the hooks of the 45 most-starred community mods on claudemod.com, read 2026-12-09, to show which parts of the API real mods lean on."
tags: [mods, community, api, events, t4]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-09T03:20:00Z"
stale_after: "2027-03-09T03:20:00Z"
source_tier: T4
stability: stable
verified_on: "2.1.337"
sources:
  - id: community-agent-standup-band
    resource: https://github.com/Atoll92/agent-standup
  - id: community-automode
    resource: https://github.com/mralexivy/AutoMode
  - id: community-better-claude
    resource: https://github.com/midudev/better-claude
  - id: community-cache-tax
    resource: https://github.com/karanb192/cache-tax
  - id: community-cc-intelligent-ui
    resource: https://github.com/razorback16/cc-intelligent-ui
  - id: community-cc-stretch
    resource: https://github.com/pro-vi/cc-stretch
  - id: community-claude-carbon
    resource: https://github.com/gwittebolle/claude-carbon
  - id: community-claude-code-mods
    resource: https://github.com/hamzafer/claude-code-mods
  - id: community-claude-code-mods-nateherkai
    resource: https://github.com/nateherkai/claude-code-mods
  - id: community-claude-council
    resource: https://github.com/hex/claude-council
  - id: community-claude-kit
    resource: https://github.com/JohnnyVizz/claude-kit
  - id: community-codex-attachment-manager
    resource: https://github.com/chipfighter/context-attachment-manager
  - id: community-compact-adviser
    resource: https://github.com/kunchenguid/compact-adviser
  - id: community-fast-jev-compaction
    resource: https://github.com/tamaratran/fast-jev-compaction
  - id: community-filetree
    resource: https://github.com/data-goblin/claude-code-filetree
  - id: community-flightdeck
    resource: https://github.com/scasella/claude-flightdeck
  - id: community-fm
    resource: https://github.com/kunchenguid/firstmate
  - id: community-habblaud
    resource: https://github.com/marmottajr/habblaud
  - id: community-image-view
    resource: https://github.com/jarrodwatts/claude-image-view
  - id: community-jev-auto-compact
    resource: https://github.com/notque/vexjoy-agent
  - id: community-just-do-it
    resource: https://github.com/Lifecycle-Innovations-Limited/claude-ops
  - id: community-lcu-approve
    resource: https://github.com/amontlabs/lcu
  - id: community-lot-map
    resource: https://github.com/alexeyw/lot-map
  - id: community-multi-core
    resource: https://github.com/greenpolo/cc-multi-cli-plugin
  - id: community-my-better-claude
    resource: https://github.com/francize/my-better-claude
  - id: community-my-claude-code-mods
    resource: https://github.com/YeonwooSung/my-claude-code-mods
  - id: community-oh-my-claudecode
    resource: https://github.com/Yeachan-Heo/oh-my-claudecode
  - id: community-pebrel
    resource: https://github.com/Kuddev/pebrel
  - id: community-pii-guard
    resource: https://github.com/danyuchn/pii-guard
  - id: community-prismantis
    resource: https://github.com/NahumLitvin/prismantis
  - id: community-remctl
    resource: https://github.com/viticci/remctl
  - id: community-ribbon
    resource: https://github.com/robonuggets/ribbon
  - id: community-shared-session
    resource: https://github.com/Paradigm-Study/claude-share
  - id: community-show-your-work
    resource: https://github.com/iamumeransari/claude-show-your-work
  - id: community-shunt
    resource: https://github.com/pleaseai/shunt
  - id: community-skins
    resource: https://github.com/hellosverre/claude-skins
  - id: community-storybloq
    resource: https://github.com/Storybloq/storybloq
  - id: community-sutando
    resource: https://github.com/sonichi/sutando
  - id: community-terminal-browser
    resource: https://github.com/zenbu-labs/terminal-browser
  - id: community-textfold
    resource: https://github.com/chenxiachan/textfold
  - id: community-textless
    resource: https://github.com/HeyCubit/effortless
  - id: community-token-optimizer
    resource: https://github.com/alexgreensh/token-optimizer
  - id: community-tokendoctor
    resource: https://github.com/localixai/tokendoctor
  - id: community-turbo
    resource: https://github.com/tobihagemann/turbo
  - id: community-work-mode
    resource: https://github.com/danyuchn/claude-work-mode
---

# What community mods use: the $ methods and events in 45 mods

modsmith's crawl read the hooks folders of the 45 most-starred mods on claudemod.com that are not Anthropic's own. These counts say how many of those mods name each `$` method or event at least once. A high count means many real mods depend on it, so examples are easy to find with `find_capability`.

Counts come from matching names in source text, so a name in a comment also counts. Read them as a guide to what is common, not as exact usage.

## Most-used `$` methods

| Method | Mods |
| --- | --- |
| `$.env.get` | 32 |
| `$.ui.resolve` | 32 |
| `$.session.id` | 30 |
| `$.clock.now` | 28 |
| `$.clock.every` | 26 |
| `$.ui.toast` | 26 |
| `$.command.register` | 25 |
| `$.fs.read` | 25 |
| `$.process.run` | 24 |
| `$.ui.invalidate` | 22 |
| `$.clock.after` | 22 |
| `$.store.get` | 20 |
| `$.store.set` | 20 |
| `$.ui.open` | 20 |
| `$.ui.log` | 19 |
| `$.session.usage` | 18 |
| `$.fs.exists` | 16 |
| `$.plugin.root` | 16 |
| `$.ui.status` | 16 |
| `$.session.cwd` | 15 |
| `$.fs.write` | 14 |
| `$.http.fetch` | 13 |
| `$.fs.list` | 13 |
| `$.ui.close` | 10 |
| `$.ui.ask` | 10 |

## Most-used events

| Event | Mods |
| --- | --- |
| `session.start` | 33 |
| `ui.render` | 32 |
| `command.run` | 25 |
| `turn.complete` | 25 |
| `tool.call` | 23 |
| `turn.step` | 17 |
| `session.compact` | 17 |
| `session.end` | 17 |
| `turn.start` | 16 |
| `prompt.submit` | 16 |
| `agent.spawn` | 10 |
| `classic.SessionStart` | 9 |
| `tool.check` | 6 |
| `session.measure` | 6 |
| `ui.message` | 4 |

## Names outside the documented manifest

Methods named by community mods but missing from the 2.1.337 manifest: `$.fs.watch`. Treat a technique built on them as undocumented.

## How to use this

- Look up any name here with `api_lookup` for its type and doc comment from your installed build.
- Find mods that use a name with `find_capability`.
- Read [the community techniques](/community/index.md) for how mods combine these.
