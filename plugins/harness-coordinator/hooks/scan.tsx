import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { pickBusId, presenceMatchesFile, type Presence } from '../lib/bus'
import { ownModelOf } from '../lib/provider' // provider part
import { mergeSettings, parseRaw, rawFromOptions, repoConfigPaths, type Source } from '../lib/config'
import {
  TMUX_FORMAT,
  classifyTail,
  findProcessAgents,
  harnessesFromDiscovery,
  paneOf,
  parseClaudeAgents,
  parsePs,
  parseSpiSessions,
  parseTmuxPanes,
  stateOfOwn,
  type AgentSession,
} from '../lib/discover'
import { ancestors, repoRootOf, resolveScope, type FolderFacts } from '../lib/hierarchy'
import { decideScan, nextDelay, parseLock, release as releasedLock } from '../lib/lock'
import type { Decline, Lease, PresenceEntry, Snapshot, Spawned } from '../lib/model'
import { dedupe, isWaitKey, needLine, nextEvents, noticeSound, toTell, toWithdraw } from '../lib/notify'
import { DECLINE_MS, assign, decide, leaseFor, mayRemoveLease, renewal, withLease, type Decision } from '../lib/roles'
import {
  advance,
  carryOver,
  declineDir,
  declinePath,
  foldStatus,
  isCurrent,
  keyFileName,
  leasePath,
  lockPath,
  mayOverwrite,
  noticesBetween,
  overlayStatus,
  parseLease,
  parseSnapshot,
  presenceDir,
  prunable,
  registryDir,
  spawnDir,
  snapshotPath,
  stateDir,
  statusDir,
  statusPath,
  usableSnapshot,
  withShared,
  type Found,
  type ScanFailures,
  type StateFile,
} from '../lib/state'
import { terminalOf } from '../lib/terminal'
import { cleanDecline, cleanPresence, cleanSpawned, cleanStatus, isJsonList, parseJson, type OwnStatus } from '../lib/validate'
import { statusLine } from '../lib/views'
import { offerDispatch } from './bus'
import { autoStart } from './spawn'
import { hasCachedNoSpiProvider, invokeSpi } from './spi'
import { BUS_FIRST, LEASES_TAG, PANE, SNAPSHOT_TAG, readText, run, type On, type ScanRounds, type State } from './state'

// Scanning: the settings, one round (`tick`), who scans (the scan lock), the
// leases and this session's role, its presence and status files, the notices
// and the status line. It registers one hook, `session.state`; the entry and
// the other parts call in for the rest.
//
// Who does what, each round:
//
//   the one session that holds the scan lock   every other session
//   runs the three commands                    reads the lock and the snapshot
//   reads every lease, presence, status and    reads its own scope's lease file,
//   "not now" file once, and removes the       and only when it coordinates or
//   dead ones                                  is about to
//   writes all of it into the snapshot         takes all of it from the snapshot
//
// A session on an older version of the plugin knows no lock. It scans when the
// snapshot looks old to it, and never writes over a newer version's file while
// that file is being written. So with one session on this version running, the
// older ones read its snapshot and do not scan.

const MAX_SCREEN_READS = 12
const SCREEN_LINES = 30

const FACTS_TTL_MS = 10 * 60 * 1000

/** A round is never set sooner than this, whatever the lock says. */
const MIN_ROUND_MS = 1000
/** While the board is on screen, the sessions' own status files are read this often. */
const BOARD_MS = 5000
/** A session that woke before the scanner's new snapshot was on file looks again this soon. */
const SOON_MS = 2000
/** A presence file whose content has not changed is still written again this often: it proves the session runs. */
const PRESENCE_REFRESH_MS = 5 * 60_000
/** The most files read from one folder of the state folder in one scan. */
const MAX_FILES = 500

// The atoms this file reads or writes. An atom is declared in each file that uses it: the engine
// lists a module's state from declarations it can read in the file itself, and refuses an atom
// imported from another file. state.ts lists them all, and holds the tags and the first values
// that are more than a literal, so the copies cannot differ in those.
const snapshotAtom = atom({ plugin: 'harness-coordinator', key: 'snapshot' } as const, null, SNAPSHOT_TAG)
const leasesAtom = atom({ plugin: 'harness-coordinator', key: 'leases' } as const, [], LEASES_TAG)
const busAtom = atom({ plugin: 'harness-coordinator', key: 'bus' } as const, BUS_FIRST)
const offerAtom = atom({ plugin: 'harness-coordinator', key: 'offer' } as const, null)
const declinedAtom = atom({ plugin: 'harness-coordinator', key: 'declined' } as const, [])

/** What the scan part keeps between rounds, made on first use. */
function roundsOf(state: State): ScanRounds {
  // The jitter only spreads the sessions' timers apart; any source of spread will do.
  state.rounds ??= { jitter: Math.random(), generation: 0, dueAt: 0, told: [], presenceAt: 0, statuses: new Map(), shownMark: '', declines: [], absent: {} }
  return state.rounds
}

export async function loadSettings($: EngineInterface, state: State) {
  const layers = []
  // Which file each layer came from: only the person's own may set what runs a program or drops a confirmation.
  const sources: Source[] = []
  // The install screen's settings first: the person's own files refine them.
  layers.push(rawFromOptions(state.options))
  sources.push('user')
  const home = await $.env.get('HOME')
  state.dir = stateDir(home, await $.env.get('XDG_STATE_HOME').catch(() => undefined))
  if (home) {
    const text = await readText($, `${home}/.config/harness-coordinator/config.json`)
    if (text) {
      layers.push(parseRaw(text))
      sources.push('user')
    }
  }
  for (const path of repoConfigPaths(state.cwd)) {
    const text = await readText($, path)
    if (text) {
      layers.push(parseRaw(text))
      sources.push('repo')
      break
    }
  }
  state.settings = mergeSettings(layers, sources)
}

