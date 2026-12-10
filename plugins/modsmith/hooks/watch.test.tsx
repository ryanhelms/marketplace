import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { DEBOUNCE_MS } from './watch'
import { engine } from './testkit'

const MOD = '/work/my-mod'

/** The engine beneath: a mod at MOD, any other path missing, every tool call answered by RESULT. */
function setup(on: On, answer: unknown = { result: { filePath: 'x', ok: true } }) {
  const calls = engine(on)
  const clock = mock.clock(on)
  mock.store(on)
  const ids: string[] = []
  on('fs.stat', (_, e) =>
    e.path === `${MOD}/.claude-plugin/plugin.json`
      ? { value: { kind: 'file' as const, size: 10, mtimeMs: 0, isLink: false } }
      : { deny: `stat ${e.path} failed: ENOENT` },
  )
  on('tool.call', (_, e) => {
    ids.push(e.tool_use_id)
    return answer as never
  })
  return { calls, clock, ids }
}

const edit = (file_path: string) => ({ tool: 'Edit', file_path, old_string: 'a', new_string: 'b', replace_all: false }) as never

test('an edit of a mod hooks file is checked once the edits stop; the result is untouched', async ($, on) => {
  const answer = { result: { filePath: `${MOD}/hooks/register.tsx`, ok: true } }
  const { calls, clock, ids } = setup(on, answer)

  const ran = await $.tool.call(edit(`${MOD}/hooks/register.tsx`))
  expect(ran).toEqual(answer)
  expect(calls).toEqual([])

  // Two more edits before the wait ends: one check, for the last.
  await clock.advance(DEBOUNCE_MS / 2)
  await $.tool.call(edit(`${MOD}/hooks/pane.tsx`))
  await $.tool.call({ tool: 'Write', file_path: `${MOD}/hooks/watch.ts`, content: '' } as never)
  await clock.advance(DEBOUNCE_MS)
  await clock.settle()

  expect(calls.map(c => [c.tool, c.args])).toEqual([['validate_mod', { directory: MOD }]])

  // The last edit's row carries the result; the rest stay as they were.
  const last = ids.at(-1) ?? ''
  for (const surface of ['terminal', 'desktop'] as const) {
    const row = await $.ui.mount({
      plugin: 'modsmith',
      surface,
      component: 'ToolUse',
      requestId: last,
      props: { tool_use_id: last, tool: 'Write', input: {}, isRunning: false, isErrored: false, isInterrupted: false },
    })
    expect(await row.find({ type: 'Text', text: 'modsmith ✓: Validate passed, tests passed' })).toBeDefined()
    await row.unmount()

    const first = ids[0] ?? ''
    const quiet = await $.ui.mount({
      plugin: 'modsmith',
      surface,
      component: 'ToolUse',
      requestId: first,
      props: { tool_use_id: first, tool: 'Edit', input: {}, isRunning: false, isErrored: false, isInterrupted: false },
    })
    expect(await quiet.find({ type: 'Text', text: /modsmith/ })).toBeUndefined()
    await quiet.unmount()
  }
})

test('other files, other folders, refused calls and other tools are never checked', async ($, on) => {
  const { calls, clock } = setup(on)

  await $.tool.call(edit(`${MOD}/README.md`))
  await $.tool.call(edit(`${MOD}/hooks/hooks.json`))
  await $.tool.call(edit(`${MOD}/types/index.d.ts`))
  await $.tool.call(edit(`${MOD}/.claude-plugin/types/claude-code/index.d.ts`))
  await $.tool.call(edit('/work/web-app/src/hooks/useCart.ts'))
  await $.tool.call({ tool: 'Bash', command: `touch ${MOD}/hooks/register.tsx` } as never)
  await $.tool.call({ tool: 'Read', file_path: `${MOD}/hooks/register.tsx` } as never)
  await clock.advance(DEBOUNCE_MS * 2)
  await clock.settle()

  expect(calls).toEqual([])
})

test('a refused edit is passed on as refused, and not checked', async ($, on) => {
  const { calls, clock } = setup(on, { deny: 'not allowed here' })

  const ran = await $.tool.call(edit(`${MOD}/hooks/register.tsx`))
  expect(ran).toEqual({ deny: 'not allowed here' })
  await clock.advance(DEBOUNCE_MS * 2)
  await clock.settle()

  expect(calls).toEqual([])
})
