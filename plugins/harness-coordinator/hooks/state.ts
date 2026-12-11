import type { EngineInterface, Register } from 'claude-code'

import type { Presence } from '../lib/bus'
import type {
  SpiContractId,
  SpiInjectedProvidersMap,
  SpiProviderRecord,
  SpiUserBindingsFile,
  SpiWorkspaceBindingsFile,
} from '../lib/spi'
import type { Settings } from '../lib/discover'
import { describe, note, type ErrorLog } from '../lib/errors'
import { BOARD_PANE } from '../lib/features'
import type { Held } from '../lib/hands'
import type { FolderFacts } from '../lib/hierarchy'
import type { Lease, Snapshot } from '../lib/model'
import type { Nav } from '../lib/nav'
import type { Seen } from '../lib/sign'
import type { ScanMemory } from '../lib/state'
import type { TerminalApp } from '../lib/terminal'
import type { ControlState, Key, Pending } from '../lib/tmuxctl'
import type { BoardMemo } from '../lib/views'
// mirror: added.
import type { Shown } from '../lib/tmuxctl'
import type { TranscriptRow } from '../lib/transcript'
// mirror: end.

// What every part of the hooks module shares: the state object's types, the
// constants more than one part reads, the tags of the atoms, and two small
// helpers. A part imports from here; this file imports from no part.

export const PANE = BOARD_PANE

export const MIRROR_KEY = 'mirror'

// The atoms, by key, and the files that declare each:
//
//   snapshot     scan, bus, mirror, board      leases       scan, bus, board
//   nav          register, board               frame        mirror, board
//   transcript   mirror, board                 hands        register, hands, mirror, board
//   asked        register, hands, board        bus          scan, bus
//   seenVersion  board                         offer        scan, board
//   declined     scan                          mirror       register, mirror, board
//   problems     board, spawn
//   watchedBy    hands, board
//
// An atom cannot be exported from here: the engine reads a module's state from
// `atom(...)` declarations in the file that uses them. So each file declares
// its own, with the same key, first value and tag as every other copy.
//
// Change a tag when the value's fields change: a reload then reads it as absent.
export const SNAPSHOT_TAG = { shape: 'snapshot-1' }
export const LEASES_TAG = { shape: 'leases-1' }
export const NAV_TAG = { shape: 'nav-2' }
/** The first value of the `bus` atom. */
export const BUS_FIRST = { isAvailable: false, ids: {}, announced: [], sent: [] }

/** The function a part registers its hooks with. */
export type On = Parameters<Register>[0]

/**
 * The live mirror of one tmux pane. One control-mode child is held while a
 * pane is shown; its output says when the pane changed, and the screen is read
 * back over the same pipe. Lives in the module: a reload ends the child, and
 * the next pick starts another. No screen text leaves this session.
 */