/** What the file system says about a session folder: its repository and its repo file. Cached. */
async function factsOf($: EngineInterface, state: State, cwd: string, now: number): Promise<FolderFacts> {
  const hit = state.facts.get(cwd)
  if (hit && now - hit.at < FACTS_TTL_MS) return hit.facts
  const facts: FolderFacts = {}
  for (const dir of ancestors(cwd)) {
    if (!facts.config) {
      const text = await readText($, `${dir}/.harness-coordinator.json`)
      if (text) facts.config = { dir, raw: parseRaw(text) }
    }
    if (!facts.repoRoot) {
      const git = await $.fs.stat(`${dir}/.git`).catch(() => undefined)
      if (git?.kind === 'dir') facts.repoRoot = repoRootOf(dir, 'dir')
      else if (git?.kind === 'file') facts.repoRoot = repoRootOf(dir, 'file', (await readText($, `${dir}/.git`)) ?? '')
    }
    if (facts.config && facts.repoRoot) break
  }
  state.facts.set(cwd, { at: now, facts })
  return facts
}

/** A process list taken this long ago or less is used again rather than asked for anew. */
const PS_REUSE_MS = 2000

/**
 * The process list (`ps`). One taken in the last `PS_REUSE_MS` is used again:
 * a look that found the board out of date and the scan it starts, or two
 * "scan now" presses in a row, ask `ps` once. A failed answer is not kept.
 */
export async function processList($: EngineInterface, state: State, now?: number) {
  const rounds = roundsOf(state)
  const at = now ?? (await $.clock.now())
  const kept = rounds.ps
  if (kept && at >= kept.at && at - kept.at <= PS_REUSE_MS) return kept.result
  const result = await run($, ['ps', '-axo', 'pid=,ppid=,tty=,args='])
  rounds.ps = result && result.exitCode === 0 ? { at, result } : undefined
  return result
}

async function scanPrimarySessions($: EngineInterface, state: State, now: number) {
  if (!hasCachedNoSpiProvider(state, 'agent-invocation@0.1', now)) {
    const invocationRes = await invokeSpi(
      $,
      state,
      'agent-invocation@0.1',
      'list-sessions',
      { limit: 200 },
      { requiredFeatures: ['list-sessions'], contractRange: '^0.1.0', now },
    ).catch(() => undefined)
    const spiSessions = invocationRes?.ok && Array.isArray(invocationRes.result?.sessions) ? parseSpiSessions(invocationRes.result.sessions) : undefined
    if (spiSessions !== undefined) return { spiSessions, agents: undefined }
  }
  // Fail-open fallback to `claude agents --json` when no `agent-invocation@0.1` provider answered.
  return { spiSessions: undefined, agents: await run($, ['claude', 'agents', '--json']) }
}

export async function scan($: EngineInterface, state: State, now: number): Promise<{ found: Found[]; failed: ScanFailures }> {
  const scopeRoot = state.cwd || null
  const primary = scanPrimarySessions($, state, now)
  const tmuxRun = run($, ['tmux', 'list-panes', '-a', '-F', TMUX_FORMAT])
  const psRun = processList($, state, now)
  const [discoveryRes, { spiSessions, agents }, tmux, ps] = hasCachedNoSpiProvider(state, 'harness-discovery@1', now)
    ? [undefined, ...(await Promise.all([primary, tmuxRun, psRun]))]
    : await Promise.all([
        invokeSpi($, state, 'harness-discovery@1', 'detect', { scope: 'project', repoRoot: scopeRoot }, { requiredFeatures: ['detect'], contractRange: '^1.0.0', now }).catch(() => undefined),
        primary,
        tmuxRun,
        psRun,
      ])
  const discoveredHarnesses = discoveryRes?.ok ? harnessesFromDiscovery(discoveryRes.result) : []

  const panes = tmux && tmux.exitCode === 0 ? parseTmuxPanes(tmux.stdout) : []
  const rows = ps && ps.exitCode === 0 ? parsePs(ps.stdout) : []
  const byPid = new Map(rows.map(row => [row.pid, row]))

  const primarySessions = spiSessions ?? (agents && agents.exitCode === 0 ? parseClaudeAgents(agents.stdout) : [])
  const seenKeys = new Set(primarySessions.map(item => item.key))
  const processSessions = findProcessAgents(rows, state.settings, discoveredHarnesses).filter(item => !seenKeys.has(item.key))
  const sessions: AgentSession[] = [...primarySessions, ...processSessions]
  const out: Found[] = []
  let reads = 0
  for (const session of sessions) {
    const pane = session.pid ? paneOf(session.pid, byPid, panes) : undefined
    // Outside tmux, the terminal program that shows the session is what can be read or raised.
    // A background session has no terminal of its own: it is reached with `claude attach`.
    const outside = pane || !session.pid || session.background ? {} : terminalOf(session.pid, byPid)
    const next: AgentSession = { ...session, ...outside, pane, cwd: session.cwd || pane?.path || '' }
    if (state.settings.ignore.some(pattern => pattern.test(`${next.name} ${next.cwd}`))) continue
    let screen: string | undefined
    // Claude reports its own state; any other agent is read from its screen.
    if (next.source === 'process' && pane && reads < MAX_SCREEN_READS) {
      reads++
      const shot = await run($, ['tmux', 'capture-pane', '-p', '-J', '-t', pane.paneId, '-S', `-${SCREEN_LINES}`])
      if (shot && shot.exitCode === 0) {
        screen = shot.stdout
        const read = classifyTail(screen, state.settings)
        next.state = read.state
        next.detail = read.detail
        next.name = pane.session
      }
    }
    const scope = next.cwd ? resolveScope(next, await factsOf($, state, next.cwd, now), state.settings) : undefined
    out.push({ session: next, screen, scope })
  }
  // A command that failed says nothing about who runs: its sessions are carried over, not dropped.
  const failed: ScanFailures = {
    claude: spiSessions === undefined && (!agents || agents.exitCode !== 0 || !isJsonList(agents.stdout)),
    processes: !ps || ps.exitCode !== 0 || rows.length === 0,
    // "no server running" is an answer (no panes), not a failure.
    tmux: !tmux || (tmux.exitCode !== 0 && !/no server running|no sessions|error connecting/i.test(`${tmux.stderr ?? ''}${tmux.stdout}`)),
  }
  return { found: out, failed }
}

