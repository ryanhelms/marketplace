# Techniques

Development techniques for MCP Apps. Each concept says why it matters, how to
do it (with a TypeScript sketch where one helps), a check you can measure, and
the pitfalls. Where a technique is a convention rather than a spec rule, the
concept says so.

- [Single-file bundle with a size budget](/techniques/single-file-budget.md):
  inline everything into one HTML file, as the ext-apps examples do, and fail
  the build over a budget the repo sets.
- [Versioned, immutable resource URIs](/techniques/versioned-resource-uris.md):
  a convention, `ui://<server>/<app>/v<major>`; a published major never
  changes meaning, and a cache key changes with the content.
- [App-only tools instead of model turns](/techniques/app-only-tools.md):
  visibility `["app"]` for paging, filtering, drill-down and refresh.
- [Dual budget](/techniques/dual-budget.md): a short text summary for the
  model, whole rows for the app in `structuredContent` with a cursor.
- [Model context updates instead of chat noise](/techniques/model-context-updates.md):
  `ui/update-model-context` for what is on screen, `ui/message` only for a
  question.
- [Streaming tool input into skeletons](/techniques/streaming-input.md): use
  `ui/notifications/tool-input-partial`, when a host sends it, to fill a
  content-shaped skeleton.
- [Loading states: a static skeleton, a status line and real progress](/techniques/loading-states.md):
  draw a still skeleton while the view has input and no result, a bar only
  where a real total is known, and never a loop; fill in as pages arrive, keep
  loading, empty, failed and preparing distinct, and keep old content during a
  refresh. Includes MCP progress notifications.
- [Host style variables instead of shipped brand CSS](/techniques/host-style-variables.md):
  build on your own design tokens and let the spec's 76 host variables
  override them.
- [Debounce and cache against vendor rate limits](/techniques/vendor-rate-limits.md):
  one call per settled intent, caches per caller, and a slow-down when the
  server reports a low budget.
- [No re-fetch on remount](/techniques/no-refetch-on-remount.md): cached HTML,
  stored results and host-context changes instead of rebuilt frames.
- [Dev loop](/techniques/dev-loop.md): a hot-reloading harness, ext-apps
  basic-host and Claude over stdio.
