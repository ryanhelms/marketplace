---
name: maintain
description: Upgrade what MCP Apps depend on without breaking stored threads or the browser bundle - the MCP Apps spec version, @modelcontextprotocol/ext-apps, @ryanhelms/mcp-kit, CopilotKit and AG-UI (under a one-zod rule for the browser), the deprecated flat ui/resourceUri key, the MCP protocolVersion, and major ui:// URI bumps against stored activities. Use when asked to bump, upgrade or migrate any of these, or when a release note changes app behaviour. Not for adding a feature to an app (build-server, build-view) or updating the knowledge bundle alone (kb).
allowed-tools: "Read Glob Grep Bash Edit Write WebFetch ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_sources mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_check mcp__plugin_mcp-app-developer_mcp-apps-kb__lint_app"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-maintenance
  when-to-use: Use for a version bump of the spec, ext-apps, the kit, CopilotKit or AG-UI, for removing a deprecated key, or before retiring a ui:// major version.
  argument-hint: "[package or spec] [from version] [to version]"
  compatibility: "Claude Code with Node.js 20+ and Git, on a branch of the repo being upgraded; the plugin's mcp-apps-kb MCP server, or Read and Grep on the bundle."
  invocation: "model-and-user"
  model: "inherit"
---

# Upgrade MCP Apps dependencies

Move one dependency at a time, in the order the packages depend on each other. Prove the browser
bundle still holds one zod and that stored threads still render.

## Ground the upgrade in the bundle first

1. Load the tools with tool search
   (`select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_sources,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read`).
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. `kb_sources` shows the version each source is pinned to and whether it is stale. `kb_read` the
   concepts below.