// ---- Who scans --------------------------------------------------------------

/** The scan lock as it is on file: its parsed text, and the version a write must be conditional on. */
async function readLock($: EngineInterface, dir: string): Promise<{ lock: unknown; version: number | undefined }> {
  const path = lockPath(dir)
  const [stat, raw] = await Promise.all([$.fs.stat(path).catch(() => undefined), readText($, path)])
  const version = stat?.version
  // `undefined` means "no file" to lib/lock.ts; a file that holds no JSON is still a file.
  return version === undefined ? { lock: undefined, version } : { lock: parseJson(raw) ?? null, version }
}

/**
 * Whether this session scans this round, and whether it does so as the holder
 * of the scan lock. The lock file is written with compare-and-set, so of the
 * sessions that try at one moment, one wins and the rest read its snapshot.
 *
 * `force` (the board's "scan now", a tab check that found the board out of
 * date) scans whoever holds the lock. It takes the lock when it is free, lapsed
 * or this session's own, and leaves it alone while another session holds it.
 */
async function takeTurn($: EngineInterface, state: State, now: number, force: boolean): Promise<{ scans: boolean; holds: boolean; lock?: unknown }> {
  // No state folder: nothing is shared, so this session scans for itself.
  if (!state.dir) return { scans: true, holds: true }
  if (!state.selfKey) return { scans: force, holds: false }
  const { lock, version } = await readLock($, state.dir)
  const input = { lock, selfKey: state.selfKey, now, intervalMs: state.settings.intervalSeconds * 1000, jitter: roundsOf(state).jitter }
  const decision = decideScan(input)
  if (decision.kind === 'read') return { scans: force, holds: false, lock }
  if (decision.kind === 'wait' && !force) return { scans: false, holds: false, lock }
  // A forced scan before this session's turn: the record a scan at this moment would write.
  const record = decision.kind === 'scan' ? decision.write : { by: state.selfKey, at: now, until: now + Math.floor(input.intervalMs * 1.5) }
  const written = await $.fs
    .write(lockPath(state.dir), JSON.stringify(record), { ifVersion: version ?? 0 })
    .catch(() => undefined)
  const holds = written?.isSet === true
  return { scans: holds || force, holds, lock: holds ? record : undefined }
}

/** How long until this session's next round, in ms. */
async function untilNext($: EngineInterface, state: State, now: number, knownLock?: unknown): Promise<number> {
  const interval = state.settings.intervalSeconds * 1000
  if (!state.dir || !state.selfKey) return interval
  const rounds = roundsOf(state)
  const lock = knownLock !== undefined ? knownLock : (await readLock($, state.dir)).lock
  let delay = nextDelay({ lock, selfKey: state.selfKey, now, intervalMs: interval, jitter: rounds.jitter })
  // A scan is due and this session did not get it (its write lost, or failed): not at once again.
  if (delay === 0) delay = Math.floor((interval / 8) * (1 + rounds.jitter))
  const held = parseLock(lock)
  // The holder has begun a scan whose snapshot this session has not read: it is on file in a moment.
  if (held && held.by !== state.selfKey && held.at > (state.seen?.at ?? 0) && now - held.at < interval / 2) delay = Math.min(delay, SOON_MS)
  return Math.max(MIN_ROUND_MS, delay)
}

// ---- What the scanning session reads once for all ---------------------------

type Shared = { leases: Lease[]; presence: PresenceEntry[]; declines: Decline[]; files: StateFile[]; leaseAt: Map<string, Lease>; spawns?: Spawned[] }

async function listFiles($: EngineInterface, dir: string) {
  const entries = await $.fs.list(dir).catch(() => [])
  return entries.filter(entry => entry.kind === 'file' && entry.name.endsWith('.json')).slice(0, MAX_FILES)
}

/** Every lease, presence and "not now" file, read once. `files` lists them all, readable or not, for `prunable`. */
async function readShared($: EngineInterface, dir: string): Promise<Shared> {
  const out: Shared = { leases: [], presence: [], declines: [], files: [], leaseAt: new Map() }
  const [leaseEntries, presenceEntries, spawnEntries, declineEntries] = await Promise.all([
    listFiles($, registryDir(dir)),
    listFiles($, presenceDir(dir)),
    listFiles($, spawnDir(dir)),
    listFiles($, declineDir(dir)),
  ])
  const [leaseTexts, presenceTexts, spawnTexts, declineTexts] = await Promise.all([
    Promise.all(leaseEntries.map(entry => readText($, `${registryDir(dir)}/${entry.name}`))),
    Promise.all(presenceEntries.map(entry => readText($, `${presenceDir(dir)}/${entry.name}`))),
    Promise.all(spawnEntries.map(entry => readText($, `${spawnDir(dir)}/${entry.name}`))),
    Promise.all(declineEntries.map(entry => readText($, `${declineDir(dir)}/${entry.name}`))),
  ])
  for (let i = 0; i < leaseEntries.length; i++) {
    const entry = leaseEntries[i]!
    const path = `${registryDir(dir)}/${entry.name}`
    const lease = parseLease(leaseTexts[i])
    if (lease) {
      out.leases.push(lease)
      out.leaseAt.set(path, lease)
    }
    out.files.push({ path, kind: 'lease', key: lease?.key, at: Math.max(lease?.heartbeat ?? 0, entry.mtimeMs ?? 0) })
  }
  for (let i = 0; i < presenceEntries.length; i++) {
    const entry = presenceEntries[i]!
    const path = `${presenceDir(dir)}/${entry.name}`
    const found = cleanPresence(parseJson(presenceTexts[i]))
    // A file is believed only under the name its own key is written to.
    const presence = found && presenceMatchesFile({ ...found, hands: found.hands === true }, entry.name) ? found : undefined
    if (presence) out.presence.push(presence)
    out.files.push({ path, kind: 'presence', key: presence?.key, at: Math.max(presence?.at ?? 0, entry.mtimeMs ?? 0) })
  }
  // spawn part: the coordinators the plugin started. Never removed here: a person removes a failed one.
  out.spawns = []
  for (let i = 0; i < spawnEntries.length; i++) {
    const spawned = cleanSpawned(parseJson(spawnTexts[i]))
    if (spawned) out.spawns.push(spawned)
  }
  for (let i = 0; i < declineEntries.length; i++) {
    const entry = declineEntries[i]!
    const path = `${declineDir(dir)}/${entry.name}`
    const decline = cleanDecline(parseJson(declineTexts[i]))
    if (decline) out.declines.push(decline)
    out.files.push({ path, kind: 'decline', key: decline?.key, at: entry.mtimeMs ?? 0, until: decline?.until })
  }
  return out
}

