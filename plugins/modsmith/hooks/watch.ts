// After Claude edits a file in a mod's hooks/ folder, check that mod with
// validate_mod and show the result under the edit's tool row. The hook only
// observes: it awaits next(e) first, returns what next answered unchanged,
// and never answers an approval. The check runs on a timer, outside the
// tool call, so the call never waits for it, and repeated edits to one mod
// within DEBOUNCE_MS make one check.
import type { On, Timer } from 'claude-code'

import type { StudioCheck } from '../types'
import { runBuild, summarizeCheck } from './actions'
import type { Dollar } from './client'

/** The checks drawn under tool rows: one member per tool_use_id. */
const CHECKS = { plugin: 'modsmith', key: 'checks' } as const

export const DEBOUNCE_MS = 2_000

/** A file in a mod's hooks/ folder: the folder above hooks/, or null. */
export function modFolderOf(path: string): string | null {
  if (path.includes('/.claude-plugin/') || path.includes('/node_modules/')) return null
  const m = /^(.+)\/hooks\/[^/]+\.(?:ts|tsx|mts|cts)$/.exec(path)
  if (!m || /\.d\.[cm]?ts$/.test(path)) return null
  return m[1] ?? null
}

/** Whether the folder holds a plugin manifest; anything else is not a mod. */
async function isMod($: Dollar, folder: string): Promise<boolean> {
  try {
    await $.fs.stat(`${folder}/.claude-plugin/plugin.json`)
    return true
  } catch {
    return false
  }
}

async function setCheck($: Dollar, id: string, check: StudioCheck | null): Promise<void> {
  await $.state.set({ ...CHECKS, id }, check)
}

type Pending = { timer: Timer; id: string }

// Per mod folder: the timer waiting to check it, whether a check runs now,
// and the edit to check again once that one ends. A reload starts them over.
const pending = new Map<string, Pending>()
const running = new Set<string>()
const again = new Map<string, string>()

async function check($: Dollar, folder: string, id: string): Promise<void> {
  if (running.has(folder)) {
    again.set(folder, id)
    return
  }
  running.add(folder)
  try {
    await setCheck($, id, { status: 'running', folder, line: 'Checking this mod…' })
    const result = await runBuild($, folder)
    const s =
      result.status === 'error'
        ? { status: 'error' as const, line: result.text.slice(0, 160) }
        : summarizeCheck(result.text, result.status === 'failed')
    await setCheck($, id, { status: s.status, folder, line: s.line })
  } catch {
    await setCheck($, id, null).catch(() => undefined)
  } finally {
    running.delete(folder)
    const nextId = again.get(folder)
    if (nextId !== undefined) {
      again.delete(folder)
      schedule($, folder, nextId)
    }
  }
}

function schedule($: Dollar, folder: string, id: string): void {
  const before = pending.get(folder)
  if (before) {
    before.timer.cancel()
    void setCheck($, before.id, null).catch(() => undefined)
  }
  void setCheck($, id, { status: 'waiting', folder, line: 'Will check this mod shortly.' }).catch(() => undefined)
  const timer = $.clock.after(DEBOUNCE_MS, () => {
    pending.delete(folder)
    void check($, folder, id).catch(() => undefined)
  })
  pending.set(folder, { timer, id })
}

/** Schedules a check when the edit was to a mod's hooks file and went through. */
async function observe($: Dollar, path: unknown, id: string): Promise<void> {
  const folder = typeof path === 'string' ? modFolderOf(path) : null
  if (folder && (await isMod($, folder))) schedule($, folder, id)
}

export function watchModEdits(on: On): void {
  on('tool.call', { tool: /^(Edit|Write|MultiEdit)$/ }, async ($, e, next) => {
    const ran = await next(e)
    if (ran.deny === undefined && ran.isError !== true) {
      // Observing only: a failure here never touches the call.
      await observe($, (e as { file_path?: unknown }).file_path, e.tool_use_id).catch(() => undefined)
    }
    return ran
  }).catch(($, e, next) => next(e))
}
