import { defaultSettings, type Settings } from './discover'
import type { Policy } from './model'

// Two optional JSON files, both read-only:
//   ~/.config/harness-coordinator/config.json   the person's own settings (source 'user')
//   <session folder or a parent>/.harness-coordinator.json   what the repo using this plugin wants
//                                                            (source 'repo')
// The repo file is laid over the person's. Neither is required.
//
// The two are NOT trusted alike. Any repository can ship a repo file, so cloning one and starting
// a session in it must not run anything or take a decision away from the person. A repo file is
// data only. These fields are read from the person's own file alone (see USER_ONLY below):
//   bus.command, bus.enabled, board.typeOnOpen, board.input, extraAgents, intervalSeconds,
//   coordination.confirmDispatch, coordination.spawn, notify.sound
// The caller says which layer is which: `mergeSettings(layers, sources)` and
// `scopeConfigOf(raw, base, 'repo')`. Without a source both keep their old behaviour, in which
// every layer is believed: that form is for tests and is not safe for a file read from a repo.
//
// Fields (all optional):
//   intervalSeconds, notify, stalledScans,
//   notify:       true | false, or { enabled, sound: "off" | "chime" | "speak", reminderMinutes }
//                 `sound`: what the session that tells a notice plays (person's file only).
//                 `reminderMinutes`: tell again about a session still waiting this long (0: never).
//   ignore:       [regex]  hide sessions whose name or folder matches
//   extraAgents:  [{ kind, pattern }]  more agent programs to find (matched on the program name)
//   waiting:      [regex]  screen text that means "needs you", added to the built-in list
//   working:      [regex]  screen text that means "busy", added to the built-in list
//   hierarchy:    { order: ["config", "name", "folder"], nameScope: regex }
//                 which resolvers place a session in a scope, tried in order. `nameScope` reads
//                 the scope from a session's name: its group named `scope`, or its first group
//   board:        { typeOnOpen: true, header: true }  opening a session on the board types into it
//                 at once; show the header
//   bus:          { enabled: true, command: ["node", "/path/to/agent-bus"], pollSeconds: 15 }
//                 agent-to-agent messages over the agent-bus plugin; `command` is found when absent
//   coordination: { mode, minSessions, candidates: [regex], spawn }  see Policy in model.ts
// The repo file may also say, about the sessions under its folder:
//   scope:        the name of the scope they belong to
//   coordinator:  [regex]  the name of the session that coordinates the scope
//   children:     [regex]  the names of the scopes beneath this one
// `scope`, `coordinator` and `children` speak for the one scope the file owns: the scope it
// names, or the scope rooted at its folder. `coordination` applies to every scope beneath it.

type Raw = {
  intervalSeconds?: unknown
  notify?: unknown
  stalledScans?: unknown
  ignore?: unknown
  extraAgents?: unknown
  waiting?: unknown
  working?: unknown
  hierarchy?: unknown
  board?: unknown
  bus?: unknown
  coordination?: unknown
  scope?: unknown
  coordinator?: unknown
  children?: unknown
}

/** Which file a layer of settings came from. */
export type Source = 'user' | 'repo'

/**
 * The fields only the person's own config may set, and why. A repo file that sets one is
 * ignored for that field.
 */
export const USER_ONLY: Record<string, string> = {
  'bus.command': 'It is a program the plugin runs at session start, for the inbox and for each send, and the wake-up tells the model to run it.',
  'bus.enabled': 'It starts that program and the wake-ups. A repo must not turn the person\'s bus on.',
  'board.typeOnOpen': 'It sends the person\'s keystrokes to another session as soon as one is opened.',
  'board.input': 'It changes which keys and clicks the board acts on.',
  extraAgents: 'It decides which running programs count as agents, and so which can be shown and driven.',
  intervalSeconds: 'It sets how often the plugin runs its scan commands on the person\'s machine.',
  'coordination.confirmDispatch': 'It removes the person\'s confirmation before a brief is sent to another session.',
  'coordination.spawn': 'It will decide whether sessions are started without asking.',
  'notify.sound': 'It makes the person\'s machine play a sound or speak aloud.',
}

const MAX_PATTERN = 200

/** The repeat at `at` in `source`: how long it is and whether it can repeat more than once. */
function repeatAt(source: string, at: number): { length: number; many: boolean } | undefined {
  const char = source[at]
  if (char === '*' || char === '+') return { length: 1, many: true }
  if (char === '?') return { length: 1, many: false }
  if (char !== '{') return undefined
  const hit = /^\{(\d+)(?:(,)(\d*))?\}/.exec(source.slice(at))
  if (!hit) return undefined
  const max = hit[2] ? (hit[3] ? Number(hit[3]) : Infinity) : Number(hit[1])
  return { length: hit[0].length, many: max > 1 }
}

