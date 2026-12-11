# modsmith

A Claude Code plugin for building Claude Code mods.

**Documentation:** [modsmith.helms.ai/docs](https://modsmith.helms.ai/docs) · [Knowledge Graph](https://modsmith.helms.ai/docs/graph) · [`/llms.txt`](https://modsmith.helms.ai/llms.txt)

It has a knowledge bundle on the mod platform, rated by source, and an MCP server, `modsmith`, that searches it, reads the mod types of your own Claude Code, searches claudemod.com and GitHub, and starts and checks new mods.

## Tools

| Group | Tools |
|---|---|
| Knowledge | `kb_search`, `kb_read`: concepts with a source tier (T1 engine types … T5 social posts) and a stability |
| Live API | `api_lookup`: a `$` method, event or type from your installed build · `api_drift`: what changed since the knowledge was written |
| Community | `search_mods`, `get_mod`, `browse_new`, `compare_mods`, `find_similar`: claudemod.com · `capability_matrix`: which community mods use which `$` nouns and events · `find_capability`: GitHub code search for mods using an API |
| Reuse | `mod_source`: a mod's files at a commit · `extract_technique`: code under an attribution header with its license |
| Build | `scaffold_mod`: a new mod that passes `claude plugin validate --strict` · `validate_mod` |
| GitHub | `github_status`, `github_login` |

## Views

In hosts that draw MCP App views, nine tools also return a view. Every one still returns its full answer as text, for hosts that do not.

| View | Tools |
|---|---|
| Mod gallery: cards to open or compare | `search_mods`, `browse_new` |
| Mod detail: license, access, install commands, the `$` names its hooks use | `get_mod` |
| Compare: two to four mods side by side | `compare_mods` |
| Capability matrix: mods by `$` noun and event | `capability_matrix` |
| Technique viewer: the code, its attribution header, a license warning, a copy button | `extract_technique` |
| Sign-in card: the device code or the `gh` command, with live status | `github_login` |
| API explorer: a noun's methods with their doc comments, drift marked | `api_lookup`, `api_drift` |

One single-file app, `dist/apps/mods.html`, draws them all at `ui://mods/<view>/v1`.

## Skills and agents

Claude loads a skill when your request matches it. Each topic skill sends Claude to the same sources in this order:

1. The `plugin-authoring` skill bundled with your Claude Code build, the primary source.
2. modsmith's knowledge, through `kb_search` and `kb_read`.
3. `api_lookup`, for the exact names in your build.
4. Community techniques, as leads only.

Every answer states each fact's source tier and stability. A T4 or T5, undocumented or fragile fact is a lead to check with `api_lookup`.

| Skill | Use it to |
|---|---|
| `mod-dev` | Start here: plan a mod, scaffold it, and route to a topic skill |
| `mod-ui` | Draw panes, the band above the prompt, tool rows, context menus, status lines and toasts |
| `mod-themes` | Theme Claude Code: colors, grounds, backdrops, sound and message style |
| `mod-events-hooks` | Hook events with `on` and `next`: tool calls, prompts, turns, sessions, matchers |
| `mod-tools-agents-model` | Use the host and session nouns: tools, commands, agents, the model, MCP servers, host programs, the session, files, the clock, settings, `userConfig` and sound |
| `mod-state` | Keep values in atoms, `$.state`, the transcript or `$.store` |
| `mod-testing-sharing` | Validate, test and debug a mod; publish and version it |
| `mod-hacks` | Learn how community mods do something; each technique is a lead to check |
| `mod-research` | Find, compare and rank mods on claudemod.com; refresh modsmith's data |
| `mod-reuse` | Copy code from another mod under its attribution header, if its license allows |

| Agent | What it returns |
|---|---|
| `mod-researcher` | A ranked shortlist of existing mods for a need, with sources |
| `mod-reviewer` | A review of a mod folder against the knowledge, your build's types and `validate_mod`, with findings by severity |

No skill or agent explains how to get around permission prompts, safety hooks, approval checks or the auto-mode classifier.

## Mod Studio

modsmith is also a mod of its own. Its hooks module (`hooks/register.tsx`) adds a pane, a status line, four commands and a check after each edit to a mod. It reaches the server above only through `$.mcp`, as `plugin:modsmith:modsmith`.

### The pane

Open it with `/mods`. It has five tabs, in the terminal and the desktop app:

| Tab | What it shows |
|---|---|
| Search | claudemod.com results for what you type; press one to open it |
| Mod | The opened mod: description, license, access and install commands; save it as an idea |
| Ideas | Techniques you saved, kept across sessions; add or remove them |
| Build | The folder of the mod you are building and its last `validate_mod` result; check it again |
| API | A `$` noun, method, event or type from your installed Claude Code, tagged T1 with the build |

A tab whose request fails shows the error. The rest of the pane still works.

### Commands

| Command | What it does |
|---|---|
| `/mods <words>` | Opens the pane on Search with those words |
| `/mod-new <folder> <name> [command\|pane\|guard\|status]` | Starts a mod with `scaffold_mod` and checks it. With no folder, opens the Build tab and explains |
| `/mod-idea <idea>` | Saves an idea to the Ideas tab |
| `/mod-kb-refresh` | Says whether your Claude Code's mod API has moved past modsmith's knowledge |

### Status line

At the start of a session the status line shows the GitHub account modsmith uses and whether the mod API changed, for example `modsmith · GitHub @octo · API up to date`. It never shows a token.

### Checks after edits

When Claude edits a `.ts` or `.tsx` file in a mod's `hooks/` folder, the Mod Studio runs `validate_mod` on that mod about two seconds after the edits stop. The result shows under the edit's tool row and in the Build tab. It only watches: it never changes, blocks or approves a tool call.

## GitHub sign-in

modsmith looks for a token in this order and asks nothing unless all fail:

1. `GITHUB_TOKEN` or `GH_TOKEN`
2. `gh auth token`
3. its own saved sign-in (macOS Keychain, or `~/.config/modsmith/github-token` with mode 0600)

Repos and files load without a token. `find_capability` needs one, because GitHub code search does. `github_login` gives you the `gh auth login --web` command to run. Without `gh`, it runs GitHub's device flow through modsmith's own OAuth App: it shows a code and a URL, and you enter the code on GitHub. The token asks for no scopes, so it can read only public data. To use a different OAuth App, set `MODSMITH_GITHUB_CLIENT_ID` to its client ID (device flow turned on).

## What it never does

- Request claudemod.com's `/api/`, `/auth/` or `/admin`, which its robots.txt disallows.
- Contact any host except www.claudemod.com, api.github.com, raw.githubusercontent.com and github.com.
- Show a token in an answer, error or log.
- Explain how to get around permission prompts, safety hooks, approval checks or the auto-mode classifier.

## Install

```bash
claude plugin marketplace add ryanhelms/marketplace
```

```bash
claude plugin install modsmith@ryanhelms
```

## Develop

Dependencies under `@ryanhelms/` come from GitHub Packages, which needs a token even for public packages. Use any GitHub token with `read:packages`:

```bash
NODE_AUTH_TOKEN=$(gh auth token) npm ci
```

```bash
npm run build
```

```bash
npm test
```

```bash
claude --plugin-dir .
```

Tests replay recorded responses and never touch the network. `npm test` runs the server tests (`test/*.spec.ts`) with `node --test` and the view tests with Vitest.

The Mod Studio's tests are `hooks/*.test.ts(x)`, run by Claude Code itself. They need the `claude` CLI on PATH:

```bash
npm run test:mod
```

`claude plugin test` runs every `*.test.ts` and `*.test.tsx` in the plugin, and `claude plugin validate` type-checks a `tests/` folder as part of the mod. That is why the server tests are named `*.spec.ts` and live in `test/`.

The capability matrix ships as names only in `src/api/capabilities.json`. Regenerate it after a crawl (`node scripts/crawl.ts`) with:

```bash
npm run capabilities
```
 `src/api/manifest.json` lists the names in the mod types of the build the knowledge was written against; regenerate it from a local snapshot with `node scripts/api-manifest.ts <claude-code.d.ts> <build>`.

On every push to `main`, CI builds and tests the plugin. When the version in `.claude-plugin/plugin.json` changes, the vendor workflow opens a pull request in [ryanhelms/marketplace](https://github.com/ryanhelms/marketplace) with the built plugin.

## Remote server

`src/worker/` serves modsmith's read-only tools to claude.ai as a Cloudflare Worker, over Streamable HTTP at `/mcp`. Add its `/mcp` address as a custom connector in claude.ai.

| On the Worker | Only in the plugin |
|---|---|
| `kb_search`, `kb_read`, `search_mods`, `get_mod`, `browse_new`, `compare_mods`, `find_similar`, `capability_matrix`, `mod_source`, `extract_technique`, with their views | `scaffold_mod`, `validate_mod`, `api_lookup`, `api_drift` (need your machine) · `find_capability`, `github_status`, `github_login` (need your GitHub token) |

- It has no GitHub token. GitHub allows it 60 requests an hour, shared by everyone who uses it.
- Each client address may make 120 tool calls a minute. Past that it answers 429 with `Retry-After: 60`.
- It follows the same rules as the plugin: the same four hosts, and never claudemod.com's `/api/`, `/auth/` or `/admin`.

Build it and check the bundle (no deploy):

```bash
npm run build:worker
```

Run it locally at http://127.0.0.1:8787/mcp:

```bash
npm run dev:worker
```