export type Live = {
  token?: Awaited<ReturnType<EngineInterface['process']['open']>>['token']
  session?: string
  pane?: string
  control: ControlState
  /** What each reply still to come answers, in order. */
  pending: Pending
  isAsking: boolean
  /** When the frame now awaited was asked for: an ask that never answers is given up after a while. */
  askedAt?: number
  isDirty: boolean
  screen?: string
  /** The Raster's mounted size, set as the pane is drawn. */
  columns: number
  rows: number
  cells?: string
  isTyping: boolean
  lastEscape: number
  /** A terminal program's tab being read in place of a tmux pane. */
  tab?: { app: TerminalApp; tty: string; pid: number; kind: string }
  /** The line being written for that tab: its keys go together when Enter is pressed. */
  line: Key[]
  /** No screen can be shown: the line is a prompt, submitted by the session's own copy of the plugin. */
  remote: boolean
  /** A surface with no cell grid shows the mirror, so each frame needs a redraw. */
  drawsText: boolean
  lastTextFrame: number
  beat?: { cancel: () => void }
  /** Counts every start and stop. A start that finds another number after a wait was overtaken. */
  generation: number
  // mirror: added for the cost work. All optional, so the object register.tsx builds needs no change.
  /** When a frame was last asked for: the next one waits until a frame's time has passed. */
  lastAsk?: number
  /** The one ask that waits for that time to pass. */
  trailing?: { cancel: () => void }
  /** The screen text and grid `cells` was made from: the same again is neither converted nor painted. */
  painted?: Shown
  /** The pane and size last written to the mirror atom, so a frame of the same size reads and writes nothing. */
  sized?: { pane: string; width: number; height: number }
  /** A redraw of a text surface that waits for its turn. */
  textTimer?: { cancel: () => void }
  /** Puts the timed read of a terminal tab back to its fast rate. */
  wake?: () => void
  // mirror: end.
  // mirror part (full window): all optional, so the entry needs no change.
  /** The full-window live view, while its pane is open. `seated`: the pane has the window now. */
  full?: { seated: boolean; columns: number; rows: number; drawsText: boolean; cells?: string; painted?: Shown }
  /** Keys are sent one after another on this chain, so none overtakes another. */
  chain?: Promise<unknown>
  /** By surface module id, the last numbered key taken from it. */
  taken?: Map<string, number>
  /** The last id a batch of keys came from, to acknowledge it in the full view's props. */
  lastBatch?: string
  /** Counts the pastes sent, to give each tmux buffer its own name. */
  pastes?: number
  // mirror part (full window): end.
}

// ---- scan part: what it keeps between rounds --------------------------------
/** Built on first use by `roundsOf` in scan.tsx, so the entry need not know its fields. In memory only. */
export type ScanRounds = {
  /** In [0, 1): where in the spread this session wakes and takes over the scan (lib/lock.ts). */
  jitter: number
  /** Counts every start of the rounds: a timer of an earlier start finds another number and stops. */
  generation: number
  /** When the next full round is due. */
  dueAt: number
  /** The `n` of the last notice event this session handled as its speaker. Absent before the first round. */
  handled?: number
  /** The notice keys told lately, so one is not repeated inside a window. */
  told: { key: string; at: number }[]
  /** This session's presence file as last written, and when. */
  presenceText?: string
  presenceAt: number
  /** This session's own state as last written to its status file. */
  statusText?: string
  /** What sessions last said of themselves in their status files, by key. */
  statuses: Map<string, { key: string; state: Snapshot['sessions'][number]['state']; detail?: string; at: number }>
  /** What the board was last given from those, to redraw only on a change. */
  shownMark: string
  /** This session's own "not now" answers, until each ends. */
  declines: { scope: string; key: string; until: number }[]
  /** For a state file, the good scans in a row that did not find its session. */
  absent: Record<string, number>
  /** The scope this session coordinated at the end of the last round, to say once when another takes it. */
  holding?: string
  /** The last process list and when it was taken, so that a scan right after a look at it does not ask again. */
  ps?: { at: number; result: Awaited<ReturnType<typeof run>> }
  // ---- scan part (wave 4): added in one block. All optional.
  /** The wait notices this session told, by key, with the session each is about: taken back when the wait ends. */
  waitTold?: Map<string, string>
  /** The standing "need you" line as last shown, and the timer that keeps it from running out. */
  needText?: string
  needTimer?: { cancel: () => void }
  /** Serialized atom snapshots last confirmed, so unchanged rounds skip redundant `read(atom)` IPC calls. */
  busIdsText?: string
  leasesText?: string
  offerText?: string
  declinedSynced?: boolean
}

export interface SpiCachedHome {
  readonly at: number
  readonly home?: string
  readonly xdgConfigHome?: string
  readonly spiHome?: string
}

export interface SpiCachedBind {
  readonly at: number
  readonly value?: string
}

export interface SpiCachedValue<T> {
  readonly at: number
  readonly value: T
}

