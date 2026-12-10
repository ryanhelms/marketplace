import { type Engine, expect, mock, test } from 'claude-code/testing'

import { ANSWERS, SERVER, engine, text } from './testkit'

const run = ($: Engine, command: string, args = '') => $.command.run({ command, args } as never)

test('the four commands register at the session start', async ($, on) => {
  const names: string[] = []
  on('command.register', (_, e) => {
    names.push(e.name)
    return { value: { command: e.name } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  expect(names).toEqual(['mods', 'mod-new', 'mod-idea', 'mod-kb-refresh'])
  expect(names.some(n => n.startsWith('claude'))).toBe(false)
})

test('/mods searches with the query and opens the pane', async ($, on) => {
  const calls = engine(on)
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  const ran = await run($, 'mods', '  hooks ')
  expect(ran.text).toBe(`Found 1 mod for "hooks". They are in the Mod Studio's Search tab.`)
  expect(calls).toEqual([{ server: SERVER, tool: 'search_mods', args: { query: 'hooks' } }])
})

test('/mod-idea saves the idea to the store', async ($, on) => {
  engine(on)
  mock.clock(on)
  // The store beneath, kept here so the test can read what the mod wrote.
  const store = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  expect((await run($, 'mod-idea')).text).toBe('Write the idea after the command: /mod-idea <idea>')
  expect(store.has('ideas')).toBe(false)
  expect((await run($, 'mod-idea', 'Draw a card under each Bash row')).text).toBe(
    "Saved the idea. You have 1 in the Mod Studio's Ideas tab.",
  )
  expect((await run($, 'mod-idea', 'Count tool calls in the status line')).text).toBe(
    "Saved the idea. You have 2 in the Mod Studio's Ideas tab.",
  )
  expect(store.get('ideas')).toEqual([
    { id: expect.any(String), text: 'Draw a card under each Bash row', from: null, at: expect.any(Number) },
    { id: expect.any(String), text: 'Count tool calls in the status line', from: null, at: expect.any(Number) },
  ])
})

test('/mod-new without a folder explains; with one it starts and checks the mod', async ($, on) => {
  const calls = engine(on)
  mock.clock(on)
  mock.store(on)
  mock.env(on, { USER: 'tester' })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  expect((await run($, 'mod-new')).text).toMatch(/^To start a mod, give a folder and a name:/)
  expect(calls).toEqual([])

  const ran = await run($, 'mod-new', '/work/focus-timer focus-timer pane')
  expect(ran.text).toMatch(/^Wrote the pane mod "focus-timer" in \/work\/focus-timer/)
  expect(ran.text).toMatch(/First check: passed\./)
  expect(calls.map(c => c.tool)).toEqual(['scaffold_mod', 'validate_mod'])
  expect(calls[0]?.args).toEqual({
    directory: '/work/focus-timer',
    name: 'focus-timer',
    kind: 'pane',
    description: 'focus-timer: a Claude Code mod.',
    author: 'tester',
  })
  expect(calls[1]?.args).toEqual({ directory: '/work/focus-timer' })
})

test('/mod-kb-refresh reports drift and names the server it asked', async ($, on) => {
  const calls = engine(on)
  mock.clock(on)
  mock.store(on)
  const shown: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    shown.push(e.text)
    return { value: undefined }
  })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  const ran = await run($, 'mod-kb-refresh')
  expect(ran.text).toMatch(/Drift: 1 added, 0 removed\./)
  expect(ran.text).toMatch(/node scripts\/crawl\.ts/)
  expect(ran.text).toMatch(/\(Asked modsmith's server as plugin:modsmith:modsmith\.\)/)
  expect(calls.map(c => c.tool)).toEqual(['api_drift', 'github_status', 'api_drift'])
  expect(shown.at(-1)).toBe('modsmith · GitHub @octo · API changed: 1 new, 0 gone (/mod-kb-refresh)')
})

test('a server answer that keeps structuredContent reads the same', async ($, on) => {
  const data = { kind: 'drift', build: '2.1.341', knowledgeBuild: '2.1.341', path: '/x', added: [], removed: [] }
  engine(on, { ...ANSWERS, api_drift: () => text('summary the server wrote', data) })
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })

  const ran = await run($, 'mod-kb-refresh')
  expect(ran.text).toMatch(/^modsmith's knowledge: 2\.1\.341 · installed: 2\.1\.341\nNo drift/)
  expect(ran.text).toMatch(/Nothing to refresh in the API knowledge\./)
})
