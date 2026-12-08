# Patterns

Design patterns for MCP Apps: what to build, where it lives, and when not to.
Each concept states the problem, the solution, its structure, when not to use
it, a TypeScript sketch and the checks that prove it.

- [One server, one app](/patterns/one-server-one-app.md): an app shows one
  server's data; views that join systems are native cards in the host.
- [List, filter, drill](/patterns/list-filter-drill.md): one model tool opens
  the list; app-only tools page, filter and open a record with no model turn.
- [Record viewer](/patterns/record-viewer.md): one record in full, links opened
  through the host, and the record handed to the conversation only on request.
- [Held-write confirmation](/patterns/held-write-confirmation.md): an app's
  write is stored and held until the person confirms on the host's own card,
  then exactly the stored call runs.
- [Native override](/patterns/native-override.md): the host draws a known
  `resourceUri` natively, falls back to the sandboxed app, then to text.
- [Text fallback](/patterns/text-fallback.md): every UI tool returns a
  complete, compact text answer on its own.
