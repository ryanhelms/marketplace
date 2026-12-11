// Pure functions: parse what the host tools print, find agent sessions, classify
// their state, and decide what to tell the person. No I/O here, so the tests
// feed them plain text.

import { DEFAULT_POLICY, type Policy } from './model'
import { modelFromArgs } from './provider' // provider part
import type { AgentInvocationSession, HarnessDiscoveryDetectResult } from './spi'

import type { AgentState, PaneRef } from '../types'

export type { AgentState, PaneRef } from '../types'

export type AgentSession = {
  /** Stable across scans: `claude:<sessionId>` or `<kind>:<pid>`. */
  key: string
  kind: string
  name: string
  cwd: string
  pid: number
  /** When the session started, in ms since the epoch; 0 when not known. */
  startedAt: number
  state: AgentState
  detail?: string
  pane?: PaneRef
  /** Its terminal device and the program that shows it, for a session outside tmux. */
  tty?: string
  terminal?: string
  source: 'claude-agents' | 'process'
  /** Started in the background (`claude --bg`), as `claude agents --json` reports it. */
  background?: boolean
  /** Its short id, for `claude logs <id>` and `claude attach <id>`, when it runs in the background. */
  bgId?: string
  // provider part: the model and effort its command line names (`--model`), short and safe.
  model?: string
  effort?: string
}

/** `tty`: the terminal device the process runs on, as `/dev/ttys012`; absent when it has none. */
export type PsRow = { pid: number; ppid: number; tty?: string; args: string }

export type Settings = {
  intervalSeconds: number
  notify: boolean
  /**
   * More about notices, from `notify` written as an object. `sound`: what the speaking session
   * plays when it tells a notice (the person's own config only). `reminderMinutes`: a second
   * notice for a session still waiting this long; 0 is off.
   */
  notice: { sound: NoticeSound; reminderMinutes: number }
  stalledScans: number
  ignore: RegExp[]
  extraAgents: { kind: string; pattern: RegExp }[]
  waiting: RegExp[]
  working: RegExp[]
  /** The hierarchy resolvers to try, in order. */
  hierarchy: { order: string[]; nameScope?: RegExp }
  /** `typeOnOpen`: opening a session on the board sends the person's keys to it at once. `header`: show the header.
   * `input`: draw the board for a mouse, for keys, or (`auto`) for a mouse where the surface reports clicks. */
  board: { typeOnOpen: boolean; header: boolean; input: 'auto' | 'mouse' | 'keys' }
  /** Agent-to-agent messages via agent-messaging@1 SPI. `command` is deprecated and unused. */
  bus: { enabled: boolean; command?: string[]; pollSeconds: number }
  /** The policy a scope gets when its own config sets none. */
  coordination: Policy
}

export type NoticeSound = 'off' | 'chime' | 'speak'

export const TMUX_FORMAT =
  '#{session_name}\t#{window_index}\t#{pane_id}\t#{pane_pid}\t#{pane_dead}\t#{pane_current_path}'

