import type { On } from 'claude-code'
import { type Engine, expect, mock, test } from 'claude-code/testing'

import { ANSWERS, engine, text, view } from './testkit'

/** Starts a session, lets the start's timer run, and answers the status lines shown. */
async function statusAfterStart(
  $: Engine,
  on: On,
): Promise<(string | undefined)[]> {
  const clock = mock.clock(on)
  mock.store(on)
  const shown: (string | undefined)[] = []
  on('ui.status', (_, e) => {
    shown.push(e.text)
    return { value: undefined }
  })
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive: true })
  expect(shown).toEqual([])
  await clock.advance(0)
  await clock.settle()
  return shown
}

test('the status line shows the GitHub account and API drift', async ($, on) => {
  engine(on)
  expect(await statusAfterStart($, on)).toEqual(['modsmith · GitHub @octo · API changed: 1 new, 0 gone (/mod-kb-refresh)'])
})

test('signed out, with no drift', async ($, on) => {
  engine(on, {
    ...ANSWERS,
    github_status: () => text('Not signed in to GitHub. Call github_login to sign in.'),
    api_drift: () =>
      view({ kind: 'drift', build: '2.1.341', knowledgeBuild: '2.1.341', path: '/x', added: [], removed: [] }),
  })
  expect(await statusAfterStart($, on)).toEqual(['modsmith · GitHub: not signed in · API up to date'])
})

test('a failing half drops out, and no failure reaches the session', async ($, on) => {
  engine(on, { ...ANSWERS, api_drift: () => text('No live mod types file was found.', undefined, true) })
  expect(await statusAfterStart($, on)).toEqual(['modsmith · GitHub @octo'])
})

test('without the server the line says so plainly', async ($, on) => {
  engine(on, ANSWERS, 'The server did not start.')
  expect(await statusAfterStart($, on)).toEqual(['modsmith · GitHub: unknown'])
})