export interface SpiCache {
  home?: SpiCachedHome
  homeInFlight?: Promise<SpiCachedHome>
  binds: Partial<Record<SpiContractId, SpiCachedBind>>
  bindsInFlight: Partial<Record<SpiContractId, { readonly at: number; readonly promise: Promise<string | undefined> }>>
  spiHomeExists?: { readonly at: number; readonly spiHome: string; readonly exists: boolean }
  spiHomeExistsInFlight?: { readonly spiHome: string; readonly at: number; readonly promise: Promise<boolean> }
  userBindings?: { readonly at: number; readonly spiHome: string; readonly value: SpiUserBindingsFile | undefined }
  userBindingsInFlight?: { readonly spiHome: string; readonly at: number; readonly promise: Promise<SpiUserBindingsFile | undefined> }
  wsBindings: Map<string, SpiCachedValue<SpiWorkspaceBindingsFile | undefined>>
  wsBindingsInFlight: Map<string, { readonly at: number; readonly promise: Promise<SpiWorkspaceBindingsFile | undefined> }>
  providers: Map<string, { readonly at: number; readonly spiHome: string; readonly records: readonly SpiProviderRecord[] }>
  providersInFlight: Map<string, { readonly spiHome: string; readonly at: number; readonly promise: Promise<readonly SpiProviderRecord[]> }>
}

export interface SpiState {
  injected?: SpiInjectedProvidersMap
  subscribedMessaging?: string
  cache?: SpiCache
}

export type State = {
  /** The install screen's settings (the manifest's `userConfig`), as `register` was handed them. */
  options?: unknown
  // spawn part: the scopes an automatic start is under way for, in this session. Made on first use.
  spawn?: { inFlight: Set<string> }
  // scan part
  rounds?: ScanRounds
  settings: Settings
  /** The snapshot this session last acted on: the baseline for notices. */
  seen?: Snapshot
  /** What the last scans could not read, and who they missed: a failed scan drops nobody. */
  scanMemory: ScanMemory
  /**
   * What the board was last built from, kept by each round and each drawing of the pane.
   * A key is judged against it with no engine call, inside the time a key hook has.
   */
  known?: { snapshot: Snapshot; leases: Lease[]; now: number }
  selfKey?: string
  cwd: string
  /** Where the state files are; absent when the home folder is not known. */
  dir?: string
  facts: Map<string, { at: number; facts: FolderFacts }>
  isBusy: boolean
  timer?: { cancel: () => void }
  live: Live
  /** Where the person is on the board. Kept in an atom too, which a reload reads back. */
  nav: Nav
  /** Active agent-messaging@1 SPI provider and this session's place on it. */
  bus: {
    provider?: string
    features?: readonly string[]
    maxBodyBytes?: number
    busId?: string
    presence: Presence[]
    eventOffset: number
    timer?: { cancel: () => void }
  } & BusPart
  /** Optional SPI runtime overrides (e.g., injected mock providers in tests, subscription cache). */
  spi?: SpiState
  /**
   * Driving a session from inside it. `watchers`: the boards watching this
   * session, each until a time. `held`: the request this session holds.
   * `watching`: the session this board watches.
   */
  hands: {
    secret?: string
    watchers: Map<string, number>
    held?: Held
    /** The answer given to the held request, here or from a board; `fallback` hands it to the engine. */
    reply?: string
    turnId?: string
    watching?: { sessionId: string; timer: { cancel: () => void } }
    // ---- hands part: added in one block. All optional: the entry builds `hands` without them.
    /** The nonces of the instructions taken lately. Its floor starts when the plugin loaded. */
    seen?: Seen
    /** Counts the instructions sent since the plugin loaded: part of each one's nonce. */
    sent?: number
    /** When the secret file was last read, so it is re-read at most every few seconds. */
    secretReadAt?: number
    /** Fingerprints of other secrets already reported to the person, so each is said once. */
    strangers?: string[]
    /** Boards the person here told to stop watching, each until a time. */
    declined?: Map<string, number>
    /** Looks for watches that lapsed, while any board watches. */
    lapse?: { cancel: () => void }
    /** This session's permission mode and plugin version, for its presence file. */
    mode?: string
    version?: string
    /** The board says something about a session it does not watch (too old, declined): to take down. */
    isShown?: boolean
    // ---- end of the hands part's block
  }
  /** The transcript being followed: whose, and the file size last read. */
  transcript: {
    key: string | null
    size: number
    beat?: { cancel: () => void }
    // mirror: added. `at`: the first byte of the file not yet taken. `rows`: what was taken. `wake`: back to the fast rate.
    at?: number
    rows?: TranscriptRow[]
    wake?: () => void
    // mirror: end.
  }
  // board: both optional, so the entry needs no first value for them.
  /** What went wrong lately, in memory only. Written through `problem` below. */
  errors?: ErrorLog
  /** The board's own memory between two drawings. */
  board?: BoardMemory
  // provider part: the model and effort this session's last main-loop model request named,
  // short and safe (lib/provider.ts), for its presence file. Absent until the first request.
  ownModel?: { model?: string; effort?: string }
}