/** What each session wrote about itself. `only`: read no other session's file. */
async function readStatuses($: EngineInterface, dir: string, only?: ReadonlySet<string>): Promise<{ statuses: Map<string, OwnStatus>; files: StateFile[] }> {
  const statuses = new Map<string, OwnStatus>()
  const files: StateFile[] = []
  const wanted = only ? new Set([...only].map(keyFileName)) : undefined
  for (const entry of await listFiles($, statusDir(dir))) {
    if (wanted && !wanted.has(entry.name)) continue
    const path = `${statusDir(dir)}/${entry.name}`
    const found = cleanStatus(parseJson(await readText($, path)))
    const status = found && keyFileName(found.key) === entry.name ? found : undefined
    if (status) statuses.set(status.key, status)
    files.push({ path, kind: 'status', key: status?.key, at: Math.max(status?.at ?? 0, entry.mtimeMs ?? 0) })
  }
  return { statuses, files }
}

/** Remove the files `prunable` names. A lease goes only as the text that was judged, on the version it was read at. */
async function removeDead($: EngineInterface, files: readonly StateFile[], leaseAt: ReadonlyMap<string, Lease>): Promise<Set<string>> {
  const gone = new Set<string>()
  for (const file of files) {
    try {
      if (file.kind !== 'lease') {
        await $.fs.remove(file.path)
        gone.add(file.path)
        continue
      }
      const { version } = await $.fs.stat(file.path)
      if (version === undefined) continue
      const text = await readText($, file.path)
      const seen = leaseAt.get(file.path)
      // A lease its holder renewed, or another session took, since it was read stays. So does a
      // file that was unreadable and now holds a lease.
      if (seen ? !mayRemoveLease(text, seen) : parseLease(text) !== undefined) continue
      await $.fs.remove(file.path, { ifVersion: version })
      gone.add(file.path)
    } catch {
      // Not removed this time: the next scan tries again.
    }
  }
  return gone
}

// ---- This session's role ----------------------------------------------------

/**
 * Take a scope's lease. Creating the file with `ifVersion: 0` lets one caller
 * alone win, whichever sessions try at once. A dead holder's file goes first.
 */
async function claim($: EngineInterface, state: State, decision: Decision, snapshot: Snapshot, now: number): Promise<Lease | undefined> {
  if ((decision.kind !== 'claim' && decision.kind !== 'offer') || !state.dir) return undefined
  const self = snapshot.sessions.find(member => member.key === state.selfKey)
  if (!self) return undefined
  const path = leasePath(state.dir, decision.scope.id)
  try {
    if (decision.replaces) {
      const { version } = await $.fs.stat(path)
      if (version !== undefined) {
        // Another session's lease, or the same holder back with a newer heartbeat: it stays.
        if (!mayRemoveLease(await readText($, path), decision.replaces)) return undefined
        // The version is from before the read: a file changed since then is not removed, so
        // what goes is always what was read and checked.
        await $.fs.remove(path, { ifVersion: version })
      }
    }
    const lease = leaseFor(decision.scope, self, now)
    const { isSet } = await $.fs.write(path, JSON.stringify(lease), { ifVersion: 0 })
    if (isSet) $.ui.toast(`This session now coordinates ${decision.scope.name}`)
    return isSet ? lease : undefined
  } catch {
    return undefined
  }
}

/** This session's own "not now" answers that still hold. An answer the band recorded in its atom is written to its file here. */
async function ownDeclines($: EngineInterface, state: State, now: number): Promise<Decline[]> {
  const rounds = roundsOf(state)
  const selfKey = state.selfKey
  if (!selfKey) return []
  if (!rounds.declinedSynced) {
    const said = await read($, declinedAtom)
    rounds.declinedSynced = true
    for (const scope of said) {
      if (rounds.declines.some(item => item.scope === scope)) continue
      const decline: Decline = { scope, key: selfKey, until: now + DECLINE_MS }
      rounds.declines.push(decline)
      // Shared, so that the offer reaches the next best session; the scanning session folds it in.
      if (state.dir) await $.fs.write(declinePath(state.dir, scope, selfKey), JSON.stringify(decline)).catch(() => undefined)
    }
  }
  const live = rounds.declines.filter(item => item.until > now)
  if (live.length !== rounds.declines.length) {
    rounds.declines = live
    // Ended: the scope may be offered to this session again, and a new answer counts again.
    await update($, declinedAtom, list => list.filter(scope => live.some(item => item.scope === scope)))
  }
  return live
}

