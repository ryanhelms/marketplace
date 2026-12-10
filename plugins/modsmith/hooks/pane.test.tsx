import { expect, mock, test } from 'claude-code/testing'

import { ANSWERS, PANE_PROPS, engine, text } from './testkit'

const PANE = { plugin: 'modsmith', component: 'Pane', requestId: 'mod-studio', props: PANE_PROPS } as const

test('each tab draws its data, on the terminal and the desktop', async ($, on) => {
  engine(on)
  mock.clock(on)
  mock.store(on, {
    ideas: [{ id: 'i1', text: 'Use a band for the summary', from: null, at: 1 }],
    'build-folder': '/work/my-mod',
  })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'mods', args: 'hooks' } as never)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'tab-search' })

    // Search: the results, each a button that opens the mod.
    expect((await ui.find({ key: 'open-tool-calls' }))?.text).toMatch(/Tool Calls ★12 — Lists the tool calls/)

    // Mod: the detail and how to install it.
    await ui.press({ key: 'open-tool-calls' })
    expect(await ui.find({ type: 'Text', text: /License: MIT · ★ 12/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '/plugin install tool-calls --marketplace acme/tool-calls' })).toBeDefined()

    // Ideas: what the store held.
    await ui.press({ key: 'tab-ideas' })
    expect(await ui.find({ type: 'Text', text: /Use a band for the summary/ })).toBeDefined()

    // Build: the remembered folder, then a check.
    await ui.press({ key: 'tab-build' })
    expect(await ui.find({ type: 'Text', text: /\/work\/my-mod: (Not checked yet|Passed)\./ })).toBeDefined()
    await ui.press({ key: 'validate' })
    expect(await ui.find({ type: 'Text', text: '/work/my-mod: Passed.' })).toBeDefined()

    // API: a noun with its methods, tagged T1 with the build.
    await ui.press({ key: 'tab-api' })
    await ui.input({ key: 'api', text: '$.mcp' })
    expect(await ui.find({ type: 'Text', text: 'T1 · engine types · 2.1.341' })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /\$\.mcp\.connect \(new\) — Connects a server\./ })).toBeDefined()

    await ui.unmount()
  }
})

test('saving an idea from the Mod tab adds it to the Ideas tab', async ($, on) => {
  engine(on)
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'mods', args: 'hooks' } as never)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'open-tool-calls' })
  await ui.press({ key: 'idea-from-mod' })
  await ui.press({ key: 'tab-ideas' })
  expect(await ui.find({ type: 'Text', text: /Tool Calls \(tool-calls\).*\(from tool-calls\)/ })).toBeDefined()

  const first = await ui.findAll({ type: 'Button', text: 'Remove' })
  expect(first.length).toBe(1)
  await ui.press({ key: first[0]?.key ?? '' })
  expect(await ui.find({ type: 'Text', text: /No ideas saved yet/ })).toBeDefined()
  await ui.unmount()
})

test('a tab whose request fails shows the error, and the pane still draws', async ($, on) => {
  engine(on, { ...ANSWERS, search_mods: () => text('claudemod.com did not answer.', undefined, true) })
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  const ran = await $.command.run({ command: 'mods', args: 'hooks' } as never)
  expect(ran.text).toBe('Search failed: claudemod.com did not answer.')

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: 'Search failed: claudemod.com did not answer.' })).toBeDefined()
    expect(await ui.find({ key: 'tab-api' })).toBeDefined()
    await ui.unmount()
  }
})

test('without the server, a tab says why', async ($, on) => {
  engine(on, ANSWERS, 'The server did not start.')
  mock.clock(on)
  mock.store(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'tab-api' })
  await ui.input({ key: 'api', text: 'tool.call' })
  expect(
    await ui.find({ type: 'Text', text: /Lookup failed: The modsmith server is not available: The server did not start\./ }),
  ).toBeDefined()
  await ui.unmount()
})
