// The Mod Studio's slash commands. Each command.run hook answers its own
// command and never reads next.
import type { On } from 'claude-code'

import { readSearch, runBuild, runSearch, saveIdea, setBuildFolder, showTab } from './actions'
import { type Dollar, askTool, clip, messageOf, objectOf, serverName } from './client'
import { PANE, TITLE } from './state'
import { driftReport, refreshStatus } from './status'

const KINDS = ['command', 'pane', 'guard', 'status'] as const

/** Opens the pane; answers whether a surface shows it. */
async function openPane($: Dollar): Promise<boolean> {
  const r = await $.ui.open({ id: PANE, title: TITLE })
  return r.isPlaced
}

export function registerCommands(on: On): void {
  on('command.run', { command: 'mods' }, async ($, e) => {
    const query = e.args.trim()
    await showTab($, 'search')
    const isPlaced = await openPane($)
    if (!query) return { text: isPlaced ? 'Opened the Mod Studio.' : 'The Mod Studio pane cannot be shown here.' }
    await runSearch($, query)
    const s = await readSearch($)
    if (s.status === 'error') return { text: `Search failed: ${s.error ?? 'unknown error'}` }
    const head = s.rows.length === 0 ? `No mods found for "${query}".` : `Found ${s.rows.length} ${s.rows.length === 1 ? 'mod' : 'mods'} for "${query}".`
    if (isPlaced) return { text: `${head} They are in the Mod Studio's Search tab.` }
    return { text: [head, ...s.rows.slice(0, 10).map(r => `- ${r.name} (${r.slug}): ${clip(r.summary, 120)}`)].join('\n') }
  })

  on('command.run', { command: 'mod-new' }, async ($, e) => {
    const [folderArg, name, kindArg] = e.args.trim().split(/\s+/).filter(Boolean)
    await showTab($, 'build')
    if (!folderArg || !name) {
      await openPane($)
      return {
        text: [
          'To start a mod, give a folder and a name:',
          '/mod-new <folder> <name> [command|pane|guard|status]',
          'The name is lowercase with hyphens and may not start with "claude". The Build tab then checks the new mod.',
        ].join('\n'),
      }
    }
    const kind = (KINDS as readonly string[]).includes(kindArg ?? '') ? kindArg : 'command'
    const folder = folderArg.startsWith('/') ? folderArg : `${(await $.session.cwd()).replace(/\/+$/, '')}/${folderArg}`
    const author = (await $.env.get('USER').catch(() => undefined)) || 'author'
    try {
      const a = await askTool($, 'scaffold_mod', { directory: folder, name, kind, description: `${name}: a Claude Code mod.`, author })
      await setBuildFolder($, folder)
      await openPane($)
      const checked = await runBuild($, folder)
      return { text: `${a.text}\n\nFirst check: ${checked.status}. Edit the description and author in .claude-plugin/plugin.json.` }
    } catch (error) {
      return { text: `Could not start the mod: ${messageOf(error)}` }
    }
  })

  on('command.run', { command: 'mod-idea' }, async ($, e) => {
    const text = e.args.trim()
    if (!text) return { text: 'Write the idea after the command: /mod-idea <idea>' }
    const count = await saveIdea($, text)
    return { text: `Saved the idea. You have ${count} in the Mod Studio's Ideas tab.` }
  })

  on('command.run', { command: 'mod-kb-refresh' }, async $ => {
    try {
      const server = await serverName($)
      const a = await askTool($, 'api_drift')
      const d = objectOf(a.data)
      const changed = Array.isArray(d?.added) && Array.isArray(d.removed) ? d.added.length + d.removed.length : null
      await refreshStatus($)
      return {
        text: [
          driftReport(a.data, a.text),
          '',
          changed === 0
            ? 'Nothing to refresh in the API knowledge.'
            : "Concepts that name a changed item may be out of date. Read any name from your build in the Mod Studio's API tab.",
          'To refresh the community data in a modsmith checkout, run node scripts/crawl.ts, rebuild the API manifest if the build changed, then run npm run capabilities.',
          `(Asked modsmith's server as ${server}.)`,
        ].join('\n'),
      }
    } catch (error) {
      return { text: `Could not compare the API: ${messageOf(error)}` }
    }
  })
}
