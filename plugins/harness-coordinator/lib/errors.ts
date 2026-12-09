// A small error log. Pure and bounded: the caller notes each failure it would
// otherwise swallow, and the board can say what went wrong. Nothing here
// reads a clock or writes a file.

/** One distinct problem: where it happened, what it said, how often, and when. */
export type ErrorEntry = { where: string; what: string; count: number; first: number; last: number }

/** The entries, the least recently seen first. Survives JSON. */
export type ErrorLog = ErrorEntry[]

export const LIMITS = {
  /** The most entries a log keeps; the least recently seen go first. */
  entries: 50,
  /** The most characters of a `what`. */
  what: 200,
  /** The most characters of a `where`. */
  where: 40,
  /** The most characters of a thrown value that are looked at. */
  examined: 2000,
  /** A longer text is not parsed as a log. */
  json: 256_000,
  /** `summary` counts the problems seen in this long. */
  recentMs: 10 * 60_000,
}

const HIDDEN = '[hidden]'

/** At most `limit` characters, never half a surrogate pair. */
function cut(text: string, limit: number): string {
  if (text.length <= limit) return text
  const code = text.charCodeAt(limit - 1)
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? limit - 1 : limit)
}

/** One line with no control characters: each run of them and of spaces becomes one space. */
function plain(text: string): string {
  return text.replace(/[\u0000-\u0020\u007f-\u009f\u2028\u2029]+/g, ' ').trim()
}

/**
 * Takes out what should not be shown or stored:
 *
 * - A home folder at the start of a path (`/Users/<name>`, `/home/<name>`,
 *   `C:\Users\<name>`) becomes `~`.
 * - A run of 24 or more letters, digits and `+ / _ -` becomes `[hidden]`
 *   when it holds a digit: a hex or base64 run. It stays when it is a path
 *   (it starts with `/`, or follows `~` or `.`, and no segment has 24
 *   characters) or holds no digit (words joined by hyphens).
 */