/**
 * Whether a pattern from a config file is safe to compile and run on every scan. It rejects
 * the shapes that can take exponential time on a short text:
 *   - a repeated group that holds a repeat: `(a+)+`, `(a*)*`, `([a-z]+){2,}`
 *   - a repeated group that holds alternatives: `(a|aa)+`
 *   - a backreference: `\1`, `\k<name>`
 * and anything over 200 characters. It is a check of shape, not a proof: it also turns away some
 * harmless patterns (`(a|b)+`: write `[ab]+`), and it does not catch every slow pattern.
 */
export function isSafePattern(source: unknown): source is string {
  if (typeof source !== 'string' || source.length > MAX_PATTERN) return false
  // One frame per open group: does it hold a repeat, or alternatives?
  const open: { repeat: boolean; alt: boolean }[] = []
  for (let at = 0; at < source.length; at++) {
    const char = source[at]
    if (char === '\\') {
      const next = source[at + 1] ?? ''
      if (/[1-9]/.test(next) || (next === 'k' && source[at + 2] === '<')) return false
      at++
      continue
    }
    if (char === '[') {
      // A character class: nothing in it repeats or groups.
      for (at++; at < source.length && source[at] !== ']'; at++) if (source[at] === '\\') at++
      continue
    }
    if (char === '(') {
      open.push({ repeat: false, alt: false })
      continue
    }
    const top = open[open.length - 1]
    if (char === '|') {
      if (top) top.alt = true
      continue
    }
    if (char === ')') {
      const group = open.pop()
      if (!group) continue
      const repeat = repeatAt(source, at + 1)
      if (repeat?.many && (group.repeat || group.alt)) return false
      const outer = open[open.length - 1]
      if (outer) {
        outer.repeat ||= group.repeat || repeat?.many === true
        outer.alt ||= group.alt
      }
      if (repeat) at += repeat.length
      continue
    }
    const repeat = repeatAt(source, at)
    if (repeat) {
      if (repeat.many && top) top.repeat = true
      at += repeat.length - 1
    }
  }
  return true
}

function regexes(value: unknown): RegExp[] {
  if (!Array.isArray(value)) return []
  const out: RegExp[] = []
  for (const item of value) {
    // A pattern that could stall the scan is skipped like a bad one.
    if (!isSafePattern(item)) continue
    try {
      out.push(new RegExp(item, 'i'))
    } catch {
      // A bad pattern is skipped, not fatal.
    }
  }
  return out
}

function strings(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0 && item.length <= 200)
}

/** Strings that will be compiled as patterns later (by `matches` in model.ts): only the safe ones. */
function patterns(value: unknown): string[] {
  return strings(value).filter(isSafePattern)
}

/**
 * A policy from a config's `coordination` field, laid over `base`. Unknown values keep the base.
 * `trusted`: the field comes from the person's own config. Only then may it set `spawn` and
 * `confirmDispatch` (see USER_ONLY); from anywhere else those two keep the base's value. The
 * default is not trusted.
 */
export function policyOf(value: unknown, base: Policy, options: { trusted?: boolean } = {}): Policy {
  const trusted = options.trusted === true
  const out: Policy = { ...base, candidates: [...base.candidates] }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out
  const raw = value as Record<string, unknown>
  if (raw.mode === 'off' || raw.mode === 'suggest' || raw.mode === 'auto') out.mode = raw.mode
  if (typeof raw.minSessions === 'number') out.minSessions = Math.max(1, Math.floor(raw.minSessions))
  if (trusted && (raw.spawn === 'never' || raw.spawn === 'ask' || raw.spawn === 'auto')) out.spawn = raw.spawn
  if (trusted && typeof raw.confirmDispatch === 'boolean') out.confirmDispatch = raw.confirmDispatch
  out.candidates.push(...patterns(raw.candidates))
  return out
}

/**
 * What a repo file says about the sessions under its folder.
 *
 * Pass `'repo'` as `source` for a file read from a repository: its `coordination` may then set
 * `mode`, `minSessions` and `candidates` only, and `confirmDispatch` and `spawn` stay as `base`
 * (the person's own settings) has them. Without `source` the file is believed in full, as
 * before: that form is not safe for a file a repository ships.
 */
export function scopeConfigOf(
  raw: Raw,
  base: Policy,
  source?: Source,
): { scope?: string; declared: string[]; children: string[]; policy: Policy } {
  const scope = typeof raw.scope === 'string' && raw.scope.length <= 80 ? raw.scope.trim() : ''
  return {
    scope: scope || undefined,
    declared: patterns(raw.coordinator),
    children: patterns(raw.children),
    policy: policyOf(raw.coordination, base, { trusted: source !== 'repo' }),
  }
}

export type { Raw }

/**
 * The settings made on the install screen (the manifest's `userConfig`), as a layer of the
 * person's own settings. Only the fields given are set; anything else is left to the files.
 * Values outside each field's options are ignored.
 */
