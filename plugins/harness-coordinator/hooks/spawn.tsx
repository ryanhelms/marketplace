import { atom, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { coordinatorNote } from '../lib/bus'
import type { Lease, Scope, Snapshot } from '../lib/model'
import {
  NAME_TRIES,
  autoStartScopes,
  bgIdOf,
  briefOf,
  briefProblem,
  firstLine,
  parseSpawnRecord,
  sessionName,
  shownCommand,
  startArgv,
  startedBackgroundId,
  stopCommand,
  spawnHolds,
  spawnUpdate,
  takenNames,
  type SpawnRecord,
  type StartHow,
  type StartRole,
} from '../lib/spawn'
import { spawnPath } from '../lib/state'
import type { Starting } from '../types'
import { invokeSpi } from './spi'
import { problem, readText, type State } from './state'

// Starting sessions: from the board after the person confirms, and a coordinator without asking
// under `coordination.spawn: auto`. It registers no hook: the board and the scan part call in.
//
// Every command is an argv, never a shell string. A session starts in the default permission
// mode: no permission flag is ever passed. Nothing here retries a start that failed.

// The atoms this file reads or writes. An atom is declared in each file that uses it: the engine
// lists a module's state from declarations it can read in the file itself, and refuses an atom
// imported from another file. state.ts lists them all.
const problemsAtom = atom({ plugin: 'harness-coordinator', key: 'problems' } as const, 0)

/** How long a quick look (tmux, git) may take. */
const LOOK_MS = 5000
/** How long a start may take. Both forms return once the session runs. */
const START_MS = 30_000

/** A command's answer, or the reason it could not run. `$.process.run` rejects when the program cannot start. */
async function runIn($: EngineInterface, argv: string[], cwd: string | undefined, timeoutMs: number) {
  try {
    return await $.process.run(argv, { ...(cwd ? { cwd } : {}), timeoutMs })
  } catch (error) {
    return { exitCode: -1, stdout: '', stderr: error instanceof Error ? error.message : String(error) }
  }
}

/** Whether tmux is installed. Asked before each start, never remembered. */
async function hasTmux($: EngineInterface): Promise<boolean> {
  return (await runIn($, ['tmux', '-V'], undefined, LOOK_MS)).exitCode === 0
}

/**
 * The repository a scope's folder is in. The `folder` resolver already rooted the scope at its
 * repository (or at the folder, outside one). Any other: `git rev-parse` in the folder. Outside a
 * repository: undefined, and the name is the folder's own.
 */
async function repoRootOf($: EngineInterface, scope: Scope): Promise<string | undefined> {
  if (scope.via === 'folder') return scope.root
  const found = await runIn($, ['git', 'rev-parse', '--show-toplevel'], scope.root, LOOK_MS)
  const top = found.exitCode === 0 ? found.stdout.trim() : ''
  return top.startsWith('/') ? top : undefined
}

/** Note a failure on the board's "problems" line and in a toast. */
async function failed($: EngineInterface, state: State, where: string, text: string) {
  $.ui.toast(text)
  problem(state, where, text, await $.clock.now())
  await update($, problemsAtom, count => count + 1).catch(() => undefined)
}

/**
 * What a start in `scope` would be: how, its name and its folder. A string says why there can be
 * none. The name is free in the snapshot and, with tmux, among the tmux sessions.
 */
export async function prepareStart($: EngineInterface, scope: Scope, role: StartRole, snapshot: Snapshot | null | undefined): Promise<Starting | string> {
  const folder = scope.root
  if (!folder) return `The scope ${scope.name} has no folder to start a session in.`
  const how: StartHow = (await hasTmux($)) ? 'tmux' : 'background'
  const root = await repoRootOf($, scope)
  const taken = takenNames(snapshot)
  for (let tries = 0; tries < NAME_TRIES; tries++) {
    const name = sessionName(root, folder, taken, role)
    if (!name) break
    // `=` asks for that exact name: tmux would otherwise match a session whose name starts with it.
    if (how === 'tmux' && (await runIn($, ['tmux', 'has-session', '-t', `=${name}`], undefined, LOOK_MS)).exitCode === 0) {
      taken.push(name)
      continue
    }
    return { scope: scope.id, scopeName: scope.name, role, name, folder, how }
  }
  return `No free name was found for a new session in ${scope.name}.`
}

/** The argv a start runs, with the brief and, for a coordinator, the role note. */
function argvOf(starting: Starting, brief: string, note: string): string[] {
  return startArgv(starting.how, starting.name, starting.folder, briefOf(brief, starting.role, note))
}

/**
 * Run the start. tmux is looked for again first: the command the person confirmed is the one
 * that runs, or none. A failure is a toast with the first line of its error, and a problem noted.
 */
async function startSession($: EngineInterface, state: State, starting: Starting, argv: string[]): Promise<{ bgId?: string } | undefined> {
  const where = 'spawn.start'
  const tmuxNow = await hasTmux($)
  if (starting.how === 'tmux' && !tmuxNow) {
    await failed($, state, where, `Did not start ${starting.name}: tmux is not installed now.`)
    return undefined
  }
  if (starting.how === 'background' && tmuxNow) {
    await failed($, state, where, `Did not start ${starting.name}: tmux is installed now, so the command shown is no longer the one to run. Start it again.`)
    return undefined
  }
  const since = await $.clock.now()
  const ran = await runIn($, argv, starting.folder, START_MS)
  const printed = ran.exitCode === 0 && starting.how === 'background' ? bgIdOf(ran.stdout) : undefined
  // A background start that gave no id, failed or timed out may still run: when `claude --bg`
  // starts the daemon, the daemon keeps the output pipe open and the run times out. Ask
  // `claude agents` for it. The run is not read with `$.process.spawn`: leaving that loop kills
  // the child, and the types do not say the daemon is spared.
  if (starting.how === 'background' && !printed) {
    const spiRes = await invokeSpi(
      $,
      state,
      'agent-invocation@0.1',
      'list-sessions',
      { limit: 200 },
      { requiredFeatures: ['list-sessions'], contractRange: '^0.1.0' },
    ).catch(() => undefined)
    if (spiRes?.ok && Array.isArray(spiRes.result?.sessions)) {
      const found = startedBackgroundId(JSON.stringify(spiRes.result.sessions), starting.name, since)
      if (found) return { bgId: found }
    }
    // Fail-open fallback to `claude agents --json --all` when no `agent-invocation@0.1` provider answered.
    const listed = await runIn($, ['claude', 'agents', '--json', '--all'], starting.folder, LOOK_MS)
    const found = listed.exitCode === 0 ? startedBackgroundId(listed.stdout, starting.name, since) : undefined
    if (found) return { bgId: found }
  }
  if (ran.exitCode !== 0) {
    await failed($, state, where, `Could not start ${starting.name}: ${firstLine(ran.stderr || ran.stdout, `exit code ${ran.exitCode}`)}`)
    return undefined
  }
  return starting.how === 'background' ? { bgId: printed } : {}
}

/**
 * The person wrote the brief in the board's box: show the name, the folder and the exact command,
 * and start only on "Start". True when the box may close: it started, or the person said no.
 */
export async function confirmStart($: EngineInterface, state: State, starting: Starting, brief: string, snapshot: Snapshot | null | undefined): Promise<boolean> {
  const wrong = briefProblem(brief, starting.role)
  if (wrong) {
    $.ui.toast(wrong)
    return false
  }
  const note = starting.role === 'coordinator' && snapshot ? coordinatorNote(snapshot, starting.scope, undefined) : ''
  const argv = argvOf(starting, brief, note)
  const question = [
    `Start this ${starting.role === 'coordinator' ? 'coordinator' : 'session'}?`,
    '',
    `Name: ${starting.name}`,
    `Folder: ${starting.folder}`,
    '',
    starting.how === 'tmux' ? 'Command:' : `Command, run in ${starting.folder}:`,
    shownCommand(argv),
  ].join('\n')
  const chosen = await $.ui.ask(question, ['Start', 'Do not start']).catch(() => 'Do not start')
  if (chosen !== 'Start') {
    $.ui.toast('Nothing was started.')
    return true
  }
  const started = await startSession($, state, starting, argv)
  if (!started) return false
  // A coordinator the person started is recorded too: it takes its scope's role (lib/roles.ts).
  if (starting.role === 'coordinator') {
    const record: SpawnRecord = { scope: starting.scope, at: await $.clock.now(), name: starting.name }
    await recordStart($, state, started.bgId ? { ...record, bgId: started.bgId } : record)
  }
  $.ui.toast(`Started ${starting.name} in ${starting.folder}. To stop it: ${stopCommand(starting.how, starting.name, started.bgId)}`)
  return true
}

/** Keep a started coordinator's record, so its scope's role and the automatic start can find the session. Never throws. */
async function recordStart($: EngineInterface, state: State, record: SpawnRecord, ifVersion?: number): Promise<number | undefined> {
  if (!state.dir) return undefined
  const path = spawnPath(state.dir, record.scope)
  const text = JSON.stringify(record)
  const written = await (ifVersion === undefined ? $.fs.write(path, text) : $.fs.write(path, text, { ifVersion })).catch(() => undefined)
  return written?.isSet ? (written.version ?? undefined) : undefined
}

/**
 * Each started coordinator's record, brought up to date with the snapshot: `seen` once the
 * session is alive in it, `endedAt` when it is first found gone. Run by the scan-lock holder.
 * Returns the latest version and parsed record read per scope so `autoStart` does not re-read them.
 */
async function trackStarts(
  $: EngineInterface,
  state: State,
  snapshot: Snapshot,
  now: number,
): Promise<Map<string, { readonly version: number | undefined; readonly record: SpawnRecord | undefined }>> {
  const checked = new Map<string, { readonly version: number | undefined; readonly record: SpawnRecord | undefined }>()
  const dir = state.dir
  if (!dir) return checked
  for (const scopeId of new Set((snapshot.spawns ?? []).map(item => item.scope))) {
    const path = spawnPath(dir, scopeId)
    const [stat, raw] = await Promise.all([$.fs.stat(path).catch(() => undefined), readText($, path)])
    const version = stat?.version
    const record = version === undefined ? undefined : parseSpawnRecord(raw)
    const next = record && spawnUpdate(record, snapshot, now)
    if (!next) {
      checked.set(scopeId, { version, record })
      continue
    }
    const written = await $.fs.write(path, JSON.stringify(next), { ifVersion: version ?? 0 }).catch(() => undefined)
    checked.set(scopeId, {
      version: written?.isSet ? (written.version ?? version) : version,
      record: written?.isSet ? next : record,
    })
    // Never seen: say so where the person looks, with the way to clear it.
    if (written?.isSet && next.failed && !record.failed) {
      const scope = snapshot.scopes.find(item => item.id === scopeId)?.name ?? scopeId
      await failed($, state, 'spawn.unseen', `${next.name ?? 'The coordinator'} was never seen 10 minutes after it was started for ${scope}. No automatic start goes there until you delete ${path}`)
    }
  }
  return checked
}

/**
 * `coordination.spawn: auto`, run by the session that holds the scan lock after it scanned: a
 * coordinator for each scope that has reached `policy.minSessions` with none, nobody in it
 * waiting on the person, and no start under way. The scope's record in `spawns/` decides the
 * rest (`spawnHolds`): no start while the coordinator started last is alive, whatever its role,
 * and none for 30 minutes after it ended. The record, with the name, is written before the start,
 * on the version read, so one session alone starts it. A failed start marks the record, and
 * no automatic start goes to that scope again until the person removes it. The brief is the role
 * note alone.
 * `snapshot`: with each session's own latest state laid over it.
 */
export async function autoStart($: EngineInterface, state: State, snapshot: Snapshot, leases: Lease[], nowArg?: number) {
  const dir = state.dir
  if (!dir) return
  const now = nowArg ?? (await $.clock.now())
  const checked = await trackStarts($, state, snapshot, now)
  if (state.settings.coordination.spawn !== 'auto') return
  const inFlight = (state.spawn ??= { inFlight: new Set() }).inFlight
  for (const scope of autoStartScopes(snapshot, leases, inFlight)) {
    inFlight.add(scope.id)
    try {
      const path = spawnPath(dir, scope.id)
      const prior = checked.get(scope.id)
      const version = prior ? prior.version : (await $.fs.stat(path).catch(() => undefined))?.version
      const existing = prior ? prior.record : version === undefined ? undefined : parseSpawnRecord(await readText($, path))
      if (version !== undefined && spawnHolds(existing, snapshot, now)) continue
      const starting = await prepareStart($, scope, 'coordinator', snapshot)
      const record: SpawnRecord = typeof starting === 'string' ? { scope: scope.id, at: now, failed: true } : { scope: scope.id, at: now, name: starting.name }
      const written = await recordStart($, state, record, version ?? 0)
      if (written === undefined) continue
      if (typeof starting === 'string') {
        await failed($, state, 'spawn.auto', starting)
        continue
      }
      const argv = argvOf(starting, '', coordinatorNote(snapshot, scope.id, undefined))
      const started = await startSession($, state, starting, argv)
      // A failure marks the record: nothing retries on its own.
      if (!started) {
        await recordStart($, state, { ...record, failed: true }, written)
        continue
      }
      if (started.bgId) await recordStart($, state, { ...record, bgId: started.bgId }, written)
      const text = `Started coordinator ${starting.name} in ${starting.folder}, as coordination.spawn is auto. To stop it: ${stopCommand(starting.how, starting.name, started.bgId)}`
      $.ui.toast(text)
      if (state.settings.notify) await $.ui.notify(text, { title: 'harness-coordinator', key: `spawn:${scope.id}` }).catch(() => undefined)
    } catch (error) {
      await failed($, state, 'spawn.auto', `Could not start a coordinator for ${scope.name}: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      inFlight.delete(scope.id)
    }
  }
}
