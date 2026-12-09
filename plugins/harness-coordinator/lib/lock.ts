// One scanner: a timed lock, as pure decisions. The caller keeps the lock
// record in a file and writes it with compare-and-set (create only when there
// is no file, replace only when the file is unchanged since it was read). The
// session whose write lands scans; the others read the snapshot.
//
// The holder scans once per interval and renews its lock each time. A holder
// that stops renewing loses the lock when the record passes `until`, and the
// first session to try after that takes it. Each session waits a part of
// `SPREAD` of an interval first, set by its own `jitter`, so that they do not
// all try in the same millisecond.

/** `by`: the holder's session key. `at`: when it last took or renewed the lock. `until`: when the lock lapses. */
export type Lock = { by: string; at: number; until: number }

export type ScanDecision =
  /** Write `write` under `condition`; scan only if the write lands. */
  | { kind: 'scan'; write: Lock; condition: 'create' | 'replace' }
  /** Nothing to do for `ms`. */
  | { kind: 'wait'; ms: number }
  /** Another session holds the lock: read the snapshot it writes. */
  | { kind: 'read'; by: string; until: number }

export type ScanInput = {
  /**
   * The lock file's parsed content. `undefined`: there is no file, so a write
   * is `create`. Anything else, well formed or not: there is a file, so a
   * write is `replace`, against the version the content was read at.
   */
  lock: unknown
  selfKey: string
  now: number
  intervalMs: number
  /** In [0, 1), from the caller. The same number for one session works as well as a new one per call. */
  jitter: number
}

/** A lock lapses this many intervals after its last renewal: half an interval of grace for a late timer. */
export const HOLD_INTERVALS = 1.5
/** Takeovers and reads are spread over this part of an interval. */
export const SPREAD = 0.25
/** How far ahead of this session's clock a lock's date may be. Further ahead, the clock was set back: the lock is stale. */
export const CLOCK_SLACK_MS = 5000
/** An interval is never taken as shorter than this. */
export const MIN_INTERVAL_MS = 1000

const MAX_KEY = 300

/** The record when it is a lock; anything else is `undefined` and is treated as no lock. */
export function parseLock(value: unknown): Lock | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  try {
    const { by, at, until } = value as Record<string, unknown>
    if (typeof by !== 'string' || by === '' || by.length > MAX_KEY) return undefined
    if (typeof at !== 'number' || !Number.isFinite(at) || typeof until !== 'number' || !Number.isFinite(until)) return undefined
    if (until < at) return undefined
    return { by, at, until }
  } catch {
    return undefined
  }
}

const intervalOf = (intervalMs: number): number =>
  Number.isFinite(intervalMs) ? Math.max(MIN_INTERVAL_MS, Math.floor(intervalMs)) : 30_000

const jitterOf = (jitter: number): number => (Number.isFinite(jitter) ? Math.min(Math.max(jitter, 0), 0.999999) : 0)

const spreadOf = (interval: number, jitter: number): number => Math.floor(interval * SPREAD * jitterOf(jitter))

/**
 * When the lock lapses, as this session reads it. A record that claims more
 * than four intervals is cut to four, so that one bad `until` cannot stop
 * scanning for long.
 */
function lapseOf(lock: Lock, interval: number): number {
  return Math.min(lock.until, lock.at + 4 * interval)
}

function fresh(selfKey: string, now: number, interval: number): Lock {
  return { by: selfKey, at: now, until: now + Math.floor(interval * HOLD_INTERVALS) }
}

/**
 * What this session does now.
 *
 * - No lock, a malformed one, or one dated more than `CLOCK_SLACK_MS` ahead:
 *   `scan` at once. Compare-and-set lets one session win.
 * - This session's own lock: `scan` and renew once an interval has passed
 *   since `at`; `wait` until then.
 * - Another session's lock, not lapsed: `read`.
 * - Another session's lock, lapsed or released: `scan` once the takeover
 *   moment has come, `wait` until then. The moment is the later of the lapse
 *   and one interval after `at`, plus this session's share of the spread.
 *
 * A session with no key never scans: it gets `read`, or `wait` for one
 * interval when no one holds the lock.
 */
export function decideScan(input: ScanInput): ScanDecision {
  const interval = intervalOf(input.intervalMs)
  const now = input.now
  const selfKey = typeof input.selfKey === 'string' ? input.selfKey : ''
  const condition = input.lock === undefined ? 'create' : 'replace'
  const lock = parseLock(input.lock)
  const isUsable = lock !== undefined && lock.at <= now + CLOCK_SLACK_MS

  if (selfKey === '') {
    return isUsable && now < lapseOf(lock, interval) ? { kind: 'read', by: lock.by, until: lapseOf(lock, interval) } : { kind: 'wait', ms: interval }
  }
  if (!isUsable) return { kind: 'scan', write: fresh(selfKey, now, interval), condition }

  const lapse = lapseOf(lock, interval)
  if (lock.by === selfKey && now < lapse) {
    const due = lock.at + interval
    return now >= due ? { kind: 'scan', write: fresh(selfKey, now, interval), condition } : { kind: 'wait', ms: due - now }
  }
  if (now < lapse) return { kind: 'read', by: lock.by, until: lapse }
  // Lapsed, or released. This session's own lapsed lock is taken like anyone's, without the spread.
  const due = Math.max(lapse, lock.at + interval) + (lock.by === selfKey ? 0 : spreadOf(interval, input.jitter))
  return now >= due ? { kind: 'scan', write: fresh(selfKey, now, interval), condition } : { kind: 'wait', ms: due - now }
}

/**
 * How long the caller's timer sleeps before it reads the lock and decides
 * again, in ms: 0 when there is a scan to try now, never more than one
 * interval.
 *
 * While another session holds the lock, a reader wakes shortly after the
 * holder's next scan is due, to read the new snapshot. Once that moment has
 * passed with no renewal, it wakes at its takeover moment.
 */
export function nextDelay(input: ScanInput): number {
  const interval = intervalOf(input.intervalMs)
  const decision = decideScan(input)
  if (decision.kind === 'scan') return 0
  if (decision.kind === 'wait') return Math.min(interval, Math.max(1, Math.ceil(decision.ms)))
  const lock = parseLock(input.lock) as Lock
  const spread = spreadOf(interval, input.jitter)
  const renewal = lock.at + interval + spread
  const takeover = Math.max(decision.until, lock.at + interval) + spread
  const wake = renewal > input.now ? renewal : takeover
  return Math.min(interval, Math.max(1, Math.ceil(wake - input.now)))
}

/**
 * The record to write when this session gives the lock up, or `undefined`
 * when the lock is not its own and nothing is written. The record lapses at
 * once and keeps `at`, so the next scan stays due one interval after the last
 * one. Write it with `replace`.
 */
export function release(lock: unknown, selfKey: string): Lock | undefined {
  const mine = parseLock(lock)
  if (!mine || mine.by !== selfKey) return undefined
  return { by: mine.by, at: mine.at, until: mine.at }
}