3. If the server is missing, or lacks a tool this skill names, Grep and Read
   `${CLAUDE_PLUGIN_ROOT}/knowledge/<id>.md` read-only (the plugin root is two folders above this
   skill's folder), and say you used the fallback.
4. Cite concept IDs and source ids. Name a gap instead of answering from memory.

## Read first

`copilotkit/versions`, `copilotkit/builtin-mcp-apps-renderer`, `copilotkit/overriding-the-renderer`,
`ag-ui/events-and-activities`, `ag-ui/proxied-requests`, `ag-ui/mcp-apps-middleware`,
`sdk/app-bridge`, `spec/overview`, `spec/capability-negotiation`,
`techniques/versioned-resource-uris`, `techniques/no-refetch-on-remount`. Also read the repo's own
`CLAUDE.md` or `AGENTS.md` for any rule it keeps about zod or pinning.

## Steps

1. **Work on a branch** of the repo being upgraded, in your own checkout or worktree.
2. **Record what is installed now:**

   ```bash
   npm ls @modelcontextprotocol/ext-apps @ryanhelms/mcp-kit @copilotkit/react-core @copilotkit/mcp-apps-renderer @ag-ui/core @ag-ui/client zod
   ```

3. **Read the upstream release notes** for every version in the range (WebFetch). Compare them
   with the bundle's concepts. If the bundle describes the old version only, update it first
   through `mcp-app-developer:kb`, so the upgrade rests on what the bundle claims. If you cannot
   read the notes, say so, and do not call a version compatible.
4. **Upgrade in dependency order.** ext-apps first, then whatever wraps it, then the servers, then
   the host. `@ryanhelms/mcp-kit` pins ext-apps exactly, so a server on the kit moves ext-apps by
   moving to a kit release that carries it; read the kit's migration note for that release
   (`node_modules/@ryanhelms/mcp-kit/docs/migrations/`). Each repo is its own PR.
5. **Apply the one-zod rule to CopilotKit and AG-UI** (`copilotkit/versions`).
   - Upgrade `@copilotkit/*` and `@ag-ui/*` together, pinned exactly, no ranges.
     `@copilotkit/react-core` 1.71.2 pins `@ag-ui/client` and `@ag-ui/core` at exactly `0.0.59`,
     so AG-UI cannot move on its own. `react-core` first moved to AG-UI 1.0.1 in 1.76.0, so a
     move across 1.76.0 is also the move to AG-UI 1.x: its own change across the backend, the
     frontend and CopilotKit, never mixed into an MCP Apps change.
   - A host that emits the `mcp-apps` activity itself, serves app calls on its own routes and
     draws apps with its own renderer does not need a CopilotKit upgrade for MCP Apps. Say so when
     that is the reason given for the upgrade.
   - `@copilotkit/mcp-apps-renderer` 1.71.2 depends on `@modelcontextprotocol/ext-apps` `^1.7.5`, a
     range, so an install can move ext-apps under you. If the frontend imports ext-apps itself, it
     pins it exactly. Check `npm ls` shows one copy.
   - The frontend's `zod` stays pinned exactly to the version those packages depend on. After the
     bump, set the pin to what `npm ls zod` shows `@ag-ui/core` and `@copilotkit/shared` using.
   - If they move to zod 4, move the browser side with them in **one** change: the pins, any zod 3
     code of your own, and the check that guards it. Raise that as a decision first.
   - Never add a second major of any library CopilotKit or AG-UI already ships to the browser.
   - ext-apps' `AppBridge` imports `zod/v4`. zod 3.25 provides that path; check it still resolves
     to the one pinned copy.
6. **Check the renderer override** (`copilotkit/versions`, "What an overriding host relies on").
   In 1.71.2 CopilotKit puts the app's activity renderers before its built-in ones and takes the
   first match, and the resolver falls back to the agent id `"default"`. Confirm both still hold in
   the new version, and that it did not change `__proxiedMCPRequest`, the activity content shape
   (`MCPAppsActivityContentSchema`), the agent the built-in renderer uses, or how CopilotKit sets
   `agent.headers`, in a way your host relies on.
7. **Spec changes.**
   - ext-apps 1.7.5 speaks MCP Apps `2026-01-26` (`LATEST_PROTOCOL_VERSION`) in `ui/initialize`.
     A new spec version moves through ext-apps first.
   - Check which MCP `protocolVersion` your host's MCP client asks each server for. Raise it per
     server only after checking that server against the newer version.
   - The flat `_meta["ui/resourceUri"]` is deprecated. Source sets only `_meta.ui.resourceUri`.
     ext-apps 1.7.5's `registerAppTool` still mirrors it into the flat key; check whether the new
     version still does before any host stops reading it.
8. **URI majors** (`techniques/versioned-resource-uris`). A compatible change keeps the URI. An
   incompatible view change adds `ui://…/v<n+1>` and keeps `v<n>` served, because stored
   activities name it. Retire `v<n>` only when no stored activity references it, or when the
   person decides otherwise.

## Checks that can fail

```bash
npm ls zod                                         # one copy in the browser bundle
grep -rn '"ui/resourceUri"' src                    # prints nothing
npm test > "${TMPDIR:-/tmp}/test.log" 2>&1; echo "test exit $?"
```

- The renderer-order test passes: your renderer draws an `mcp-apps` activity, and no element has
  `data-testid="mcp-app-iframe"`. Add an `agentId` to your renderer once and watch it fail.
- An app loads in a real browser after the upgrade, draws, and answers a click.
- A stored activity from before the upgrade restores and renders.
- `lint_app` passes on every view of an upgraded server.
- `kb_check` reports no concept still pinned to the old version after the bundle update.
- The repo's own full gate exits 0. Read the exit code from the command, not through a pipe.

## Never

- Pin with a range, or upgrade CopilotKit without AG-UI.
- Add zod 4 to the browser side alongside zod 3.
- Drop a `ui://` major that stored threads still reference.
- Install in a checkout someone else is using. Install only on your own branch.

## Hand-offs

`mcp-app-developer:kb` to update sources and concepts, `mcp-app-developer:host-agui` for host
changes the upgrade needs, `mcp-app-developer:test` for browser and negative checks,
`mcp-app-developer:review` before each PR.
