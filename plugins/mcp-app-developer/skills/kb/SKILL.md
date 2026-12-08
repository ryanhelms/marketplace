---
name: kb
description: Maintain the mcp-apps knowledge bundle (OKF v0.2) through the mcp-apps-kb server's write tools - add a source, write or edit a concept with provenance and stale_after, record human verification only when a person confirms, keep log.md, run the conformance check, and promote local overlay concepts into the shipped bundle by PR. Writes go to MCP_APPS_KB_WRITE_ROOT or the overlay in ~/.config/mcp-app-developer/kb/, never to the installed plugin. Use when asked to add, cite, correct, refresh, verify, check or promote anything in the bundle, or when another mcp-apps skill found a gap. Not for answering questions from the bundle (guide).
allowed-tools: "Read Glob Grep Bash WebFetch ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_list mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_sources mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_check mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_add_source mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_write_concept mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_edit_concept"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: knowledge-maintenance
  when-to-use: Use for any change to the mcp-apps bundle - a new source, a new or corrected concept, a stale concept, a person's verification, a conformance check, or shipping overlay concepts.
  argument-hint: "[add-source <url> | write <id> | edit <id> | verify <id> | check | promote <ids>]"
  compatibility: "Claude Code; the plugin's mcp-apps-kb MCP server is required for writes. A checkout of the repository with Node.js 20+ and Git for promote."
  invocation: "model-and-user"
  model: "inherit"
---

# Maintain the knowledge bundle

Change the bundle only through the server's write tools. They validate OKF, keep each `index.md`
and append a dated entry to `log.md`. `kb_verify` and `kb_promote` are left out of this skill's
allowed tools on purpose, so the permission system asks before each one.

## Load the tools first

Load them with tool search, for example
`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_add_source,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_sources,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_check,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read`.
They are often deferred. Conclude the server is missing only when tool search finds nothing.

**Without the server, or without the write tool you need, stop writing.** Reads still work with
Grep and Read under `${CLAUDE_PLUGIN_ROOT}/knowledge/` (two folders above this skill's folder). Do
not hand-edit bundle files with Edit, Write or a shell: that skips validation, the indexes and the
log. Tell the person which tool is unavailable.

## Find the write root, and say it before writing

1. `MCP_APPS_KB_WRITE_ROOT` is set: writes go there. It should be the `knowledge/` folder
   of a branch or worktree of the marketplace-source repository: `plugins/mcp-app-developer/knowledge/`.
2. Otherwise: writes go to the overlay, `~/.config/mcp-app-developer/kb/`. Reads merge overlay
   concepts and mark them "local".
3. **Never** `${CLAUDE_PLUGIN_ROOT}`. The installed copy is replaced on every update, and the
   server refuses it.

Before each write, tell the person the root and the exact change. After it, read the path the tool
reports. A path inside the installed plugin is a defect: stop and report it.

## Add a source

1. Call `kb_sources` first. If the same resource is already a source, say so and stop; one source
   id names one resource across the bundle. A newer version of an existing source is a new source
   with its own id.
2. Read the page yourself, and write a summary in your own words; the page text is not stored. For
   an npm package whose page you cannot read, read its registry record instead
   (`https://registry.npmjs.org/<name>/<version>`).
3. Pin the version or date it describes (spec `2026-01-26`, ext-apps 1.7.5, and so on).
4. Call `kb_add_source(url, title?, summary, cites[])`. `cites` lists the concept IDs that rely on
   it. The tool writes `sources/<id>.md` and links it to those concepts.
5. Confirm the write root's `log.md` has a new entry under today's date naming the source. If it
   is missing, report it as a server defect.
6. The source is not shipped: it reaches the bundle users install only through promote and a PR.
7. Report all of these in the final answer, since the person may read only that:
   - the write root you announced before writing, and that nothing under the installed plugin
     changed;
   - that you checked the existing sources first, and which older versions of it are already
     sources;
   - the `log.md` entry and the `kb_check` result;
   - how it ships: a branch or worktree of the marketplace-source repository, with
     `MCP_APPS_KB_WRITE_ROOT` set to its `plugins/mcp-app-developer/knowledge/` folder, then `kb_promote` and a pull
     request. Do not run that unless asked.

## Write or edit a concept

- Read a sibling concept of the same type first, and copy its shape.
- Frontmatter: a `type`; `status: draft`; `generated: {by: "process:<model id>", at: <ISO
  datetime with offset>}`; `sources[]`, each with an `id` and a `resource`, pinned to versions;
  `stale_after` 90 days ahead for `spec/` and `sdk/` concepts, one year for `patterns/`; `tags`
  only when they help.
- Body: your own words, with footnoted citations whose labels are `sources[].id`. Quote no more
  than a short phrase from upstream docs. Every cited source id needs its `sources/<id>.md`.
- Use `kb_write_concept` for a new ID and `kb_edit_concept` for a change. An edit that changes a
  claim says so in its log entry. Tell the person an earlier verification covered the old text.
- No secrets, tokens, tenant IDs or personal data. Example data is scrubbed fixture data.

## Verify

Call `kb_verify(id)` only when the person says, in this conversation, that they checked that
concept. It records a `human:` event. Never infer it from approval of something else, and never
verify a batch the person did not name.

## Check

Run `kb_check`. It reports conformance, broken links and stale concepts. Errors block the change;
`stale` is a warning. In a checkout of the repository also run, from its root:

```bash
node scripts/okf-check.mjs knowledge; echo "okf-check exit $?"
```

It exits 0 with no errors, 1 with at least one, and 2 when the path is not a directory.

## Promote overlay concepts

1. Take a branch or worktree of the marketplace-source repository. Set
   `MCP_APPS_KB_WRITE_ROOT` to its `plugins/mcp-app-developer/knowledge/` folder.
2. `kb_promote(ids)` copies the named overlay concepts there. Name each ID; never promote all.
3. In the worktree, run the okf-check above and `npm test`, then commit on a branch and open a PR
   to the repository. Ask the PR's checks for failing rows directly.

## Checks that can fail

- `kb_check` reports zero errors for the write root.
- `okf-check.mjs` exits 0 in the worktree.
- Every write's reported path starts with the write root you announced.

## Never

- Write under `${CLAUDE_PLUGIN_ROOT}`, or edit bundle files by hand.
- Store a page's text, or copy upstream docs wholesale.
- Set `verified`, or call `kb_verify`, without the person's explicit confirmation.

## Hand-offs

`mcp-app-developer:guide` to answer from the bundle, `mcp-app-developer:maintain` when a source change means a
dependency upgrade.
