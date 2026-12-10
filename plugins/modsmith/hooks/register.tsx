// modsmith's own mod: the Mod Studio. A thin client over the plugin's MCP
// server (reached through $.mcp, see client.ts): a pane with Search, Mod,
// Ideas, Build and API tabs, a status line, four slash commands, and a check
// under each edit Claude makes to a mod's hooks files.
//
// It only observes tool calls. It never answers a permission prompt or an
// approval, and keeps no token anywhere.
import type { Register } from 'claude-code'

import { loadSaved } from './actions'
import { registerCommands } from './commands'
import { drawStudio } from './pane'
import { refreshStatus } from './status'
import { watchModEdits } from './watch'

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'mods',
      description: 'Search claudemod.com for mods and open the Mod Studio pane',
      argumentHint: '<what the mod should do>',
    })
    await $.command.register({
      name: 'mod-new',
      description: 'Start a new mod, or open the Mod Studio on the Build tab',
      argumentHint: '<folder> <name> [command|pane|guard|status]',
    })
    await $.command.register({
      name: 'mod-idea',
      description: 'Save a mod technique or idea to the Mod Studio',
      argumentHint: '<idea>',
    })
    await $.command.register({
      name: 'mod-kb-refresh',
      description: "Check whether modsmith's mod knowledge is behind your Claude Code",
    })
    await loadSaved($).catch(() => undefined)
    // Off the start's path: the first prompt never waits for the network.
    $.clock.after(0, () => {
      void refreshStatus($).catch(() => undefined)
    })
    return next(e)
  })

  registerCommands(on)
  drawStudio(on)
  watchModEdits(on)
}