// bus part: what `State.bus` holds besides the above. Every field is optional, so the entry's
// first value needs none of them.
export type BusPart = {
  /** The dispatch tool while this session offers it to its model. */
  tool?: { dispose: () => Promise<void> }
  /** Offering or withdrawing the tool is under way. */
  isSettlingTool?: boolean
  /** A tool left by an earlier registration was looked for, once. */
  hasLookedForTool?: boolean
  /** When the inbox was last looked at. */
  lookedAt?: number
  /** When a message last arrived or was sent: it sets how often the inbox is looked at. */
  activeAt?: number
  // scan part (wave 4): the role note the model was last given ('' for none). Absent until the
  // system prompt was first composed: until then the composed prompt carries it.
  roleGiven?: string
}

// ---- board: the error log, and what the board remembers ---------------------

/**
 * What the board keeps between two drawings of its pane. `memo`: the last
 * model built and what it was built from, so a redraw that changes none of it
 * builds nothing. `page`: the sizes the pane was last drawn at, which a page
 * key or a wheel tick is judged against. `detailTop`: the first row of the
 * shown session's part of the pane; undefined when no session is shown.
 * `held`: see below.
 */
export type BoardMemory = {
  memo?: BoardMemo
  page?: { list: number; detail: number; detailMax: number; detailTop?: number }
  /** What the session watched from inside waits for, as last drawn: a key is judged with it. */
  held?: { key: string; detail: string }
  // ---- board part (wave 4): added in one block ----
  /**
   * Typing was stopped because the shown session began to hold a request: `key` the session,
   * `id` the request. Its keys are the board's again, so `y` and `d` answer it. Typing comes back
   * when the request is gone, if the person is still on that session and has not typed meanwhile.
   */
  pausedFor?: { key: string; id: string }
  // ---- end of the board part's block ----
}

/**
 * Note a failure the person would want to know about. `where` is a short
 * fixed name such as `board.open` or `scan.tmux`; `error` is the thrown value
 * or a sentence. Takes no engine interface, so any code may call it. The
 * board shows the log at its next drawing.
 */
export function problem(state: State, where: string, error: unknown, now: number): void {
  state.errors = note(state.errors ?? [], { where, what: describe(error), at: now })
}

export async function run($: EngineInterface, argv: string[]) {
  try {
    return await $.process.run(argv, { timeoutMs: 20000 })
  } catch {
    return undefined
  }
}

export async function readText($: EngineInterface, path: string): Promise<string | undefined> {
  try {
    const text = await $.fs.read(path)
    return typeof text === 'string' ? text : undefined
  } catch {
    return undefined
  }
}
