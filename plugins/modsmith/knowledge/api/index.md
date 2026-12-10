# The $ interface

Each noun on `$`, the engine interface every hook receives: its methods with signatures, what they return, and their limits.

## Start here

- [The shape of $](/api/overview.md) - noun-then-method calls, which calls work in which events, and what a hook may not do.

## Tools, agents and the model

- [$.tool: register a tool the model calls](/api/tool.md) - declare a tool, serve it at `tool.run`, and list, call or check tools.
- [$.agent: subagent types and spawning](/api/agent.md) - register a subagent type, spawn or fork one, and read agents and limits.
- [$.model: completions, streams, forks and labels](/api/model.md) - `complete`, `stream`, `fork` and `classify` through the session's client.
- [$.mcp: call and connect MCP servers](/api/mcp.md) - `$.mcp.call(server, tool, args)`, `connect`, and listing servers.

## The host: files, processes, time, network

- [$.fs: files through the engine](/api/fs.md) - read, write, list, stat, move and remove, with compare-and-set.
- [$.process: run and stream host commands](/api/process.md) - `run`, `spawn` and `hookEnv`.
- [$.process.open: long-lived child processes](/api/process-open.md) - hold a child open and talk to it by token.
- [$.clock: time and timers](/api/clock.md) - `now`, `sleep`, `after` and `every`, and timers at a reload.
- [$.http: fetch and stream over the host's network](/api/http.md) - requests through the host, with size and time limits.
- [$.settings, $.env and $.config: settings, variables and the config menu](/api/settings-env-config.md) - read settings, set variables, change `/config` rows.
- [$.vcs, $.wasm and $.telemetry](/api/vcs-wasm-telemetry.md) - version control, WebAssembly and collector records.

## The session and the prompt

- [$.session: read and shape the running session](/api/session.md) - the transcript, usage and machine facts; append, compact, load and send.
- [$.prompt and $.turn: submit, fill and abort](/api/prompt-and-turn.md) - submit a prompt, work with the prompt box, cancel a turn.
- [$.command: register and run slash commands](/api/command.md) - add `/name` and answer it from `command.run`.

## Showing things without drawing

- [$.ui status, toast, log and notify](/api/ui-notices.md) - short messages from any hook.
- [$.ui open, close, ask and the other pane calls](/api/ui-panes.md) - open and close panes, ask the person, clipboard and selection.
- [$.ui.view, view state and key bindings](/api/ui-view-and-keys.md) - switch the view to an agent, `isScrolledBack`, and `ui.key`.
- [$.audio: play clips and speak text](/api/audio.md) - sound clips and speech.
- [$.theme: set and clear the session's theme](/api/theme.md) - one theme per session, set at `session.start`.

## Values

- [$.state: session values with versions](/api/state.md) - `get` and `set`, who writes, and `lasts`.
- [$.store: values kept across sessions](/api/store.md) - a JSON key-value store with compare-and-set.
