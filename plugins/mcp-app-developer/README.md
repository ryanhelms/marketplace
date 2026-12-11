# mcp-app-developer

A Claude Code plugin for building MCP Apps: MCP servers that ship interactive
views, the views themselves, and the hosts that render them. It carries a
knowledge bundle in the [Open Knowledge Format 0.2](https://github.com/GoogleCloudPlatform/open-knowledge-format/blob/main/SPEC.md)
(OKF) and serves it through its own MCP server, `mcp-apps-kb`.

**What this release has:**

- **ten skills**, from design to review;
- **the knowledge bundle**: 89 concepts in `knowledge/`, every one a `draft`
  that no person has verified yet;
- **the `mcp-apps-kb` server**: ten read tools, every concept as an MCP
  resource, and five write tools that write to a local overlay or a
  checkout of this repository, never to the installed plugin;
- **the server's own MCP App views**: the eight tools that answer from the
  bundle carry a view a host that renders apps draws, beside the same text
  every other host shows ([Views](#views)).

**What it does not have yet:** `lint_app` runs the kit's `no-animation`
scanner but not the rest of the kit's `checkViewInvariants`, and `lint_app`
and `kb_check` have no view. The views have been tested against the kit's fake
host, and not yet in Claude Desktop or the ext-apps basic-host.

## Install

```
/plugin marketplace add ryanhelms/marketplace
/plugin install mcp-app-developer@ryanhelms
```

It needs no configuration to start: no credentials, no settings, no network.
The server starts with `node ${CLAUDE_PLUGIN_ROOT}/dist/server.mjs` over stdio.
Only `kb_add_source` reaches the network, to read one page's metadata.

Four optional environment variables steer the write tools:

| Variable | What it sets | Default |
|---|---|---|
| `MCP_APPS_KB_WRITE_ROOT` | where the write tools write: a checkout of this repository's `knowledge/` folder | unset: writes go to the overlay |
| `MCP_APPS_KB_OVERLAY_ROOT` | the local overlay, read over the shipped bundle and marked `local` | `~/.config/mcp-app-developer/kb` |
| `MCP_APPS_KB_FETCH_TIMEOUT_MS` | how long `kb_add_source` waits for a page | `10000` |
| `MCP_APPS_KB_WRITES` | `off` registers no write tool at all: a read-only docs server. The overlay is still read | unset: the write tools are registered |

## Tools

Every tool answers in text, and the eight that answer from the bundle carry an
MCP App view beside it ([Views](#views)). A host that renders apps draws the
view; every other host, Claude Code included, shows the text, which says the
same thing. Each answer names a concept's type, status and staleness, so a
`draft` or stale concept reads as a lead to check.

### Read tools

| Tool | What it returns |
|---|---|
| `kb_search` | Ranked concepts for a query: id, title, type, status, staleness and a one-line summary. |
| `kb_read` | One concept in full: provenance, sources with URLs, the concepts that link to it, then its body. |
| `kb_list` | The bundle's folders, one folder's concepts, or every concept of a type. |
| `kb_sources` | The source register: each source with its freshness, its citations and its URL. |
| `kb_recipe` | How to do a task: the best technique, pattern or guide in full, and three more named. |
| `kb_diagnose` | The playbook for a symptom, such as a blank iframe or a click that does nothing. |
| `kb_example` | A worked example view, by topic, connector or pattern. |
| `kb_lifecycle` | The MCP App lifecycle in five steps, each with its messages and the concept that explains it. |
| `lint_app` | The plugin's own checks on a view: bundle size, secrets, `lang` and title, contrast tokens, `no-animation` (the kit's own scanner, `findAnimation` from `@ryanhelms/mcp-kit/apps`) and `skeleton` (the `data-view-skeleton` mark the kit's `ViewSkeleton` draws). It does not call the kit's `checkViewInvariants` tool, resource and CSP rules yet, and says so on every run. |
| `kb_check` | The OKF check of the shipped bundle: the verdict first, then one line per issue with its rule id. |

Every concept is also a resource, `okf://mcp-apps/<id>`: the OKF file itself,
frontmatter and all.

### Views

Each of the eight bundle tools lists a `ui://kb/<view>/v1` resource
(`ui://kb/search/v1`, `ui://kb/read/v1`, …) and an `outputSchema`, and answers
with `structuredContent` that matches it: the same answer as the text, as data
(`src/contract/kb-views.ts`). One single-file app, `dist/apps/kb.html`, serves
every URI and draws by the data's `kind`:

| Tool | What the view draws |
|---|---|
| `kb_search` | the hits as rows, each badged with type, status, staleness, verified and `local`; a row opens the concept |
| `kb_read`, `kb_example`, `kb_recipe`, `kb_diagnose` | the concept: how it was found, provenance, sources, backlinks, then the body page the text carried, with "Read on" where the text was cut; links between concepts stay inside the app |
| `kb_list` | the folders, or one folder's concepts |
| `kb_sources` | the source register, each with freshness, last checked and the concepts citing it, and **Add source** when the write tools are on |
| `kb_lifecycle` | the five steps as a sequence between the View and Host lanes; a message opens its concept |

The app navigates through `kb_view_open`, an app-only tool (`visibility:
["app"]`, hidden from the model) that answers a concept as `kb_read` does, and
through the model tools themselves for a new search, folder or filter, which
list `"app"` in their visibility. **Add source** calls `kb_add_source` as a
held write, so a host that confirms writes shows its card; the tool lists
`"app"` explicitly, as a write an app may call must.

Two things the app never does: submit a form (a host's frame may have
`allow-scripts` only, so a submit would stop before any handler ran; every
control is a button and an Enter handler) and open a window itself (links go
through the host's `ui/open-link`). `tests/apps-source.test.mjs` fails on
either.

The kit caps a view's summary at the 8 KB model budget; the four concept tools
answer up to 32 KB, and that text is pinned byte for byte by
`tests/text-fallback.test.mjs`. `src/server/views/full-summary.ts` restores the
full text on those four tools until the kit takes a per-view summary budget;
delete it then.

`lint_app` run on the built app passes all seven of its checks, against
`src/apps/view-budget.json`: the app has no literal colours and no animation,
and loads with the kit's `ViewSkeleton`. `tests/kb-views.test.mjs` holds it to
that.

### Write tools

Each write is checked against OKF 0.2 and the bundle's rules before anything is
written, keeps the folder's `index.md` current and adds a dated `log.md` entry.
None writes to the installed plugin.

| Tool | What it does |
|---|---|
| `kb_write_concept` | Writes a new concept as a `draft`, generated by the caller. Every cited source needs a `sources/<id>` concept first. |
| `kb_edit_concept` | Changes an existing concept. The edit clears any `verified` record, because that covered the old text. |
| `kb_add_source` | Adds a `sources/<id>` concept. It fetches the page's metadata only, never its text; the summary is yours. |
| `kb_verify` | Records that a **person** checked a concept against its sources. It never verifies on the model's word: the person confirms through the host, or with a one-time code. |
| `kb_promote` | Copies named concepts from the overlay into `MCP_APPS_KB_WRITE_ROOT`, a checkout of this repository. They reach users through a pull request. |

## Skills

Each skill reads the bundle through the server first, cites concept ids, and
falls back to reading `knowledge/` when the server is not available.

| Skill | Use it to |
|---|---|
| `mcp-app-developer:guide` | answer questions about MCP Apps, ext-apps, AG-UI and CopilotKit hosting |
| `mcp-app-developer:design` | decide how a rich answer is drawn: text, an MCP App or a native card in your own chat |
| `mcp-app-developer:build-server` | add MCP App support to a server: UI tools, `ui://` resources and app-only tools, with ext-apps or `@ryanhelms/mcp-kit` |
| `mcp-app-developer:build-view` | build the view: one single-file HTML, themed from the host's style variables, loading with a static skeleton and real progress |
| `mcp-app-developer:host-agui` | host MCP Apps in your own web chat on AG-UI and CopilotKit |
| `mcp-app-developer:native-ui` | draw a native component in your own chat on the same contract an MCP App uses |
| `mcp-app-developer:test` | test an app and its host, and diagnose one that fails from the bundle's playbooks |
| `mcp-app-developer:review` | review an app or a host change: `lint_app`, then a security, write-policy, contrast, loading-state and budget checklist |
| `mcp-app-developer:maintain` | upgrade what MCP Apps depend on without breaking stored threads or the browser bundle |
| `mcp-app-developer:kb` | maintain the bundle through the server's write tools: overlay first, promote by pull request |

`evals/` holds `claude plugin eval` cases for them; `evals/README.md` says how to
run them.

## The OKF check

`kb_check` and `scripts/okf-check.mjs` run the same engine, `src/server/okf/`,
and apply the same rules. Each rule has one of three bases:

- **conformance**: OKF 0.2 §11. A bundle that fails one is not OKF 0.2 conformant.
- **spec**: OKF 0.2 §4 to §10, which producers "SHOULD follow".
- **bundle**: this bundle's own rules. OKF is permissive on purpose; a bundle we
  ship is held stricter. For example OKF tells consumers to tolerate broken
  links, and this check fails on them.

Any error fails the check, whatever its basis. A warning does not.

| Rule | Basis | Requires |
|---|---|---|
| `utf8` | conformance §4 | Every markdown file is UTF-8. |
| `frontmatter-missing` | conformance §4, §11 | Every concept starts with a YAML frontmatter block. |
| `frontmatter-invalid` | conformance §4.1, §11 | The block is closed by a `---` line and parses as one YAML mapping. |
| `type-missing` | conformance §4.1, §11 | Every concept has a non-empty string `type`. |
| `index-frontmatter` | conformance §8, §12 | `index.md` has no frontmatter; the root `index.md` may carry `okf_version` and nothing else. |
| `index-structure` | conformance §8 | `index.md` groups its entries under at least one heading. |
| `log-date-heading` | conformance §9 | Every `##` heading in `log.md` is a real date in `YYYY-MM-DD` form, and nothing else. |
| `log-order` | conformance §9 | `log.md` dates run newest first, each date once. |
| `okf-version` | spec §12 | `okf_version`, when present, is the string `"0.2"`. |
| `field-shape` | spec §4.1, §5.4, §10.2 | `title`, `description` and `resource` are strings; `tags` is a list of strings; `status` is `draft`, `stable` or `deprecated`; an Attested Computation has a `runtime`. |
| `timestamp` | spec §5 | Every timestamp is an ISO 8601 datetime with an explicit UTC offset. |
| `generated-shape` | spec §5.2 | `generated` is a mapping with `by`. |
| `verified-shape` | spec §5.2 | `verified` is one `{ by, at }` mapping or a list of them. |
| `actor` | spec §7 | Every actor is `<producer>/<version>`, `human:<id>` or `process:<id>`. |
| `sources-shape` | spec §5.1 | `sources` is a list of mappings, each with a `resource`; credibility signals have their stated types. |
| `source-id-duplicate` | spec §5.1 | Source ids are unique within a concept. |
| `footnote-source` | spec §5.1 | Every footnote label is the id of one of the concept's `sources`. |
| `stale` | spec §5.5, **warning** | The concept is past its `stale_after`. |
| `okf-version-missing` | bundle | The root `index.md` declares `okf_version: "0.2"`. |
| `log-frontmatter` | bundle | `log.md` has no frontmatter. OKF 0.2 §9 defines none. |
| `index-missing` | bundle | The root, and every folder that holds markdown, has an `index.md`. |
| `link-broken` | bundle | Every link inside the bundle resolves to a file or folder in it. |
| `provenance` | bundle | Every concept has `generated` (with `at`) and `stale_after`. |
| `verified-human` | bundle | Only a person verifies: every `verified` actor is `human:<id>`. |
| `source-id` | bundle | Every source has an id that is safe as a file name and a footnote label. |
| `source-conflict` | bundle | One source id names one resource across the bundle. |
| `source-concept` | bundle | Every cited source id has a `sources/<id>.md` concept. |

Code is not read as markdown: a link or a footnote inside a code span or a
fenced block is an example, not a link. Timestamps are read exactly as written,
quoted or not, so a missing UTC offset is caught rather than guessed.

## Layout

```
.claude-plugin/plugin.json
.mcp.json                 starts dist/server.mjs over stdio
src/contract/kb-views.ts  the views' data contract: zod schemas the server declares and the app reads
src/server/               TypeScript source of the server
  okf/                    the OKF engine: parse, load, check, search, format
  kb/                     the knowledge base the tools read, the overlay and the writer
  lint/                   lint_app's own checks
  resources/              every concept as an okf://mcp-apps/<id> resource
  tools/                  one file per tool; the bundle tools are defineView definitions
  views/                  the views' registration on the kit, and the full-text module
src/apps/                 the app: React on the kit's tokens, one Vite single-file build
  kb/                     the entry (index.html, main.tsx)
  pages/, components/     the pages by kind, and what they share
  lib/markdown.ts         the body reader: blocks the renderer draws, never HTML from a string
  dev/                    the dev host page and its fixtures; not built into the app
  view-budget.json        the app's size budget; build.mjs fails over it
dist/                     built by build.mjs and committed; what users run
  apps/kb.html            the app, served at every ui://kb/<view>/v1
  server.mjs              the server, with every dependency bundled
  okf.mjs                 the OKF engine on its own, for scripts/okf-check.mjs
  kb-index.json           the search index of knowledge/, built with it
knowledge/                the OKF 0.2 bundle, shipped read-only; changes reach it by pull request
skills/                   the ten skills, one folder each
evals/                    claude plugin eval cases for the skills
scripts/okf-check.mjs     the OKF check as a command
tests/                    node:test suites and fixtures
```

The transport is `runStdio` from [`@ryanhelms/mcp-kit`](https://github.com/ryanhelms/mcp-kit),
not a copy of it.

## Develop

The source lives in the private
`ryanhelms/mcp-app-developer` repository (plugin at the root, site in `site/`, OKF docs in `docs/`). `@ryanhelms/mcp-kit` comes from
GitHub Packages, so install from the workspace root with a token that has
`read:packages`:

```bash
export NODE_AUTH_TOKEN=$(gh auth token)
```

```bash
npm install
```

Before committing, run these from this folder. `npm test` builds first, runs
the server's `node:test` suites, then the app's Vitest suite on the kit's fake
host.

```bash
npx tsc --noEmit && npx tsc --noEmit -p src/apps/tsconfig.json
npm test
node scripts/okf-check.mjs knowledge
```

Never commit `dist/`. CI builds it, and the workspace's publish job copies the
built plugin into `ryanhelms/marketplace` when the version in
`.claude-plugin/plugin.json` changes. Two builds of the same source are
byte-identical, the app included; `tests/build.test.mjs` checks that.

To look at the app while changing it, build it and open the dev host page:

```bash
node build.mjs
npx vite --config src/apps/vite.config.ts --open /dev/host.html   # http://127.0.0.1:5177/dev/host.html
```

It loads the built `dist/apps/kb.html` into a frame sandboxed with
`allow-scripts` only, under a host's default CSP, and drives it with the
kit's fake host: one button per kind of result, plus empty, failed and loading;
a dark-theme switch and a sample host palette; and a log of everything the app
sends. Rebuild, then press a scenario to load the new build. The server is
bound to 127.0.0.1 and is never published in a compose file.

`scripts/okf-check.mjs <bundle-dir>` exits 0 when there are no errors, 1 when
there is at least one, and 2 when the path is not a directory. `--json` prints
the full report.
