---
okf_version: "0.2"
---

# Claude Code mods knowledge bundle

What a developer needs to build a Claude Code mod: a plugin whose hooks module changes Claude Code's interface or behaviour. One concept per markdown file, its path is its ID, and every folder has an `index.md`, following the Open Knowledge Format 0.2.

Every concept carries a **source tier** and a **stability**, so a lead never reads as a fact:

| Tier | Source |
| --- | --- |
| T1 | The engine's types and the bundled `plugin-authoring` skill |
| T2 | Official docs and the changelog |
| T3 | Anthropic's official example plugins |
| T4 | Community mod source code |
| T5 | Blogs, forums and social posts |

Stability is `stable` (documented and typed), `undocumented` (works, not promised) or `fragile` (likely to break). `verified_on` names the Claude Code build a concept was last checked against.

## Building a mod

- [Anatomy](/anatomy/index.md) - the files of a mod, the hooks module, `on`, `next` and `$`, and how a mod loads and reloads.
- [Events](/events/index.md) - every event a hook can take, with its input and result.
- [The `$` interface](/api/index.md) - each noun on `$`: ui, theme, tool, agent, model, mcp, fs, process, clock, audio, state, store and command.
- [Drawing](/ui/index.md) - `ui.render` and its components (Pane, AbovePrompt, ToolUse, ContextMenu), elements per surface, status lines and toasts.
- [Look](/look/index.md) - themes, colors, backdrops, sound and style.
- [State](/state/index.md) - atoms, `$.state`, `$.store` and type contracts.

- [Community techniques](/community/index.md) - T4 techniques read from community mods, each a lead to check, with its source and commit.

## Shipping a mod

- [Testing](/testing/index.md) - `claude plugin validate`, `claude plugin test`, type-checking and the debug log.
- [Sharing](/sharing/index.md) - publishing to an organization's library, or a marketplace on GitHub.
- [Versions](/versions/index.md) - what changed for mods in each Claude Code release.

## Provenance

- [Sources](/sources/index.md) - every cited source and its tier.
- [Change log](/log.md)
