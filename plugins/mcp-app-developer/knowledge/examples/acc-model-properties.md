---
type: Example
title: "ACC model properties inspector"
description: A worked, read-only MCP App view design over Autodesk's Model Derivative data that lets a person browse a model's views and object tree and search element properties, such as "fire dampers with no tag", with counts per category, paging by object-tree subtree and with no 3D viewer.
tags: [example, acc, autodesk, model-derivative, properties, search, read-only]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-10-28T22:54:05Z"
stale_after: "2027-01-26T22:54:05Z"
sources:
  - id: mcp-apps-spec-2026-01-26
    resource: https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
    title: "MCP Apps specification (SEP-1865), stable 2026-01-26"
---

# ACC model properties inspector

**A worked design, not a runnable project.** Check every Model Derivative endpoint and parameter against Autodesk's own API reference before you build it.

**The inspector lets a person browse a model's views and object tree and search its element properties**, for example "fire dampers with no tag", with counts per category. **It has no 3D viewer.**

## The ask

> In the Demo Tower mechanical model, which fire dampers have no tag?

## Server and resource

- **Server:** an ACC MCP server that calls Autodesk Platform Services as the signed-in person, as for the [issues triage board](/examples/acc-issues-triage.md).
- **Resource:** `ui://acc/model-properties/v1`.

## Tools

| Tool | Visibility | What it does |
|---|---|---|
| `model_properties` | `["model", "app"]` | the UI tool: finds the model version, lists its views, and runs the person's property search over one view |
| `model_properties_branch` | `["app"]` | reads the object tree for a view, the properties of one branch by object id, or the translation status |

What the view needs from the Model Derivative API: the model's views (metadata), the object tree of a view, properties narrowed by object id, and the translation manifest. The calls are keyed by the derivative URN of a model version.

## Paging by subtree

Reading a whole view's properties at once can be very large. So the view pages by object-tree subtree: it walks the tree and asks for properties one branch's object id at a time.

## structuredContent

A sketch, not a contract:

```ts
type ModelPropertiesData = {
  model: { itemId: string; versionId: string; urn: string; name: string };
  translation: string;                     // from the manifest, as Autodesk reports it
  views: Array<{ guid: string; name: string; role: string }>;
  query: { viewGuid: string; category?: string; text?: string; missing?: string[] };
  counts: Array<{ category: string; count: number }>;
  matches: Array<{
    objectId: number;
    name: string;
    category: string;
    properties: Record<string, string | number | null>;  // only the asked-for groups
  }>;
  subtree: { rootObjectId: number; done: boolean };       // the branch read so far
  truncated: boolean;
};
```

## Text fallback

```text
Demo Tower M-Model, view "{3D}" (as of 28 Oct):
112 elements in category Fire Dampers; 17 have no value in "Mark".
By level: L2 6, L3 8, L4 3.
The model's translation is complete.
```

## View

- **Left:** the object tree. Branches expand lazily through the app-only tool.
- **Top:** a query bar: category, text, and "missing property" checks such as `Mark`.
- **Results:** a table of matching elements with the chosen properties, and counts per category.
- **Detail:** one element's full property groups.
- **Translation status:** shown when it is not complete.
- **Ask about this:** a `ui/message` such as "Which of these 17 dampers are in rated walls?"[^mcp-apps-spec-2026-01-26]

## Loading, empty and error states

- **Loading:** the view list renders first; each branch shows a skeleton while it loads.
- **Still translating:** the view says so and offers Refresh, instead of an empty result.
- **Empty:** "No elements match" with the query shown.
- **Truncated:** when `truncated` is true, the view says so and offers to narrow; it never shows a partial count as complete.

## CSP

No `connectDomains` or `resourceDomains`. That is also why there is no 3D viewer: a viewer would need its script host and the vendor's API declared, and a token in the frame. With nothing declared, the host's default CSP blocks them.[^mcp-apps-spec-2026-01-26] See [CSP and permissions](/spec/csp-and-permissions.md).

## Writes

**None.**

## Constraints

| Constraint | Effect |
|---|---|
| very large property sets | always narrow by object id before reading properties |
| a small result for the model | the model gets counts; the view gets the matches ([dual budget](/techniques/dual-budget.md)) |
| no 3D viewer | properties and tree only |
| large models | expand the tree lazily and cache each branch |

## Tests

1. The view list renders for a translated model. A model still translating says so.
2. "Missing `Mark`" on Fire Dampers returns counts that match a manual check on a fixture model.
3. Expanding a branch makes one app-only call. Expanding it again makes none.
4. A query on a large view never returns a silently truncated result.
5. Nothing in the frame loads a viewer script or a viewer token.

## Related

- [List, filter, drill pattern](/patterns/list-filter-drill.md)
- [Dual budget](/techniques/dual-budget.md)
- [CSP and permissions](/spec/csp-and-permissions.md)

[^mcp-apps-spec-2026-01-26]: MCP Apps specification, stable 2026-01-26: `ui/message` and the default-deny CSP. https://github.com/modelcontextprotocol/ext-apps/blob/v1.7.5/specification/2026-01-26/apps.mdx