const WAITING = [
  /Do you want to (proceed|make this edit|create|allow|run)/i,
  /\(y\/n\)/i,
  /\[y\/n\]/i,
  /Allow (command|this|the)/i,
  /Esc to cancel/i,
  /press enter to (confirm|continue)/i,
  /❯\s*1\.\s*Yes/,
]
const WORKING = [/esc to interrupt/i, /ctrl\+c to interrupt/i, /Working \(\d/]

// Non-Claude agents are found by the program a process runs. Claude sessions
// come from `agent-invocation@0.1` (falling back to `claude agents --json`), which already knows their state.
const BUILTIN_AGENTS: { kind: string; pattern: RegExp }[] = [
  { kind: 'codex', pattern: /^codex$/ },
  { kind: 'aider', pattern: /^aider$/ },
  { kind: 'gemini', pattern: /^gemini$/ },
  { kind: 'opencode', pattern: /^opencode$/ },
]
const RUNNERS = new Set(['node', 'bun', 'deno', 'python', 'python3', 'npx'])

export interface DiscoveredHarness {
  readonly id: string
  readonly binaries?: readonly string[]
  readonly detected: boolean
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Extract non-Claude process matcher patterns from a `harness-discovery@1` `detect` payload. */
export function harnessesFromDiscovery(result: HarnessDiscoveryDetectResult | undefined): DiscoveredHarness[] {
  if (!result || !result.harnesses || typeof result.harnesses !== 'object') return []
  const out: DiscoveredHarness[] = []
  for (const [id, info] of Object.entries(result.harnesses)) {
    if (!info || info.detected === false || id === 'claude') continue
    const binaries = Array.isArray(info.metadata?.binaries)
      ? info.metadata.binaries.filter((b): b is string => typeof b === 'string' && b.trim().length > 0)
      : undefined
    out.push({ id, binaries, detected: true })
  }
  return out
}

function discoveryPatterns(discovered: readonly DiscoveredHarness[] | undefined): { kind: string; pattern: RegExp }[] {
  if (!discovered?.length) return BUILTIN_AGENTS
  const out: { kind: string; pattern: RegExp }[] = []
  const seen = new Set<string>()
  for (const item of discovered) {
    if (!item.detected || !item.id || item.id === 'claude') continue
    const names = [item.id, ...(item.binaries ?? [])]
      .map(name => name.trim())
      .filter(name => /^[A-Za-z0-9._-]+$/.test(name))
    if (!names.length) continue
    out.push({ kind: item.id, pattern: new RegExp(`^(?:${names.map(escapeRegex).join('|')})$`) })
    seen.add(item.id)
  }
  for (const builtin of BUILTIN_AGENTS) {
    if (!seen.has(builtin.kind)) out.push(builtin)
  }
  return out
}

export function defaultSettings(): Settings {
  return {
    intervalSeconds: 30,
    notify: true,
    notice: { sound: 'off', reminderMinutes: 10 },
    stalledScans: 10,
    ignore: [],
    extraAgents: [],
    waiting: WAITING,
    working: WORKING,
    hierarchy: { order: ['config', 'name', 'folder'] },
    board: { typeOnOpen: true, header: true, input: 'auto' },
    bus: { enabled: true, pollSeconds: 15 },
    coordination: { ...DEFAULT_POLICY, candidates: [] },
  }
}

function basename(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return name.replace(/\.(m?js|cjs|py)$/, '')
}

/** Which agent program a command line runs: `codex`, or undefined. */
export function agentKindOf(args: string, settings: Settings, discovered?: readonly DiscoveredHarness[]): string | undefined {
  const tokens = args.trim().split(/\s+/)
  let program = basename(tokens[0] ?? '')
  if (RUNNERS.has(program) && tokens.length > 1) {
    const next = tokens.slice(1).find(token => !token.startsWith('-'))
    if (next) program = basename(next)
  }
  for (const { kind, pattern } of [...discoveryPatterns(discovered), ...settings.extraAgents]) {
    if (pattern.test(program)) return kind
  }
  return undefined
}

export function parseTmuxPanes(text: string): PaneRef[] {
  const panes: PaneRef[] = []
  for (const line of text.split('\n')) {
    const [session = '', window = '', paneId = '', panePid = '', dead = '', path = ''] = line.split('\t')
    if (!paneId || dead === '1') continue
    panes.push({ session, window, paneId, panePid: Number(panePid), path })
  }
  return panes
}

/** The process list, from `ps -axo pid=,ppid=,tty=,args=`. A list without the tty column is read too. */
export function parsePs(text: string): PsRow[] {
  const rows: PsRow[] = []
  for (const line of text.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)
    if (!match) continue
    const rest = match[3] ?? ''
    const column = /^(ttys?\d+|pts\/\d+|\?\?|\?|-)\s+(.*)$/.exec(rest)
    const device = column && /\d/.test(column[1] ?? '') ? `/dev/${column[1]}` : undefined
    rows.push({ pid: Number(match[1]), ppid: Number(match[2]), tty: device, args: column ? (column[2] ?? '') : rest })
  }
  return rows
}

/** The tmux pane a process runs in: the pane whose shell is its ancestor. */
export function paneOf(pid: number, ps: Map<number, PsRow>, panes: PaneRef[]): PaneRef | undefined {
  const byPid = new Map(panes.map(pane => [pane.panePid, pane]))
  let at: number | undefined = pid
  for (let hops = 0; at !== undefined && hops < 30; hops++) {
    const pane = byPid.get(at)
    if (pane) return pane
    at = ps.get(at)?.ppid
  }
  return undefined
}

function stateOfClaude(status: unknown): AgentState {
  const word = String(status ?? '').toLowerCase()
  if (word === 'waiting') return 'waiting'
  if (word === 'idle') return 'idle'
  if (/work|run|busy|think|active/.test(word)) return 'working'
  return 'unknown'
}

export function parseClaudeAgents(text: string): AgentSession[] {
  let list: unknown
  try {
    list = JSON.parse(text)
  } catch {
    return []
  }
  if (!Array.isArray(list)) return []
  const out: AgentSession[] = []
  for (const row of list) {
    if (!row || typeof row !== 'object') continue
    const item = row as Record<string, unknown>
    const id = String(item.sessionId ?? item.pid ?? '')
    if (!id) continue
    out.push({
      key: `claude:${id}`,
      kind: 'claude',
      name: String(item.name ?? id),
      cwd: String(item.cwd ?? ''),
      pid: Number(item.pid ?? 0),
      startedAt: Number(item.startedAt ?? 0) || 0,
      state: stateOfClaude(item.status),
      detail: typeof item.waitingFor === 'string' ? item.waitingFor : undefined,
      source: 'claude-agents',
      ...backgroundOf(item),
    })
  }
  return out
}

/** The longest log path kept. */

/**
 * Whether a row of `claude agents --json` is a background session (`claude --bg`), and the path of
 * its log. The reference names no field for either. Session records on disk say `kind: "bg"`, so
 * that is read, with the other spellings a later version might use. A log path is taken only as
 * an absolute path in a field named for a log; none is made up.
 */
/** A background session's short id: letters, digits, `-` and `_` only, as it goes on a command line. */
const BG_ID = /^[A-Za-z0-9_-]{1,64}$/

export function backgroundOf(item: Record<string, unknown>): { background?: true; bgId?: string } {
  const out: { background?: true; bgId?: string } = {}
  const kind = typeof item.kind === 'string' ? item.kind.toLowerCase() : ''
  if (kind === 'bg' || kind === 'background' || item.background === true || item.isBackground === true || item.bg === true) out.background = true
  // `claude agents --json` gives a background session a short `id`: `claude logs <id>` reads its log.
  if (out.background && typeof item.id === 'string' && BG_ID.test(item.id)) out.bgId = item.id
  return out
}

export function parseSpiSessions(sessions: readonly AgentInvocationSession[]): AgentSession[] {
  const out: AgentSession[] = []
  for (const item of sessions) {
    if (!item || typeof item !== 'object') continue
    const rawId = item.sessionId ?? item.id ?? (item.pid !== undefined ? String(item.pid) : '')
    if (!rawId) continue
    const kind = typeof item.kind === 'string' && item.kind !== 'background' && item.kind !== 'interactive'
      ? item.kind
      : typeof item.harness === 'string' && item.harness
        ? item.harness
        : 'claude'
    const key = typeof item.key === 'string' && item.key ? item.key : `${kind}:${rawId}`
    const background =
      item.background === true ||
      item.isBackground === true ||
      item.bg === true ||
      (typeof item.kind === 'string' && (item.kind.toLowerCase() === 'bg' || item.kind.toLowerCase() === 'background'))
    const bgId =
      typeof item.bgId === 'string' && BG_ID.test(item.bgId)
        ? item.bgId
        : background && typeof item.id === 'string' && BG_ID.test(item.id)
          ? item.id
          : undefined
    const startedAt =
      typeof item.startedAt === 'number'
        ? item.startedAt || 0
        : typeof item.startedAt === 'string'
          ? Date.parse(item.startedAt) || 0
          : 0
    out.push({
      key,
      kind,
      name: String(item.name ?? item.target ?? rawId),
      cwd: String(item.cwd ?? ''),
      pid: Number(item.pid ?? 0),
      startedAt,
      state: stateOfClaude(item.status),
      detail: typeof item.waitingFor === 'string' ? item.waitingFor : undefined,
      source: kind === 'claude' ? 'claude-agents' : 'process',
      ...(background ? { background: true as const } : {}),
      ...(bgId ? { bgId } : {}),
      ...(typeof item.model === 'string' ? { model: item.model } : {}),
      ...(typeof item.effort === 'string' ? { effort: item.effort } : {}),
    })
  }
  return out
}

/** Agent processes other than Claude, from the process list. The outermost one of a kind wins. */
export function findProcessAgents(rows: PsRow[], settings: Settings, discovered?: readonly DiscoveredHarness[]): AgentSession[] {
  const byPid = new Map(rows.map(row => [row.pid, row]))
  const kindOf = new Map<number, string>()
  for (const row of rows) {
    const kind = agentKindOf(row.args, settings, discovered)
    if (kind) kindOf.set(row.pid, kind)
  }
  const out: AgentSession[] = []
  for (const [pid, kind] of kindOf) {
    let at = byPid.get(pid)?.ppid
    let isInner = false
    for (let hops = 0; at !== undefined && hops < 30; hops++) {
      if (kindOf.get(at) === kind) {
        isInner = true
        break
      }
      at = byPid.get(at)?.ppid
    }
    if (isInner) continue
    out.push({
      key: `${kind}:${pid}`,
      kind,
      name: kind,
      cwd: '',
      pid,
      startedAt: 0,
      state: 'unknown',
      source: 'process',
      ...modelFromArgs(byPid.get(pid)?.args ?? '', kind), // provider part
    })
  }
  return out
}

/** Read the state of an agent from the last lines of its screen. */
export function classifyTail(tail: string, settings: Settings): { state: AgentState; detail?: string } {
  const lines = tail.split('\n').map(line => line.trimEnd()).filter(Boolean).slice(-25)
  const text = lines.join('\n')
  for (const pattern of settings.waiting) {
    const hit = pattern.exec(text)
    if (hit) return { state: 'waiting', detail: hit[0].slice(0, 60) }
  }
  for (const pattern of settings.working) if (pattern.test(text)) return { state: 'working' }
  return { state: lines.length ? 'idle' : 'unknown' }
}

export function fingerprint(text: string): string {
  let hash = 5381
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  return String(hash)
}

export function summaryLine(sessions: { key: string; state: AgentState }[], selfKey?: string): string | undefined {
  const others = sessions.filter(session => session.key !== selfKey)
  if (!others.length) return undefined
  const count = (state: AgentState) => others.filter(session => session.state === state).length
  const parts = [`${count('working')} working`, `${count('waiting')} waiting`, `${count('idle')} idle`]
  const unknown = count('unknown')
  if (unknown) parts.push(`${unknown} unknown`)
  return `agents: ${parts.join(', ')}`
}

function tail2(path: string): string {
  const parts = path.split('/').filter(Boolean)
  return parts.slice(-2).join('/')
}

/**
 * The name to show and look each session up by, by key. Sessions that share a
 * name (letter case aside) are told apart by start time: the oldest keeps the
 * name, the next is `name#2`, then `name#3`. A session with no start time comes
 * after those that have one; the key settles a tie. A number another session
 * already carries in its own name is skipped. The answer depends only on the
 * list, so every session that reads one snapshot shows the same names.
 */
export function displayNames(sessions: readonly { key: string; name: string; startedAt?: number }[]): Map<string, string> {
  const groups = new Map<string, { key: string; name: string; startedAt?: number }[]>()
  for (const session of sessions) {
    if (typeof session?.key !== 'string' || typeof session.name !== 'string') continue
    const id = session.name.toLowerCase()
    groups.set(id, [...(groups.get(id) ?? []), session])
  }
  const out = new Map<string, string>()
  for (const group of groups.values()) {
    const [first, ...rest] = [...group].sort(
      (a, b) => (a.startedAt || Infinity) - (b.startedAt || Infinity) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    )
    if (!first) continue
    out.set(first.key, first.name)
    let number = 2
    for (const session of rest) {
      while (groups.has(`${session.name}#${number}`.toLowerCase())) number++
      out.set(session.key, `${session.name}#${number++}`)
    }
  }
  return out
}

/** The sessions a person means by `wanted`: a display name, letter case aside. One at most, unless `wanted` is a shared plain name that no session keeps. */
export function findByDisplay<T extends { key: string; name: string; startedAt?: number }>(sessions: readonly T[], wanted: string): T[] {
  const names = displayNames(sessions)
  const target = wanted.trim().toLowerCase()
  return sessions.filter(session => (names.get(session.key) ?? session.name).toLowerCase() === target)
}

/** What a Claude session says of itself in its `session.state` event, as a state of the board. */
export function stateOfOwn(status: unknown): AgentState {
  return status === 'busy' ? 'working' : status === 'waiting' ? 'waiting' : status === 'idle' ? 'idle' : 'unknown'
}

export function formatSessions(sessions: AgentSession[], selfKey?: string): string {
  if (!sessions.length) return 'No agent sessions found.'
  const order: Record<AgentState, number> = { waiting: 0, working: 1, idle: 2, unknown: 3 }
  const names = displayNames(sessions)
  const shown = (session: AgentSession) => names.get(session.key) ?? session.name
  const rows = [...sessions].sort((a, b) => order[a.state] - order[b.state] || shown(a).localeCompare(shown(b)))
  const lines = rows.map(session => {
    const where = session.pane ? `tmux ${session.pane.session}:${session.pane.window} ${session.pane.paneId}` : 'no tmux'
    const self = session.key === selfKey ? ' (this session)' : ''
    const detail = session.detail ? ` [${session.detail}]` : ''
    const background = session.background ? ' (background)' : ''
    return `${session.state.padEnd(8)} ${session.kind.padEnd(8)} ${shown(session)}${self}${background}${detail}  ${where}  ${tail2(session.cwd || session.pane?.path || '')}`
  })
  return [`${sessions.length} agent session${sessions.length === 1 ? '' : 's'}`, ...lines].join('\n')
}