export function rawFromOptions(options: unknown): Raw {
  const given = options && typeof options === 'object' && !Array.isArray(options) ? (options as Record<string, unknown>) : {}
  const raw: Raw = {}
  const notify: { enabled?: boolean; sound?: string; reminderMinutes?: number } = {}
  if (given.notifications === 'on' || given.notifications === 'off') notify.enabled = given.notifications === 'on'
  if (given.sound === 'off' || given.sound === 'chime' || given.sound === 'speak') notify.sound = given.sound
  if (typeof given.reminder === 'string' && /^(0|10|20|30|60)$/.test(given.reminder)) notify.reminderMinutes = Number(given.reminder)
  if (Object.keys(notify).length) raw.notify = notify
  if (typeof given.scan_seconds === 'string' && /^(15|30|60|120)$/.test(given.scan_seconds)) raw.intervalSeconds = Number(given.scan_seconds)
  return raw
}

export function parseRaw(text: string): Raw {
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
  } catch {
    return {}
  }
}

/**
 * The settings from the config layers, each laid over the one before.
 *
 * `sources` says where each layer came from, by position. With it, a layer is the person's own
 * only when its entry is exactly `'user'`; any other layer, one with no entry too, is a repo
 * layer and cannot set the USER_ONLY fields. Always pass it for layers read from files.
 *
 * Without `sources` every layer is believed, as before. That form is for layers written in code
 * (tests); it is not safe for a file a repository ships.
 */
export function mergeSettings(layers: Raw[], sources?: readonly (Source | undefined)[]): Settings {
  const out = defaultSettings()
  for (const [index, raw] of layers.entries()) {
    // The person's own layer may set the USER_ONLY fields. A repo layer may not.
    const own = sources === undefined || sources[index] === 'user'
    if (own && typeof raw.intervalSeconds === 'number') out.intervalSeconds = Math.min(3600, Math.max(5, raw.intervalSeconds))
    if (typeof raw.notify === 'boolean') out.notify = raw.notify
    // scan part: `notify` as an object. An older version reads only a boolean, and ignores this.
    const notify = raw.notify as { enabled?: unknown; sound?: unknown; reminderMinutes?: unknown } | undefined
    if (notify && typeof notify === 'object' && !Array.isArray(notify)) {
      if (typeof notify.enabled === 'boolean') out.notify = notify.enabled
      if (own && (notify.sound === 'off' || notify.sound === 'chime' || notify.sound === 'speak')) out.notice = { ...out.notice, sound: notify.sound }
      if (typeof notify.reminderMinutes === 'number' && Number.isFinite(notify.reminderMinutes)) {
        out.notice = { ...out.notice, reminderMinutes: Math.min(24 * 60, Math.max(0, Math.floor(notify.reminderMinutes))) }
      }
    }
    if (typeof raw.stalledScans === 'number') out.stalledScans = Math.max(2, Math.floor(raw.stalledScans))
    out.ignore.push(...regexes(raw.ignore))
    out.waiting = [...out.waiting, ...regexes(raw.waiting)]
    out.working = [...out.working, ...regexes(raw.working)]
    out.coordination = policyOf(raw.coordination, out.coordination, { trusted: own })
    const board = raw.board as { typeOnOpen?: unknown; header?: unknown; input?: unknown } | undefined
    if (board && typeof board === 'object') {
      if (own && typeof board.typeOnOpen === 'boolean') out.board.typeOnOpen = board.typeOnOpen
      if (typeof board.header === 'boolean') out.board.header = board.header
      if (own && (board.input === 'auto' || board.input === 'mouse' || board.input === 'keys')) out.board.input = board.input
    }
    const bus = raw.bus as { enabled?: unknown; command?: unknown; pollSeconds?: unknown } | undefined
    if (bus && typeof bus === 'object') {
      if (own && typeof bus.enabled === 'boolean') out.bus.enabled = bus.enabled
      const command = strings(bus.command)
      if (own && command.length) out.bus.command = command
      if (typeof bus.pollSeconds === 'number') out.bus.pollSeconds = Math.min(600, Math.max(5, bus.pollSeconds))
    }
    const hierarchy = raw.hierarchy as { order?: unknown; nameScope?: unknown } | undefined
    if (hierarchy && typeof hierarchy === 'object') {
      const order = strings(hierarchy.order)
      if (order.length) out.hierarchy.order = order
      const [nameScope] = regexes([hierarchy.nameScope])
      if (nameScope) out.hierarchy.nameScope = nameScope
    }
    if (own && Array.isArray(raw.extraAgents)) {
      for (const item of raw.extraAgents as { kind?: unknown; pattern?: unknown }[]) {
        if (typeof item?.kind !== 'string' || !isSafePattern(item?.pattern)) continue
        try {
          out.extraAgents.push({ kind: item.kind, pattern: new RegExp(item.pattern) })
        } catch {
          // skipped
        }
      }
    }
  }
  return out
}

/** The folders to look in for the repo file: the session folder and up to four parents. */
export function repoConfigPaths(cwd: string): string[] {
  const parts = cwd.split('/').filter(Boolean)
  const paths: string[] = []
  for (let up = 0; up < 5 && parts.length - up >= 0; up++) {
    paths.push(`/${parts.slice(0, parts.length - up).join('/')}/.harness-coordinator.json`.replace('//', '/'))
  }
  return paths
}
