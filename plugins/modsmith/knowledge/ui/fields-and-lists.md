---
type: Reference
title: "Input, Select and lists"
description: "The props of the text field (Input) and the one-of-several picker (Select), and how to build a pressable list from Buttons."
tags: [mods, ui, elements, Input, Select, list, form]
status: draft
generated:
  by: "process:claude-opus-5-5"
  at: "2026-12-08T23:30:00Z"
stale_after: "2027-03-08T23:30:00Z"
source_tier: T1
stability: stable
verified_on: "2.1.337"
changed_in: ["2.1.301", "2.1.337"]
sources:
  - id: cc-2-1-337-types
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/types/claude-code.d.ts
  - id: cc-2-1-337-reference
    resource: https://www.npmjs.com/package/@anthropic-ai/claude-code/v/2.1.337#plugin-authoring/reference.md
  - id: claude-code-changelog
    resource: https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md
---

# Input, Select and lists

Use `Input` for typed text and `Select` to pick one of several values. Both keep their handlers in your plugin. For a list of things to open, use one `Button` per row rather than a `Select`.[^cc-2-1-337-reference]

## Input

| Prop | Meaning |
| --- | --- |
| `key` | Required. The field's address. |
| `onSubmit(value, e)` | Required. Runs on Enter. |
| `onInput(value, e)` | Runs after every edit. |
| `label`, `placeholder`, `submitLabel` | Text around the field. |
| `value` | The starting text. |
| `rows` | Several lines on the terminal: Enter submits, Shift+Enter or a backslash before Enter adds a line. |
| `autoFocus` | Start with the focus ring. |

Each edit raises `ui.input` with `kind: 'change'`, and Enter raises it with `kind: 'submit'`. A field of several lines joins them with `\n`.[^cc-2-1-337-types]

## Select

| Prop | Meaning |
| --- | --- |
| `key` | Required. |
| `options` | Required. A list of `{ value, label? }`; the label defaults to the value. |
| `onSelect(value, e)` | Required. Runs on a pick and raises `ui.select`. |
| `label`, `value`, `autoFocus` | A heading, the option selected, the focus ring. |

A Select shares the focus ring with Buttons. Arrows move, Enter picks, and Esc returns to the prompt.[^cc-2-1-337-types]

```tsx
<Box flexDirection="column" gap={1}>
  <Input key="name" label="Name" placeholder="who signs" onSubmit={name => update($, signer, () => name)} />
  <Select key="scope" label="Covers" value="phase-1"
    options={[{ value: 'phase-1', label: 'Phase 1' }, { value: 'all', label: 'Every phase' }]}
    onSelect={scope => update($, covers, () => scope)} />
</Box>
```

## Lists

A list of items to open is a column of plain Buttons, each with its own `key`, and children for a dim detail. See [Buttons and links](/ui/buttons-and-links.md). Put it in a `Box` with `overflowY="scroll"` inside a pane so a long list scrolls under a fixed header: see [Pane layout and scrolling](/ui/pane-layout.md).

## Pitfalls

- A mobile app that did not say it draws `Input` or `Select` gets an empty `Box`, and the hook cannot tell.[^cc-2-1-337-types] Offer another path, such as a slash command.
- A `value` longer than 10,000 characters on a `Select` or option refuses the tree.[^cc-2-1-337-reference]
- A Select whose options would not all draw whole gives way to a note about what was left out.
- Since 2.1.337, a press, edit or pick is no longer lost when a hook is still running and the mod redraws. Since then PgUp and PgDn scroll a pane while a field has focus.[^claude-code-changelog]
- `rows` on `Input` arrived in 2.1.301.[^claude-code-changelog]

[^cc-2-1-337-types]: Claude Code 2.1.337, types/claude-code.d.ts: `InputProps`, `SelectProps`, `SelectOption`, `UiInputArgument`, `Elements['mobile']`.
[^cc-2-1-337-reference]: Claude Code 2.1.337, plugin-authoring reference.md, "Drawing: ui.render".
[^claude-code-changelog]: Claude Code changelog, 2.1.301 and 2.1.337.
