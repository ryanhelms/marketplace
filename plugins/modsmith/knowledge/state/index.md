# State

Where a mod keeps values: atoms and redraws, `$.state` for the session, `$.store` across sessions, the type contract, and what survives a reload.

## Values a drawing reads

- [Atoms and redraws](/state/atoms.md) - `atom`, `read`, `update`, `derive` and `memberOf`; a write redraws its readers.
- [$.state in a session](/state/session-state.md) - versioned session values, who writes, and the engine's read-only values.
- [The state type contract](/state/type-contract.md) - `interface PluginState`, `types` in `plugin.json`, and validate's check.

## Values that last

- [Values kept with the transcript](/state/kept-with-transcript.md) - `lasts: 'transcript'` for resume, fork, rewind and compaction.
- [$.store across sessions](/state/store.md) - the mod's own JSON store, shared by every session, with compare-and-set.
- [Reloads and shape](/state/reloads-and-shape.md) - what a hot reload keeps, and the `shape` tag for changed values.