function scrub(text: string): string {
  return text
    .replace(/(^|[^\w.\-/\\])\/(?:Users|home)\/[^/\s:'"`]+/g, '$1~')
    .replace(/(^|[^\w.\-/\\])[A-Za-z]:\\Users\\[^\\\s:'"`]+/g, '$1~')
    .replace(/[A-Za-z0-9+/_-]{24,}={0,2}/g, (run: string, offset: number, all: string) => {
      const before = offset > 0 ? all[offset - 1] : ''
      const isPath = (run[0] === '/' || before === '~' || before === '.') && run.split('/').every(part => part.length < 24)
      return isPath || !/[0-9]/.test(run) ? run : HIDDEN
    })
}

function cleanWhat(value: unknown): string {
  const text = typeof value === 'string' ? value : ''
  return cut(plain(scrub(plain(cut(text, LIMITS.examined)))), LIMITS.what) || 'unknown error'
}

function cleanWhere(value: unknown): string {
  const text = typeof value === 'string' ? value : ''
  return cut(plain(cut(text, LIMITS.examined)).replace(/[^\w.:-]+/g, '-'), LIMITS.where) || 'unknown'
}

const timeOf = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)

/**
 * A thrown value as one safe line: its message, with no stack, no home
 * folder and nothing that looks like a secret. See `scrub`. Never throws,
 * whatever it is given.
 */
export function describe(error: unknown): string {
  let text = ''
  try {
    if (typeof error === 'string') text = error
    else if (error instanceof Error) {
      const name = typeof error.name === 'string' && error.name !== 'Error' ? `${cut(error.name, 60)}: ` : ''
      text = `${name}${typeof error.message === 'string' ? error.message : ''}`
    } else if (typeof error === 'object' && error !== null) {
      const { message, code } = error as Record<string, unknown>
      if (typeof message === 'string') text = message
      else if (typeof code === 'string' || typeof code === 'number') text = `error code ${String(code)}`
    } else if (typeof error === 'number' || typeof error === 'boolean' || typeof error === 'bigint') text = String(error)
  } catch {
    text = ''
  }
  // The first line that says something: a stack, when a message carries one, follows it.
  const first = cut(text, LIMITS.examined)
    .split(/[\r\n\u2028\u2029]+/)
    .find(line => line.trim() !== '')
  // The engine wraps a refused call as `HooksError: <plugin>: $.<call>: <why>`; the why is what to show.
  return cleanWhat((first ?? '').replace(ENGINE_WRAP, ''))
}

const ENGINE_WRAP = /^\s*HooksError: [\w.@/-]+: \$\.[\w.]+: /

function sorted(entries: ErrorEntry[]): ErrorLog {
  return entries.sort((a, b) => a.last - b.last).slice(-LIMITS.entries)
}

/** The entries of anything, cleaned: what is not an entry is left out, and two with the same `where` and `what` become one. */
function cleanLog(value: unknown): ErrorLog {
  if (!Array.isArray(value)) return []
  const byId = new Map<string, ErrorEntry>()
  for (const item of value.slice(-LIMITS.entries * 4)) {
    try {
      if (typeof item !== 'object' || item === null) continue
      const raw = item as Record<string, unknown>
      const last = timeOf(raw.last) ?? timeOf(raw.first)
      if (last === undefined || typeof raw.where !== 'string' || typeof raw.what !== 'string') continue
      const first = Math.min(timeOf(raw.first) ?? last, last)
      const count = typeof raw.count === 'number' && Number.isFinite(raw.count) ? Math.min(Math.max(1, Math.floor(raw.count)), 1e9) : 1
      const entry: ErrorEntry = { where: cleanWhere(raw.where), what: cleanWhat(raw.what), count, first, last }
      const id = `${entry.where}\n${entry.what}`
      const same = byId.get(id)
      byId.set(
        id,
        same
          ? { ...same, count: Math.min(same.count + entry.count, 1e9), first: Math.min(same.first, first), last: Math.max(same.last, last) }
          : entry,
      )
    } catch {
      // An entry that cannot be read is left out.
    }
  }
  return sorted([...byId.values()])
}

/**
 * The log with one more failure. `where`: a short name from the caller's own
 * fixed list (`scan.claude`, `bus.send`). `what`: one line, cleaned as
 * `describe` cleans it and cut to 200 characters. The same `where` and `what`
 * again adds to that entry's count and moves its `last`. At most 50 entries.
 * A failure with no usable time takes the latest time in the log.
 */
export function note(log: ErrorLog, failure: { where: string; what: string; at: number }): ErrorLog {
  const entries = cleanLog(log)
  const latest = entries.reduce((most, entry) => Math.max(most, entry.last), 0)
  const at = timeOf(failure?.at) ?? latest
  const where = typeof failure?.where === 'string' ? failure.where : ''
  const what = typeof failure?.what === 'string' ? failure.what : ''
  return cleanLog([...entries, { where, what, count: 1, first: at, last: at }])
}

/** The log without the entries last seen `maxAgeMs` or longer ago. An entry dated later than `now` stays. */
export function prune(log: ErrorLog, now: number, maxAgeMs: number): ErrorLog {
  return cleanLog(log).filter(entry => !(now - entry.last >= maxAgeMs))
}

export type ErrorSummary = {
  /** Distinct problems seen in the last ten minutes. */
  count: number
  latest: ErrorEntry
  /** The board's line. */
  text: string
}

/** What a "problems" line says: how many distinct problems the last ten minutes had, and the latest. None: undefined. */
export function summary(log: ErrorLog, now: number): ErrorSummary | undefined {
  const recent = cleanLog(log).filter(entry => now - entry.last < LIMITS.recentMs)
  const latest = recent[recent.length - 1]
  if (!latest) return undefined
  const times = latest.count > 1 ? ` (${latest.count} times)` : ''
  const lead = recent.length === 1 ? '1 problem' : `${recent.length} problems, latest`
  return { count: recent.length, latest, text: `${lead}: ${latest.where}: ${latest.what}${times}` }
}

export function toJson(log: ErrorLog): string {
  return JSON.stringify({ version: 1, entries: cleanLog(log) })
}

/** The log in a text. Total: any text, or anything that is no text, gives a log, empty when nothing in it can be used. */
export function fromJson(text: unknown): ErrorLog {
  if (typeof text !== 'string' || text.length > LIMITS.json) return []
  try {
    const value: unknown = JSON.parse(text)
    if (Array.isArray(value)) return cleanLog(value)
    if (typeof value === 'object' && value !== null) return cleanLog((value as Record<string, unknown>).entries)
  } catch {
    // Not JSON: no log.
  }
  return []
}