/**
 * What this session should do about its own scope, decided from the snapshot's
 * leases and then, when there is anything to do, from its own scope's lease
 * file as it is now. `version` and `text` are that file's, for a conditional write.
 */
async function ownDecision($: EngineInterface, state: State, snapshot: Snapshot, now: number) {
  let leases = Array.isArray(snapshot.leases) ? snapshot.leases : []
  const selfKey = state.selfKey
  if (!selfKey || !state.dir) return { decision: { kind: 'none' } as Decision, leases, version: undefined, text: undefined }
  const options = { now, declines: await ownDeclines($, state, now) }
  let decision = decide(selfKey, snapshot, leases, options)
  let version: number | undefined
  let text: string | undefined
  if (decision.kind !== 'none') {
    const path = leasePath(state.dir, decision.scope.id)
    version = (await $.fs.stat(path).catch(() => undefined))?.version
    text = version === undefined ? undefined : await readText($, path)
    leases = withLease(leases, decision.scope.id, parseLease(text))
    decision = decide(selfKey, snapshot, leases, options)
  }
  return { decision, leases, version, text }
}

/** Carry out what this session should do about its own scope. Answers the leases as this session now knows them. */
async function settleRole($: EngineInterface, state: State, snapshot: Snapshot, now: number): Promise<Lease[]> {
  const { decision, version, text, ...known } = await ownDecision($, state, snapshot, now)
  let leases = known.leases
  const selfKey = state.selfKey
  if (!selfKey || !state.dir) return leases
  let offer = null
  if (decision.kind === 'hold') {
    const self = snapshot.sessions.find(member => member.key === selfKey)
    const path = leasePath(state.dir, decision.scope.id)
    if (self && renewal(text, selfKey, decision.scope.id).kind === 'renew') {
      const lease = leaseFor(decision.scope, self, now)
      // On the version read with the text: a lease another session took since then is not written over.
      const written = await $.fs.write(path, JSON.stringify(lease), { ifVersion: version ?? 0 }).catch(() => undefined)
      if (written?.isSet) leases = withLease(leases, decision.scope.id, lease)
      else {
        // Lost: go by what is there now.
        const theirs = parseLease(await readText($, path))
        leases = theirs ? withLease(leases, decision.scope.id, theirs) : leases.filter(item => !(item.scope === decision.scope.id && item.key === selfKey))
      }
    }
  } else if (decision.kind === 'claim') {
    const lease = await claim($, state, decision, snapshot, now)
    if (lease) leases = withLease(leases, decision.scope.id, lease)
  } else if (decision.kind === 'offer') {
    offer = { scopeId: decision.scope.id, scopeName: decision.scope.name }
  }
  // board part: no write that changes nothing, so the band is not drawn again for it.
  const rounds = roundsOf(state)
  const offerText = JSON.stringify(offer)
  if (offerText !== rounds.offerText) {
    rounds.offerText = offerText
    if (JSON.stringify(await read($, offerAtom)) !== offerText) await update($, offerAtom, () => offer)
  }
  noteLostRole($, state, snapshot, leases)
  return leases
}

/**
 * Say once when the scope this session coordinated is now another's: its lease
 * file was taken over between two rounds, or between the read and the renewal.
 * This session stops acting as the coordinator at once, as the leases say.
 */
function noteLostRole($: EngineInterface, state: State, snapshot: Snapshot, leases: Lease[]) {
  const rounds = roundsOf(state)
  const { coordinators } = assign(snapshot, leases)
  const mine = [...coordinators].find(([, member]) => member.key === state.selfKey)?.[0]
  const was = rounds.holding
  rounds.holding = mine
  if (was === undefined || was === mine) return
  const other = coordinators.get(was)
  const scope = snapshot.scopes.find(item => item.id === was)
  const name = snapshot.sessions.find(member => member.key === other?.key)?.display ?? other?.name
  if (other && scope) $.ui.toast(`${name} now coordinates ${scope.name}. This session no longer does.`)
}

// ---- One round --------------------------------------------------------------

/** This session's presence record: a bus name no other running session has, and what it can do. */
function ownPresence(state: State, snapshot: Snapshot, others: readonly PresenceEntry[], now: number): PresenceEntry | undefined {
  const self = snapshot.sessions.find(member => member.key === state.selfKey)
  if (!self) return undefined
  const rest = others.filter(item => item.key !== self.key).map(item => ({ ...item, hands: item.hands === true }))
  const mine: PresenceEntry = { key: self.key, busId: pickBusId(self.name, self.key, rest), at: now, hands: true }
  // The mode and version are kept by the hands part: a board compares them with its own.
  if (state.hands.mode) mine.mode = state.hands.mode
  if (state.hands.version) mine.version = state.hands.version
  // provider part: the model and effort its own turns use, for a board's row.
  if (state.ownModel?.model) mine.model = state.ownModel.model
  if (state.ownModel?.effort) mine.effort = state.ownModel.effort
  // `voice`: this session can be named to tell the person a notice (lib/notify.ts).
  if (state.settings.notify) mine.voice = true
  const handled = state.rounds?.handled
  if (handled !== undefined) mine.told = handled
  return mine
}

export type TickOutcome = { readonly didScan: boolean; readonly lock?: unknown }

/**
 * One round. The session that holds the scan lock scans, reads the shared
 * files, and writes the snapshot; every other session reads that snapshot.
 * `force` scans whoever holds the lock.
 */
