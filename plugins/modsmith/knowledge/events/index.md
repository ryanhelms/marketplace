# Events

Every event a hook can take, what each one's input and result hold, and how a hook answers, refuses or fails.

## Start here

- [Every event a hook can take](/events/overview.md) - the full list, grouped by area, with a line each.
- [Answering an event: next, own answers and gates](/events/answering.md) - pass on, rewrite, answer alone, refuse, and `.catch`.

## Session and turns

- [session.start](/events/session-start.md) - set up commands, tools and panes when a plugin loads.
- [session.end, session.load and session state](/events/session-end-and-load.md) - endings, swaps a mod can veto, busy and idle.
- [Turn events: turn.start and turn.complete](/events/turn-lifecycle.md) - bracket a model turn, main or subagent.
- [Streaming events: turn.step and process.spawn](/events/streaming.md) - async generator hooks over a stream.

## Tools

- [tool.call](/events/tool-call.md) - block, rewrite, answer or watch a tool call.
- [tool.check and tool.run](/events/tool-check-and-run.md) - tighten the verdict; answer an allowed call.

## Prompt, commands and config

- [prompt.submit](/events/prompt-submit.md) - rewrite, annotate or drop a submitted prompt.
- [prompt.compose and the system prompt](/events/prompt-compose.md) - add, replace or drop system prompt sections.
- [prompt.mention](/events/prompt-mention.md) - refuse or redirect a file named after `@`.
- [command.run and slash commands](/events/command-run.md) - register a command and answer it.
- [config.set and /config rows](/events/config-set.md) - clamp or refuse a settings change.

## Drawing, plugins and `$`

- [ui.render (event shape)](/events/ui-render.md) - the render event's input and result in brief.
- [plugin.register](/events/plugin-register.md) - admit, refuse or narrow another plugin.
- [engine.create](/events/engine-create.md) - add a noun to `$` in the one accepted form.
- [Calls on $ and classic events](/events/calls-and-classic.md) - hook other mods' `$` calls and `classic.<Event>`.
