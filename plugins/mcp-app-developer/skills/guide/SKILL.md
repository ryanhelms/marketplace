---
name: guide
description: Answer questions about MCP Apps (the ui:// extension to MCP), the ext-apps SDK, AG-UI and CopilotKit hosting, and the bundle's patterns for them, from the plugin's knowledge bundle with concept and source citations; route design, build, host, test, review, upgrade and bundle work to the sibling mcp-app-developer skills. Use when someone asks how MCP Apps work, what the spec or an SDK does, or which mcp-app-developer skill fits a task, even if they do not say "MCP Apps". Not for MCP servers with no UI, and not for design-system questions that do not involve an MCP App.
allowed-tools: "Read Glob Grep ToolSearch mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_list mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_sources mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_example mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_lifecycle mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_recipe mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_check"
license: MIT
metadata:
  author: "Ryan Helms"
  version: "0.1.0"
  category: mcp-apps-guidance
  when-to-use: Use for a question about the MCP Apps spec, the ext-apps SDK, AG-UI or CopilotKit hosting, or the bundle's patterns for apps, and to pick the right mcp-app-developer skill for a task.
  argument-hint: "[question or task]"
  compatibility: "Claude Code; the plugin's mcp-apps-kb MCP server (stdio), or Read and Grep on the bundle when the server is unavailable."
  invocation: "model-and-user"
  model: "inherit"
---

# MCP Apps guide

Answer from the plugin's knowledge bundle, cite it, and send build work to the skill that owns it.
An **MCP App** is a tool plus the `ui://` resource it names. The **view** is that resource's HTML,
running in the host's sandboxed iframe. Use those two words the same way throughout.

## Ground the answer in the bundle first

1. Load the server's tools with tool search, for example
   `select:mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_search,mcp__plugin_mcp-app-developer_mcp-apps-kb__kb_read`.
   They are often deferred. Conclude the server is missing only when tool search finds nothing.
2. Call `kb_search` with the question's terms. Call `kb_read` on each concept you will rely on.
3. If the server is missing, or lacks a tool this skill names, read the same bundle read-only:
   Grep and Read under `${CLAUDE_PLUGIN_ROOT}/knowledge/`, where concept `spec/visibility` is the
   file `spec/visibility.md`. Also grep `~/.config/mcp-app-developer/kb/` and label anything found
   there "local". If the host does not expand `${CLAUDE_PLUGIN_ROOT}`, the plugin root is two
   folders above this skill's folder. Say that you used the fallback.
4. Cite every concept ID you used (`spec/visibility`) and the source ids it cites.
5. If the bundle has no answer, say so and name the gap. Offer `mcp-app-developer:kb` to add a
   source or a concept. Never fill the gap from memory.

## Read first

- `spec/overview` for any spec question, then the specific `spec/*` concept.
- `spec/lifecycle`, or `kb_lifecycle`, for "what happens when" questions.
- `copilotkit/versions`, `copilotkit/overriding-the-renderer` and `ag-ui/events-and-activities`
  for hosting questions.
- `patterns/one-server-one-app` and `patterns/held-write-confirmation` for what an app may read
  and how its writes are confirmed.
- `kb_example` for the ten worked examples, such as `examples/cxalloy-commissioning-readiness`
  (a read-only drill-down) and `examples/m365-meeting-slot-finder` (a write the host holds for
  confirmation).

## Answer

Keep three kinds of statement apart, and label each:

| Kind | Example | Where it comes from |
|---|---|---|
| **Spec requirement** | the host MUST NOT include a tool in the agent's tool list when its `visibility` lacks `"model"` | `spec/*` (spec `2026-01-26`) |
| **SDK or host behaviour** | CopilotKit 1.71.2's built-in renderer sends an app's calls through the agent run as `forwardedProps.__proxiedMCPRequest` | `sdk/*`, `ag-ui/*`, `copilotkit/*`, at their pinned versions |
| **Pattern or convention** | an app's write becomes a stored proposal the person confirms on a card the host draws; a URI carries its major version | `patterns/*`, `techniques/*` |

- State the version a behaviour claim holds for: ext-apps 1.7.5, CopilotKit 1.71.2, AG-UI 0.0.59.
- The spec 2026-01-26 and ext-apps 1.7.5 disagree on some shapes. For example, `ui/message`
  content is one object in the spec and an array of content blocks in 1.7.5. Say which one a
  statement describes.
- A pattern often rests on a spec rule; say which part is the rule and which is the
  recommendation. `patterns/one-server-one-app` follows from the spec's visibility rule; the
  confirm-only write policy in `patterns/held-write-confirmation` is this bundle's rule, which
  the spec allows ("MAY ... subject them to further user approval") but does not require. Say
  that it is the bundle's rule, then hold to it: an app's write is confirm or blocked, never
  direct, and never offer direct as an option.
- Every concept is `status: draft` until a person verifies it. Say so when the answer drives a
  decision.
- If a cited concept is past its `stale_after`, say so and offer `mcp-app-developer:kb` to
  refresh it.
- A terminal host such as Claude Code shows the server's text. Hosts that render MCP Apps show the
  views. Both are expected.

## Route the work

| The person wants to | Skill |
|---|---|
| choose a native card, an MCP App or text; shape the contract | `mcp-app-developer:design` |
| add UI tools and `ui://` resources to a server | `mcp-app-developer:build-server` |
| build the view's HTML | `mcp-app-developer:build-view` |
| host apps in their own web chat on AG-UI and CopilotKit | `mcp-app-developer:host-agui` |
| draw a CopilotKit native component on the same contract | `mcp-app-developer:native-ui` |
| test an app, or fix one that fails | `mcp-app-developer:test` |
| review an app or a host change | `mcp-app-developer:review` |
| upgrade the spec, ext-apps, CopilotKit or AG-UI | `mcp-app-developer:maintain` |
| add a source, write or check a concept, promote the overlay | `mcp-app-developer:kb` |

Answer a factual question here. For a decision, a change or a diagnosis, load the sibling skill.

## Checks that can fail

- Every concept ID you cite returns from `kb_read`, or its file exists under `knowledge/`. An ID
  that does not resolve is an invented citation: remove the claim or name the gap.
- `kb_check` lists stale concepts. A cited concept in that list gets a staleness warning.

## Never

- Answer from memory when the bundle is silent, or cite a concept you did not read.
- Present a pattern or convention as a spec requirement, or the reverse.
- Edit the bundle. All bundle writes go through `mcp-app-developer:kb`.