export async function tick($: EngineInterface, state: State, force = false, nowArg?: number): Promise<TickOutcome> {
  if (state.isBusy) return { didScan: false }
  state.isBusy = true
  let didScan = false
  let lock: unknown
  try {
    const now = nowArg ?? (await $.clock.now())
    const rounds = roundsOf(state)
    const path = state.dir ? snapshotPath(state.dir) : undefined
    const interval = state.settings.intervalSeconds
    const [rawSnapshot, turn] = await Promise.all([
      path ? readText($, path) : Promise.resolve(undefined),
      takeTurn($, state, now, force),
    ])
    const onFile = parseSnapshot(rawSnapshot)
    lock = turn.lock
    let snapshot = turn.scans ? undefined : usableSnapshot(onFile, state.seen, now, interval)
    if (!snapshot) {
      didScan = true
      // No turn and nothing to go by (this session has just started, or the writer has stopped):
      // it scans for itself and writes nothing. With a turn, it scans for all.
      const writes = turn.scans && path !== undefined
      // The later of the two: after a scan this session could not write, its own holds the history.
      // Its own too when an older version wrote the file: that one carries no notice events.
      const previous = state.seen && (!onFile || state.seen.at > onFile.at || !isCurrent(onFile)) ? state.seen : onFile
      const scanned = await scan($, state, now)
      const [own, shared]: [{ statuses: Map<string, OwnStatus>; files: StateFile[] }, Shared] = state.dir
        ? await Promise.all([readStatuses($, state.dir), readShared($, state.dir)])
        : [{ statuses: new Map<string, OwnStatus>(), files: [] }, { leases: [], presence: [], declines: [], files: [], leaseAt: new Map() }]
      const kept = carryOver(previous, foldStatus(scanned.found, own.statuses, now), scanned.failed, state.scanMemory)
      state.scanMemory = kept.memory
      const bare = advance(previous, kept.found, state.selfKey ?? '', now, { intervalSeconds: interval })
      const mine = ownPresence(state, bare, shared.presence, now)
      const presence = mine ? [...shared.presence.filter(item => item.key !== mine.key), mine] : shared.presence
      const declines = [...shared.declines.filter(item => item.key !== state.selfKey), ...rounds.declines]
      snapshot = withShared(bare, { leases: shared.leases, presence, declines, spawns: shared.spawns })
      const events = previous?.events ?? state.seen?.events
      // Notices are found only by a scan that is written (or by a session that shares nothing):
      // every session then tells from the same list. See "One voice" in lib/notify.ts.
      snapshot.events =
        writes || !state.dir
          ? nextEvents({
              previous: events,
              notices: noticesBetween(previous, snapshot, state.settings, undefined, now),
              snapshot,
              now,
              graceMs: interval * 3000,
              sole: state.dir ? undefined : state.selfKey,
            })
          : [...(events ?? [])]
      if (turn.holds && state.dir) {
        const dead = prunable({ files: [...shared.files, ...own.files], snapshot, failed: scanned.failed, absent: rounds.absent, now })
        rounds.absent = dead.absent
        const gone = await removeDead($, dead.remove, shared.leaseAt)
        if (gone.size) snapshot.leases = shared.leases.filter(lease => ![...gone].some(file => shared.leaseAt.get(file) === lease))
      }
      if (writes && path) {
        // Read again right before writing: a newer version of the plugin may have written meanwhile,
        // and its file is not replaced with one that lacks what it keeps there.
        const [stat, current] = await Promise.all([$.fs.stat(path).catch(() => undefined), readText($, path)])
        if (mayOverwrite(current, { now, mtimeMs: stat?.mtimeMs, intervalSeconds: interval })) {
          await $.fs.write(path, JSON.stringify(snapshot)).catch(() => undefined)
        }
      }
    }
    const leases = await settleRole($, state, snapshot, now)
    // The first round only sets where this session starts: what was told before it began is not told again.
    if (rounds.handled === undefined) rounds.handled = (await toldBefore($, state)) ?? now
    const mine = toTell(snapshot, state.selfKey, rounds.handled)
    rounds.handled = mine.handled
    await keepPresence($, state, snapshot, now)
    state.seen = snapshot
    await publish($, state, snapshot, leases, now)
    // bus part: the role may have changed, and with it whether the model is offered the dispatch tool.
    await offerDispatch($, state).catch(() => undefined)
    // spawn part: under `coordination.spawn: auto`, only the session that holds the scan lock
    // starts a coordinator, from what it has just published. Not waited for: a slow start must not
    // hold up the round. It notes its own failures.
    if (turn.holds && state.known) void autoStart($, state, state.known.snapshot, leases, now).catch(() => undefined)
    for (const event of mine.say) {
      // The same notice is not repeated inside two intervals, however often it is found.
      const said = dedupe(rounds.told, event, now, interval * 2000)
      rounds.told = said.seen
      if (said.isNew && state.settings.notify) {
        await $.ui.notify(event.text, { title: 'harness-coordinator', key: event.key }).catch(() => undefined)
        playNoticeSound($, state, event.text)
        if (isWaitKey(event.key)) rounds.waitTold = new Map(rounds.waitTold).set(event.key, event.about)
      }
    }
    await withdrawWaits($, state, snapshot)
  } finally {
    state.isBusy = false
  }
  return { didScan, lock }
}

/**
 * The sound the person chose for a notice, from their own config: a chime, or one short line
 * spoken. Through the engine's own audio (`$.audio`): no program is named and no shell runs.
 * Not waited for: speech ends when it ends, and the round goes on. Where the platform has no
 * player or no speech, the engine plays nothing or refuses, and nothing is said about it.
 */
function playNoticeSound($: EngineInterface, state: State, text: string) {
  const sound = noticeSound(state.settings.notice.sound, { text })
  if (sound?.kind === 'chime') void $.audio.play(sound.clip).catch(() => undefined)
  else if (sound?.kind === 'speak') void $.audio.speak(sound.text).catch(() => undefined)
}

/**
 * Take back the wait notices this session told whose wait has ended: the session is no longer
 * waiting, or has gone. Only a client that holds notifications by key can take one back; a
 * terminal has nothing to take, and the call does nothing there.
 */
