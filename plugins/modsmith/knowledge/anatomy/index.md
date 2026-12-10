# Anatomy

The files of a mod, the hooks module and its hook shape, and how a mod loads, reloads and orders against other plugins.

## The files and the module

- [The files of a mod](/anatomy/files-of-a-mod.md) - `plugin.json`, `hooks/hooks.json` `modules`, and the module that exports `register`.
- [register and on](/anatomy/register-and-on.md) - what `register` receives, and when and how `on` adds hooks.
- [Matchers](/anatomy/matchers.md) - the optional partial-input filter between pattern and hook.
- [The hook shape and next](/anatomy/hook-shape-and-next.md) - `($, e, next)`, and what calling, rewriting or skipping `next` does.
- [The $ interface and the module's sandbox](/anatomy/dollar-interface.md) - noun-then-method calls, and no DOM or Node.
- [JSX, h and surfaces](/anatomy/jsx-and-surfaces.md) - JSX against `h`, and `$.ui.resolve(e)` per surface.
- [userConfig options](/anatomy/user-config.md) - settings a person changes, delivered to `register` as `options`.

## Loading and reloading

- [Where dev mods live and when they load](/anatomy/dev-mods-and-hot-reload.md) - the dev-mods folder, turning mods on, and reloads at the turn's end.
- [What survives a reload, and shape](/anatomy/reload-and-shape.md) - state and store stay, module variables go, and `shape` for old values.
- [Load a mod from disk: --plugin-dir and CLAUDE_CODE_PLUGIN_DIRS](/anatomy/plugin-dir.md) - running a mod from its folder, and when saves reload it.

## Between plugins

- [Add or withhold a $ noun with engine.create](/anatomy/engine-create-nouns.md) - the one form validate accepts.
- [Plugin dependencies and noun contracts](/anatomy/dependencies-and-nouns.md) - contract files and the `dependencies` list.
- [Tiers and hook order](/anatomy/tiers-and-order.md) - the five tiers, nesting order and `bypassed by` debug lines.

## Failure and performance

- [Hook failure, budgets and .catch](/anatomy/hook-failure-and-catch.md) - skipped hooks, time budgets and guard fallbacks.
- [The no-JIT change in 2.1.339](/anatomy/no-jit-2-1-339.md) - slower heavy computation and the 40-second budget.
