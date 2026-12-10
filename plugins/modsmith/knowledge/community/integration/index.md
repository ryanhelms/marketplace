# Integration

How community mods guard tool calls, give the model and the person new tools and commands, and reach host programs, files, settings and local services. Every page is tier T4: read from community code, checked against the 2.1.337 types.

## Guarding tool calls

- [Pattern: a tool.call guard that keeps personal data in](/community/integration/personal-data-guard.md) - refuse private files and tools, and swap personal data out of inputs and results.
- [Pattern: hold a risky call until the person answers](/community/integration/hold-call-for-the-person.md) - pause a risky edit or command and ask, refusing when nobody can answer.
- [Excluded: techniques that get around approvals](/community/integration/excluded-techniques.md) - the mods that answer approvals themselves, and what to use instead.

## Tools, commands and other mods

- [Pattern: give the model tools of the mod's own](/community/integration/model-callable-tools.md) - `$.tool.register` at `session.start`, only when the session can use the tool.
- [Pattern: one slash command with sub-words, and running other commands](/community/integration/command-families.md) - one `/name` with `on`, `off` and status, and `$.command.run` for `/clear` or `/compact`.
- [Pattern: add a noun to $ for other mods](/community/integration/add-a-noun.md) - `engine.create`, with methods served by the mod's own hooks.
- [Pattern: ask a side question over the transcript with $.model.fork](/community/integration/side-question-with-fork.md) - an advisory audit or a cache-warming request with no tools.

## The host: programs, services and files

- [Pattern: run host programs, once or as a long-lived companion](/community/integration/host-programs.md) - `$.process.run` for one answer, `$.process.spawn` for a child that reports events.
- [Pattern: talk to a local companion service over loopback HTTP](/community/integration/local-companion-service.md) - `$.http.fetch` to `127.0.0.1` with a port and token found at start.
- [Pattern: notice file changes without $.fs.watch](/community/integration/watching-files.md) - poll file times, spawn a watcher, or use `classic.FileChanged`.
- [Pattern: ship data, scripts and media with the plugin](/community/integration/bundled-assets.md) - files under `$.plugin.root`, read with `$.fs` or run with `$.process`.

## Settings and classic events

- [Pattern: keep a mod's settings in /config rows](/community/integration/plugin-settings-rows.md) - `userConfig` rows, `$.config.set`, `config.describe` and `$.settings.read`.
- [Pattern: hear classic hook events from a mod](/community/integration/classic-event-bridge.md) - `classic.SessionStart` for `/clear` and `/resume`, prompt context, tool timings.