async function withdrawWaits($: EngineInterface, state: State, snapshot: Snapshot) {
  const rounds = roundsOf(state)
  if (!rounds.waitTold?.size) return
  const ended = toWithdraw(rounds.waitTold, overlayStatus(snapshot, rounds.statuses))
  if (!ended.length) return
  const left = new Map(rounds.waitTold)
  for (const key of ended) {
    left.delete(key)
    await $.ui.cancelNotify(key).catch(() => undefined)
  }
  rounds.waitTold = left
}

/** The longest a bar line may last unless it is sent again: the engine refuses more than a minute. */
const NEED_LINE_MS = 60_000
/** While the line stands, it is sent again this often, so it does not run out between rounds. */
const NEED_REFRESH_MS = 45_000

/**
 * One standing line on the bar by the prompt: how many other sessions need the person. It is
 * replaced in place by its key as the count changes, and taken away at zero. A bar line lasts a
 * minute at most, so while it stands a timer sends it again; a round sends it only on a change.
 */
function showNeedLine($: EngineInterface, state: State, shown: Snapshot) {
  const rounds = roundsOf(state)
  const text = state.settings.notify ? needLine(shown, state.selfKey) : undefined
  if (text === rounds.needText) return
  rounds.needText = text
  $.ui.toast(text, { place: 'bar', key: 'need-you', priority: 'low', timeoutMs: NEED_LINE_MS })
  if (text === undefined) {
    rounds.needTimer?.cancel()
    rounds.needTimer = undefined
  } else {
    rounds.needTimer ??= $.clock.every(NEED_REFRESH_MS, () => {
      if (rounds.needText !== undefined) $.ui.toast(rounds.needText, { place: 'bar', key: 'need-you', priority: 'low', timeoutMs: NEED_LINE_MS })
    })
  }
}

/** The `n` this session recorded as handled before a reload, from its own presence file. */
async function toldBefore($: EngineInterface, state: State): Promise<number | undefined> {
  if (!state.dir || !state.selfKey) return undefined
  return cleanPresence(parseJson(await readText($, presencePath(state.dir, state.selfKey))))?.told
}

/** Give the board, the band and the status line the snapshot, with the sessions' own later words laid over it. */
async function publish($: EngineInterface, state: State, snapshot: Snapshot, leases: Lease[], now: number) {
  const rounds = roundsOf(state)
  const shown = overlayStatus(snapshot, rounds.statuses)
  rounds.shownMark = markOf(shown)
  const leasesText = JSON.stringify(leases)
  const checkLeases = leasesText !== rounds.leasesText
  const [, currentLeases] = await Promise.all([
    update($, snapshotAtom, () => shown),
    checkLeases ? read($, leasesAtom) : Promise.resolve(undefined),
  ])
  if (checkLeases) {
    rounds.leasesText = leasesText
    // board part: unchanged leases are not written again.
    if (JSON.stringify(currentLeases) !== leasesText) await update($, leasesAtom, () => leases)
  }
  state.known = { snapshot: shown, leases, now }
  $.ui.status(statusLine(shown, leases, state.selfKey))
  showNeedLine($, state, shown)
}

const markOf = (snapshot: Snapshot) => `${snapshot.at} ${snapshot.sessions.map(member => `${member.key}=${member.state}/${member.detail ?? ''}`).join(' ')}`

/**
 * Keep this session's place: its presence record says it runs the plugin, can
 * be driven from a board, and can tell the person a notice. Every session's
 * record comes from the snapshot; only this session's own file is written, and
 * only when it changed or is `PRESENCE_REFRESH_MS` old.
 */
async function keepPresence($: EngineInterface, state: State, snapshot: Snapshot, now: number) {
  // Presence says a session can be driven from a board, bus or no bus.
  if (!state.dir || !state.selfKey) return
  const rounds = roundsOf(state)
  const others = (Array.isArray(snapshot.presence) ? snapshot.presence : []).filter(
    item => item.key !== state.selfKey && snapshot.sessions.some(member => member.key === item.key),
  )
  // The mode and version go with each record: a board compares them with its own (hands part).
  const all: Presence[] = others.map(item => ({ ...item, hands: item.hands === true }))
  const mine = ownPresence(state, snapshot, others, now)
  if (mine) {
    state.bus.busId = mine.busId
    const text = JSON.stringify({ ...mine, at: 0 })
    if (text !== rounds.presenceText || now - rounds.presenceAt >= PRESENCE_REFRESH_MS || now < rounds.presenceAt) {
      await $.fs.write(presencePath(state.dir, mine.key), JSON.stringify(mine)).catch(() => undefined)
      rounds.presenceText = text
      rounds.presenceAt = now
    }
    all.push({ ...mine, at: now, hands: true })
  }
  state.bus.presence = all
  const ids = Object.fromEntries(all.map(item => [item.key, item.busId]))
  const idsText = JSON.stringify(ids)
  if (idsText !== rounds.busIdsText) {
    rounds.busIdsText = idsText
    const before = await read($, busAtom)
    if (JSON.stringify(before.ids) !== idsText) await update($, busAtom, bus => ({ ...bus, ids }))
  }
}

export function presencePath(dir: string, key: string): string {
  return `${presenceDir(dir)}/${keyFileName(key)}`
}

// ---- The rounds' timer --------------------------------------------------------

/**
 * Start the rounds. Each round sets the next one itself, at the moment the
 * scan lock gives (lib/lock.ts): the holder one interval after its last scan,
 * every other session shortly after that, or at its own moment to take over
 * from a holder that stopped.
 */
export async function startRounds($: EngineInterface, state: State) {
  const rounds = roundsOf(state)
  rounds.generation++
  rounds.dueAt = 0
  state.timer?.cancel()
  state.timer = undefined
  await oneRound($, state, rounds.generation)
}

