// The Mod Studio pane and the check line under a mod edit's tool row. Render
// hooks only read $.state; every fetch happens in a press, a submit or a
// command. Each tab draws inside its own try, so a tab that fails shows its
// error and the rest of the pane still draws.
import type { On } from 'claude-code'

import type { StudioTab } from '../types'
import { lookupApi, openMod, readStudio, removeIdea, runBuild, runSearch, saveIdea, setBuildFolder, showTab } from './actions'
import { clip, messageOf } from './client'
import { PANE } from './state'

/** The checks drawn under tool rows: one member per tool_use_id. */
const CHECKS = { plugin: 'modsmith', key: 'checks' } as const

const TABS: readonly { id: StudioTab; label: string }[] = [
  { id: 'search', label: 'Search' },
  { id: 'mod', label: 'Mod' },
  { id: 'ideas', label: 'Ideas' },
  { id: 'build', label: 'Build' },
  { id: 'api', label: 'API' },
]

export function drawStudio(on: On): void {
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const width = Math.max(20, (e.props.bodyColumns ?? 60) - 2)
    const line = (text: string): string => clip(text, width)
    const studio = await readStudio($)
    const current = studio.tab

    const tabBar = (
      <Box flexDirection="row" gap={1}>
        {TABS.map(t => (
          <Button
            key={`tab-${t.id}`}
            label={t.label}
            variant={t.id === current ? 'primary' : 'secondary'}
            onPress={() => showTab($, t.id)}
          />
        ))}
      </Box>
    )

    const searchTab = async () => {
      const s = studio.search
      return (
        <Box flexDirection="column">
          <Input key="query" label="Search claudemod.com" placeholder="What should the mod do?" value={s.query} onSubmit={q => runSearch($, q)} />
          {s.status === 'idle' && <Text dimColor>Type words and press Enter to search for mods.</Text>}
          {s.status === 'loading' && <Text dimColor>Searching for "{s.query}"…</Text>}
          {s.status === 'error' && <Text>Search failed: {line(s.error ?? 'unknown error')}</Text>}
          {s.status === 'done' && s.rows.length === 0 && <Text dimColor>{line(s.notice ?? 'No mods found.')}</Text>}
          {s.rows.slice(0, 24).map(r => (
            <Button key={`open-${r.slug}`} plain label={line(`${r.name}${r.stars === null ? '' : ` ★${r.stars}`} — ${r.summary}`)} onPress={() => openMod($, r.slug)} />
          ))}
        </Box>
      )
    }

    const modTab = async () => {
      const m = studio.mod
      if (m.status === 'idle') return <Text dimColor>Open a mod from the Search tab to see it here.</Text>
      if (m.status === 'loading') return <Text dimColor>Loading {m.slug}…</Text>
      if (m.status === 'error') return <Text>Could not load {m.slug}: {line(m.error ?? 'unknown error')}</Text>
      return (
        <Box flexDirection="column">
          <Text bold>{line(m.name)}</Text>
          {m.description !== '' && <Text>{clip(m.description, width * 4)}</Text>}
          {m.text !== '' && <Text>{clip(m.text, width * 8)}</Text>}
          {m.url !== '' && <Text dimColor>{line(m.url)}</Text>}
          <Text dimColor>
            {line(`License: ${m.license ?? 'none stated'}${m.stars === null ? '' : ` · ★ ${m.stars}`}`)}
          </Text>
          {m.access.length > 0 && <Text dimColor>{line(`Access: ${m.access.join(', ')}`)}</Text>}
          {m.installCommands.length > 0 && <Text>To install:</Text>}
          {m.installCommands.map(c => (
            <Text mono>{c}</Text>
          ))}
          <Button
            key="idea-from-mod"
            label="Save as an idea"
            onPress={() => saveIdea($, `${m.name} (${m.slug})${m.description ? `: ${clip(m.description, 200)}` : ''}`, m.slug)}
          />
        </Box>
      )
    }

    const ideasTab = async () => {
      const list = studio.ideas
      return (
        <Box flexDirection="column">
          <Input key="idea" label="New idea" placeholder="A technique to try" onSubmit={t => saveIdea($, t)} />
          {list.length === 0 && <Text dimColor>No ideas saved yet. Add one here, with /mod-idea, or from the Mod tab.</Text>}
          {list.map(i => (
            <Box key={`idea-${i.id}`} flexDirection="row" gap={1}>
              <Button key={`remove-${i.id}`} label="Remove" onPress={() => removeIdea($, i.id)} />
              <Text>{line(`${i.text}${i.from ? ` (from ${i.from})` : ''}`)}</Text>
            </Box>
          ))}
        </Box>
      )
    }

    const buildTab = async () => {
      const b = studio.build
      const words = { idle: 'Not checked yet.', running: 'Checking…', passed: 'Passed.', failed: 'Failed.', error: 'Could not check.' }[b.status]
      return (
        <Box flexDirection="column">
          <Input key="folder" label="Mod folder" placeholder="/absolute/path/to/your-mod" value={b.folder ?? ''} onSubmit={f => setBuildFolder($, f)} />
          {b.folder === null ? (
            <Text dimColor>Set the folder of the mod you are building, or start one with /mod-new.</Text>
          ) : (
            <Box flexDirection="column">
              <Text>{line(`${b.folder}: ${words}`)}</Text>
              {b.status !== 'running' && <Button key="validate" label="Check now" onPress={() => runBuild($, b.folder ?? '')} />}
              {b.text
                .split('\n')
                .filter(l => l.trim() !== '')
                .slice(0, 30)
                .map(l => (
                  <Text dimColor>{line(l)}</Text>
                ))}
            </Box>
          )}
        </Box>
      )
    }

    const apiTab = async () => {
      const a = studio.api
      return (
        <Box flexDirection="column">
          <Input key="api" label="Look up" placeholder="$.ui, $.mcp.call, tool.call or a type" value={a.query} onSubmit={q => lookupApi($, q)} />
          {a.status === 'idle' && <Text dimColor>Name a $ noun, method, event or type to read it from your installed Claude Code.</Text>}
          {a.status === 'loading' && <Text dimColor>Looking up {a.query}…</Text>}
          {a.status === 'error' && <Text>Lookup failed: {clip(a.error ?? 'unknown error', width * 3)}</Text>}
          {a.status === 'done' && (
            <Box flexDirection="column">
              <Text bold>{line(`${a.name}${a.kind ? ` (${a.kind})` : ''}`)}</Text>
              <Text dimColor>{line(`T1 · engine types · ${a.build ?? 'unknown build'}`)}</Text>
              {a.declaration !== '' && <Text mono>{clip(a.declaration, width * 6)}</Text>}
              {a.doc !== '' && <Text>{clip(a.doc, width * 8)}</Text>}
              {a.text !== '' && <Text>{clip(a.text, width * 8)}</Text>}
              {a.methods.length > 0 && <Text bold>Methods</Text>}
              {a.methods.slice(0, 40).map(m => (
                <Text>{line(`${m.name}${m.isNew ? ' (new)' : ''}${m.doc ? ` — ${m.doc.split(/(?<=\.)\s/)[0] ?? ''}` : ''}`)}</Text>
              ))}
            </Box>
          )}
        </Box>
      )
    }

    const bodies = { search: searchTab, mod: modTab, ideas: ideasTab, build: buildTab, api: apiTab }
    let body
    try {
      body = await bodies[current]()
    } catch (error) {
      body = <Text>This tab could not be drawn: {line(messageOf(error))}</Text>
    }

    return (
      <Box flexDirection="column" gap={1}>
        {tabBar}
        {body}
      </Box>
    )
  }).catch(($, e) => {
    // The tree failed where it is drawn (a surface refused it): one plain line.
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box>
        <Text>The Mod Studio could not draw this tab here. Run /mods to go back to the Search tab.</Text>
      </Box>
    )
  })

  // The check line under an edit of a mod's hooks file; the row itself is kept.
  on('ui.render', { component: 'ToolUse', props: { tool: /^(Edit|Write|MultiEdit)$/ } }, async ($, e, next) => {
    const { value: check } = await $.state.get({ ...CHECKS, id: e.props.tool_use_id })
    if (!check) return next(e)
    const row = await next(e)
    const { Box, Text } = $.ui.resolve(e)
    const words = { waiting: 'modsmith', running: 'modsmith', passed: 'modsmith ✓', failed: 'modsmith ✗', error: 'modsmith' }[check.status]
    return (
      <Box flexDirection="column">
        {row}
        <Text dimColor={check.status !== 'failed'}>{`${words}: ${check.line}`}</Text>
      </Box>
    )
  })
}