async function oneRound($: EngineInterface, state: State, generation: number) {
  const rounds = roundsOf(state)
  if (generation !== rounds.generation) return
  const interval = state.settings.intervalSeconds * 1000
  let now = await $.clock.now()
  let didScan = false
  if (now >= rounds.dueAt) {
    const res = await tick($, state, false, now).catch(() => ({ didScan: false, lock: undefined }))
    didScan = res.didScan
    if (didScan) now = await $.clock.now()
    rounds.dueAt = now + (await untilNext($, state, now, res.lock).catch(() => interval))
  }
  let delay = Math.max(MIN_ROUND_MS, rounds.dueAt - now)
  // With the board on screen, what the sessions say of themselves is read between the rounds.
  if (await isBoardShown($)) {
    if (!didScan) await glance($, state).catch(() => undefined)
    delay = Math.min(delay, BOARD_MS)
  }
  if (generation !== rounds.generation) return
  state.timer = $.clock.after(delay, () => {
    void oneRound($, state, generation)
  })
}

async function isBoardShown($: EngineInterface): Promise<boolean> {
  const panes = await $.ui.panes().catch(() => undefined)
  return panes?.some(pane => pane.id === PANE && pane.isShown !== false && pane.isPlaced !== false) === true
}

/** Read the status files of the sessions on the board, and redraw when one says something new. */
async function glance($: EngineInterface, state: State) {
  const base = state.seen
  if (!state.dir || !base || state.isBusy) return
  const rounds = roundsOf(state)
  const { statuses } = await readStatuses($, state.dir, new Set(base.sessions.map(member => member.key)))
  rounds.statuses = statuses
  if (markOf(overlayStatus(base, statuses)) === rounds.shownMark) return
  await publish($, state, base, state.known?.leases ?? base.leases ?? [], await $.clock.now())
}

// ---- This session's own state -------------------------------------------------

/**
 * This session's state changed (the engine's `session.state` event): write it
 * to this session's status file, once per change. The scanning session folds
 * the file into the next snapshot, and an open board reads it within
 * `BOARD_MS`, so a session that starts waiting shows without a scan.
 */
async function noteOwn($: EngineInterface, state: State, status: string, waitingFor?: string) {
  const rounds = roundsOf(state)
  const text = `${status}|${waitingFor ?? ''}`
  if (!state.dir || !state.selfKey || text === rounds.statusText) return
  rounds.statusText = text
  const own: OwnStatus = { key: state.selfKey, state: stateOfOwn(status), at: await $.clock.now() }
  if (waitingFor) own.detail = waitingFor
  await $.fs.write(statusPath(state.dir, own.key), JSON.stringify(own)).catch(() => undefined)
  rounds.statuses = new Map(rounds.statuses).set(own.key, own)
  // This session's own board and status line show it at once.
  if (state.seen && !state.isBusy) await publish($, state, state.seen, state.known?.leases ?? state.seen.leases ?? [], own.at)
}

export function registerScan(on: On, state: State) {
  // Observed only: the work is started and not waited for, so the event is never held up.
  on('session.state', ($, e, next) => {
    void noteOwn($, state, e.status, e.waitingFor).catch(() => undefined)
    return next(e)
  })
  // provider part: observed only. The main loop's model and effort, kept for the presence file
  // the next round writes; a subagent's request (`agentId`) runs another model and is skipped.
  on('turn.step', async function* ($, e, next) {
    if (!e.agentId) state.ownModel = ownModelOf(e.model, e.effort)
    return yield* next(e)
  })
}

// ---- The offer, and the end ---------------------------------------------------

/** The person said yes to the offer above the prompt. */
export async function takeOffer($: EngineInterface, state: State) {
  const snapshot = state.seen ?? (await read($, snapshotAtom))
  if (snapshot && state.selfKey) {
    const now = await $.clock.now()
    const { decision } = await ownDecision($, state, snapshot, now)
    await claim($, state, decision, snapshot, now)
  }
  roundsOf(state).offerText = undefined
  await update($, offerAtom, () => null)
  await tick($, state)
}

/**
 * The person said "not now". The answer holds for `DECLINE_MS` and is shared,
 * so the offer goes to the next best session. With `state`, it is recorded at
 * once; without, at this session's next round.
 */
export async function declineOffer($: EngineInterface, state?: State) {
  const offer = await read($, offerAtom)
  if (offer) await update($, declinedAtom, list => (list.includes(offer.scopeId) ? list : [...list, offer.scopeId]))
  if (state) {
    const rounds = roundsOf(state)
    rounds.offerText = undefined
    rounds.declinedSynced = false
  }
  await update($, offerAtom, () => null)
  if (state) await ownDeclines($, state, await $.clock.now()).catch(() => undefined)
}

/**
 * This session is ending: stop its rounds, give up the scope it coordinates
 * and the scan lock, so that others can take them, and remove its status file.
 */
export async function release($: EngineInterface, state: State) {
  const rounds = roundsOf(state)
  rounds.generation++
  state.timer?.cancel()
  rounds.needTimer?.cancel()
  rounds.needTimer = undefined
  if (!state.dir || !state.selfKey) return
  const scopes = new Set((state.known?.leases ?? []).filter(lease => lease.key === state.selfKey).map(lease => lease.scope))
  for (const scope of scopes) {
    const path = leasePath(state.dir, scope)
    const { version } = await $.fs.stat(path).catch(() => ({ version: undefined }))
    // Only this session's own lease, as it is on file now.
    if (version !== undefined && parseLease(await readText($, path))?.key === state.selfKey) {
      await $.fs.remove(path, { ifVersion: version }).catch(() => undefined)
    }
  }
  const { lock, version } = await readLock($, state.dir)
  const freed = releasedLock(lock, state.selfKey)
  if (freed && version !== undefined) await $.fs.write(lockPath(state.dir), JSON.stringify(freed), { ifVersion: version }).catch(() => undefined)
  await $.fs.remove(statusPath(state.dir, state.selfKey)).catch(() => undefined)
}
