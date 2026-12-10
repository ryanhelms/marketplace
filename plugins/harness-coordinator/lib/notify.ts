// One voice: which single session tells the person about an event. Pure, and
// decided from the shared snapshot and leases alone, so every session reaches
// the same answer without asking the others.

import { assign } from './roles'
import type { Lease, NoticeEvent, Snapshot } from '../types'

/** An event to tell the person about: its key, and the session it concerns. */
export type NoticeAbout = {
  key: string
  /** The key of the session the notice is about. */
  about: string
  /** That session's scope id. Absent: the scope the snapshot gives it. */
  scope?: string
}

export type NotifyInput = { snapshot: Snapshot; leases: Lease[]; selfKey: string | undefined; notice: NoticeAbout }

/** Keys in code-unit order: the same on every machine and in every locale. */
function lowest(keys: string[]): string | undefined {
  let least: string | undefined
  for (const key of keys) if (least === undefined || key < least) least = key
  return least
}

/**
 * The key of the one session that speaks for the notice:
 *
 * 1. the coordinator of the scope of the session it is about;
 * 2. else the coordinator of the nearest scope above that has one;
 * 3. else the session with the lowest key in that scope;
 * 4. else the session with the lowest key of all.
 *
 * A coordinator counts only while it is in the snapshot. The session the
 * notice is about is passed over at every step: it is busy asking. It speaks
 * only when it is the single session there is. No sessions: undefined.
 */
export function speakerFor(snapshot: Snapshot, leases: Lease[], notice: NoticeAbout): string | undefined {
  const list: unknown = snapshot?.sessions
  const sessions = (Array.isArray(list) ? list : []).filter(
    (member): member is { key: string; scope?: string } => typeof member?.key === 'string' && member.key !== '',
  )
  if (sessions.length === 0) return undefined
  const live = new Set(sessions.map(member => member.key))
  const about = typeof notice?.about === 'string' ? notice.about : ''
  const subject = sessions.find(member => member.key === about)
  const scope = typeof notice?.scope === 'string' ? notice.scope : subject?.scope

  if (scope !== undefined) {
    const { coordinators, parents } = assign(snapshot, Array.isArray(leases) ? leases : [])
    const seen = new Set<string>()
    for (let at: string | undefined = scope; at !== undefined && !seen.has(at); at = parents.get(at)) {
      seen.add(at)
      const key = coordinators.get(at)?.key
      if (key !== undefined && key !== about && live.has(key)) return key
    }
    const inScope = lowest(sessions.filter(member => member.scope === scope && member.key !== about).map(member => member.key))
    if (inScope !== undefined) return inScope
  }
  return lowest(sessions.filter(member => member.key !== about).map(member => member.key)) ?? lowest([...live])
}

/** Whether this session is the one that tells the person. True in exactly one session of the snapshot. */
export function shouldNotify(input: NotifyInput): boolean {
  if (typeof input?.selfKey !== 'string' || input.selfKey === '') return false
  return speakerFor(input.snapshot, input.leases, input.notice) === input.selfKey
}

// ---- Not saying the same thing twice ---------------------------------------

/** The notice keys told lately, oldest first. Survives JSON. */
export type Seen = { key: string; at: number }[]

/** The most keys a store keeps; the oldest go first. */
export const SEEN_LIMIT = 200

/**
 * Whether the notice is new, and the store to keep. A key told less than
 * `windowMs` ago is not new, and its time is not moved: an event that keeps
 * happening is told again once per window. Entries past the window are
 * forgotten, and so is an entry dated later than `now` (the clock was set
 * back). A store that is not a list counts as empty.
 */
export function dedupe(seen: Seen, notice: { key: string }, now: number, windowMs: number): { seen: Seen; isNew: boolean } {
  const window = Number.isFinite(windowMs) ? Math.max(0, windowMs) : 0
  const kept: Seen = []
  for (const item of Array.isArray(seen) ? seen.slice(-SEEN_LIMIT * 2) : []) {
    if (typeof item?.key !== 'string' || !Number.isFinite(item.at)) continue
    const age = now - item.at
    if (age >= 0 && age < window) kept.push({ key: item.key, at: item.at })
  }
  const key = typeof notice?.key === 'string' ? notice.key : ''
  const isNew = !kept.some(item => item.key === key)
  if (isNew && Number.isFinite(now)) kept.push({ key, at: now })
  return { seen: kept.slice(-SEEN_LIMIT), isNew }
}

// ---- One voice across sessions ---------------------------------------------
//
// The rule, in full. Every session must reach the same answer, and a notice
// must not be lost because the session meant to speak did not.
//
// 1. Only the scanning session finds notices. It compares its scan with the
//    snapshot before it and writes each notice into the new snapshot as an
//    event, with the one session that speaks for it (`speaker`). No session
//    works a notice out from what it has seen itself, so sessions that read the
//    snapshot at different times, or miss one, still agree.
// 2. The speaker is chosen by `speakerFor`, among the sessions that can speak:
//    those whose presence record says `voice` (they run a version of the plugin
//    that knows this rule, in a window a person uses, with notifying on). A
//    session on an older version is never chosen: it knows no events and
//    notifies by its old rule, each for itself, until it is updated.
// 3. The session the notice is about is passed over: it is the one waiting.
//    It is named only when no other session can speak, and then stays silent
//    about itself, as before: its own window already asks the person.
// 4. A speaker tells the person each event that names it and whose `n` is
//    above the last it handled, then records that `n` in its presence file
//    (`told`). The scanning session reads the presence files, so the next
//    snapshot shows the event as told.
// 5. An event that is not told is not dropped. When its speaker has left the
//    snapshot or can no longer speak, or `graceMs` has passed since it was
//    named, the scanning session names the next speaker, never one already
//    passed, and gives the event a higher `n`. A speaker that told the person
//    and ended before recording it causes one repeat; nothing is lost.
// 6. `n` is the time the speaker was named, made to rise strictly. It stays
//    in order when the event list is lost (an older version wrote the file).

/** How long the scanning session keeps an event in the snapshot. */
export const EVENT_KEEP_MS = 10 * 60_000
/** The most events a snapshot carries; the oldest go first. */
export const EVENT_LIMIT = 50

/** The snapshot with only the sessions that can speak, less those in `passed`. */
function voiced(snapshot: Snapshot, passed: readonly string[] = []): Snapshot {
  const able = new Set<string>()
  for (const item of Array.isArray(snapshot.presence) ? snapshot.presence : []) {
    if (item?.voice === true && typeof item.key === 'string' && !passed.includes(item.key)) able.add(item.key)
  }
  return { ...snapshot, sessions: snapshot.sessions.filter(member => able.has(member.key)) }
}

/** The session that speaks for a notice about `about`, among those that can; undefined when none can. */
export function voiceFor(snapshot: Snapshot, notice: { key: string; about: string }, passed: readonly string[] = []): string | undefined {
  const scope = snapshot.sessions.find(member => member.key === notice.about)?.scope
  return speakerFor(voiced(snapshot, passed), Array.isArray(snapshot.leases) ? snapshot.leases : [], { ...notice, scope })
}

/**
 * The events of the new snapshot: those of the one before that are still
 * young, with a new speaker where the old one did not tell (rule 5), then one
 * for each new notice. `snapshot` must carry the leases and presence records
 * of this scan. `sole`: name this session for everything, for a session that
 * shares no state folder.
 */
export function nextEvents(input: {
  previous: readonly NoticeEvent[] | undefined
  notices: readonly { key: string; about?: string; text: string }[]
  snapshot: Snapshot
  now: number
  graceMs: number
  sole?: string
}): NoticeEvent[] {
  const { snapshot, now } = input
  const before = (Array.isArray(input.previous) ? input.previous : []).filter(
    event => typeof event?.n === 'number' && typeof event.at === 'number' && now - event.at < EVENT_KEEP_MS && event.at <= now + 5000,
  )
  let last = before.reduce((most, event) => Math.max(most, event.n), 0)
  const rise = () => (last = Math.max(last + 1, now))
  const told = new Map<string, number>()
  const able = new Set<string>()
  for (const item of Array.isArray(snapshot.presence) ? snapshot.presence : []) {
    told.set(item.key, item.told ?? 0)
    if (item.voice === true) able.add(item.key)
  }
  const running = new Set(snapshot.sessions.map(member => member.key))
  const name = (notice: { key: string; about: string }, passed: readonly string[]) =>
    input.sole ?? voiceFor(snapshot, notice, passed)

  const out: NoticeEvent[] = before.map(event => {
    if (input.sole) return event
    if (event.speaker === undefined) {
      // Nobody could speak when it was found: a session that can may have come since.
      const speaker = name(event, event.passed ?? [])
      return speaker === undefined ? event : { ...event, speaker, n: rise() }
    }
    if ((told.get(event.speaker) ?? 0) >= event.n) return event
    const isGone = !running.has(event.speaker) || !able.has(event.speaker)
    if (!isGone && now - event.n < input.graceMs) return event
    const passed = [...(event.passed ?? []), event.speaker].slice(-16)
    const speaker = name(event, passed)
    // Nobody is left to ask: the event keeps its speaker, who may yet tell it.
    return speaker === undefined ? event : { ...event, speaker, passed, n: rise() }
  })
  for (const notice of input.notices) {
    const about = notice.about ?? notice.key.slice(0, Math.max(0, notice.key.lastIndexOf(':')))
    const event: NoticeEvent = { key: notice.key, about, text: notice.text, at: now, n: rise() }
    const speaker = name(event, [])
    if (speaker !== undefined) event.speaker = speaker
    out.push(event)
  }
  return out.slice(-EVENT_LIMIT)
}

/**
 * What this session tells the person from a snapshot: the events that name it
 * and that it has not handled, oldest first, and the `n` to record as handled.
 * An event about this session itself is handled without a word (rule 3).
 * `handled` absent: nothing was handled yet, so every event that names it counts.
 */
export function toTell(snapshot: Snapshot, selfKey: string | undefined, handled: number | undefined): { say: NoticeEvent[]; handled: number | undefined } {
  if (!selfKey) return { say: [], handled }
  let most = handled
  const say: NoticeEvent[] = []
  const events = [...(Array.isArray(snapshot.events) ? snapshot.events : [])].sort((a, b) => a.n - b.n)
  for (const event of events) {
    if (event.speaker !== selfKey || (handled !== undefined && event.n <= handled)) continue
    most = Math.max(most ?? 0, event.n)
    if (event.about !== selfKey) say.push(event)
  }
  return { say, handled: most }
}

// ---- scan part: a sound, a reminder, and the standing count -----------------

// A short two-note chime: 8-bit mono PCM WAV, 8 kHz, 0.22 s, made once and kept here as base64,
// so nothing is read from disk and no program is named.
const CHIME_WAV = [
  'UklGRgQHAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YeAGAACAqL63l2xKQVV8pLy4mnBNQlN4oLq4nXRRQ1F0',
  'nbi5oHhURE9xmbW5onxXRU5tlbO5pX9aR01qkbC5p4NeSExnjq24qYdhSktliqq3qoplTEtihqi2rI1oTktgg6W1rZBsUUtd',
  'gKG0rpNvU0tcfJ6yr5ZzVUxaeZuwr5h2WExYdpivsJt5W01Xc5WtsJ18Xk5WcJKrsJ+AYFBVbo6or6CDY1FUa4umr6KFZlNU',
  'aYikrqOIaVRTZ4WhraWLbFZTZYKfrKaNb1hTY4Ccq6eQclpUYX2ZqqeSdVxUYHqXqaiUd15VX3iUp6iWemFVXXWRpaiYfWNW',
  'XXOPpKiaf2VXXHGMoqibgmhZW26JoKedhGpaW2yHnqeeh21bW2uEnKafiW9dWmmCmqWgi3JeWmh/l6SgjXRgW2Z9laOhj3Zi',
  'W2V7k6KhkXlkXGR5kaGhk3tmXGN3jp+hlH1oXWJ1jJ6hlYBqXmFzipyhl4JsX2FxiJuhmIRuYGFwhpmgmYZwYWBuhJegmohy',
  'YmBtgpWfmol0ZGBrgJSem4t2ZWFqfpKdm414Z2FpfJCcnI56aGFoeo6bnJB8amJoeIyanJF+a2JndoqZnJJ/bWNmdYiYnJOB',
  'b2Rmc4eWnJSDcWVmcoWVm5WFcmZlcYOTm5WGdGdlcIGSmpaIdmhlb4CQmZeJd2lmbn6PmZeLeWtmbXyNmJeMe2xmbHuMl5eN',
  'fG1na3mKlpeOfm9na3iIlZePf3BoaneHlJeQgXFoanWFk5eRgnNpanSEkZeRhHRqanOCkJaShXZranKBj5aShndsanF/jpWT',
  'iHltanF+jJWTiXpuanB9i5STinxvam98ipOUi31wa296iJKUjH5xa255h5GUjX9zbG54hpGTjYF0bG13hJCTjoJ1bW12g4+T',
  'joN2bm11go6Tj4R3bm10gYySj4V5b210f4uSkIZ6cG1zfoqRkId7cW1yfYlufI2RhHNue4yRhXRueouRhnVueYqRh3ZueImR',
  'iHdud4iQiXhvdoeQiXlvdYaQinpvdYWQi3twdISPi3xwc4OPjH1xc4KOjH5xcoCOjX9ycn+NjYBycn+MjYFzcX6MjoJ0cX2L',
  'joN1cXyKjoR1cXuJjoV2cXqIjoV3cXmIjoZ4cXmHjod5cXiGjod5cXeFjYh6cneEjYl7cnaDjYl8cnaCjIp9c3WCjIp+c3WB',
  'jIt/dHSAi4uAdHR/i4uAdXR+iouBdXR9iYyCdnN9iYyDd3N8iIyDd3N7h4yEeHN7h4yFeXN6hoyFeXN5hYuGenR5hYuGe3R4',
  'hIuHfHR4g4uHfHR3gouIfXV3goqIfnV3gYqJfnV2gImJf3Z2f4mJgHZ2f4mJgXd2foiKgXd1fYiKgnh1fYeKgnh1fIaKg3l1',
  'fIaKhHl1e4WKhHp1e4WKhXt1eoSJhXt2eoOJhnx2eYOJhnx2eYKJhn12eIKJh353eIGIh353eICIh393eICIh4B4d3+HiIB4',
  'd3+HiIF4d36GiIF5d36GiIJ5d32GiIJ6d32FiIN6d3yFiIN7d3yEiIR7d3uEiIR8d3uDiIR8d3qDiIV9d3qCh4V9eHqCh4V+',
  'eHmBh4Z+eHmAh4Z/eHmAhoZ/eXl/hoaAeXl/hoaAeXh/hoeBenh+hYeBenh+hYeCenh9hIeCe3h9hIeCe3h8hIeDfHh8g4eD',
  'fHh8g4eDfXl7goaEfXl7goaEfXl7gYaEfnl7gYaFfnl6gYaFf3l6gIWFf3p6gIWFgHp6f4WFgHp6f4WFgHp6f4SFgXt6foSG',
  'gXt5foSGgXt5fYOGgnx5fYOGgnx5fYOGgnx6fIKFg316fIKFg316fIKFg356fIGFg356e4GFhH56e4GFhH96e4CFhH96e4CE',
  'hH97e3+EhIB7e3+EhIB7e3+EhIB7en+DhYF8en6DhYF8en6DhYF8en6DhYJ8en2ChYJ9en2ChYJ9e32ChIJ9e32BhIN+e3yB',
  'hIN+e3yBhIN+e3yBhIN/e3yAhIN/e3yAhIN/e3yAhIOAfHt/g4SAfHt/g4SAfHt/g4SAfHt/g4SBfHt+goSBfXt+goSBfXt+',
  'goSBfXt+goSCfXt9goSCfnt9gYSCfnt9gYSCfnt9gYOCfnx9gYOCf3x9gIODf3x8gIODf3x8gIODf3x8f4ODgHx8f4ODgHx8',
  'f4KDgH18f4KDgH18f4KDgX18foKDgX18foKDgX18foKDgX58foGDgX58foGDgX58fYGDgn58fYGDgn58fYCDgn98fYCDgn98',
  'fYCDgn98fYCCgn99fYCCgoB9fX+CgoB9fX+CgoB9fX+CgoB9fX+CgoB9fH+Cg4B9fH6Bg4F+fH6Bg4F+fX6BgoF+fX6BgoF+',
  'fX6Bgg==',
].join('')

/** What the speaking session plays when it tells a notice, as `$.audio` takes it. Undefined: nothing. */
export type NoticeSoundAction = { kind: 'chime'; clip: { base64: string; mime: 'audio/wav' } } | { kind: 'speak'; text: string }

/** The most characters spoken for one notice. */
export const SPOKEN_MAX = 80

/**
 * The sound for a notice. `chime`: the clip above. `speak`: one short line, the notice up to its
 * first colon (who needs you, not the detail), cut to `SPOKEN_MAX` characters, with control
 * characters taken out. It is passed to the engine's speech as an argument; no shell is involved.
 */
export function noticeSound(sound: unknown, notice: { text: string }): NoticeSoundAction | undefined {
  if (sound === 'chime') return { kind: 'chime', clip: { base64: CHIME_WAV, mime: 'audio/wav' } }
  if (sound !== 'speak') return undefined
  const text = typeof notice?.text === 'string' ? notice.text : ''
  const head = text.split(':')[0] ?? ''
  const line = head.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SPOKEN_MAX)
  return line ? { kind: 'speak', text: line } : undefined
}

/** Whether a notice key is about a wait: the first notice, or the reminder. */
export function isWaitKey(key: string): boolean {
  return key.endsWith(':waiting') || key.endsWith(':reminder')
}

/**
 * The wait notices this session told that should be taken back: the session they are about is no
 * longer waiting, or has gone. `told`: notice key to the key of the session it is about.
 */
export function toWithdraw(told: ReadonlyMap<string, string>, snapshot: Snapshot): string[] {
  const waiting = new Set(snapshot.sessions.filter(member => member.state === 'waiting').map(member => member.key))
  return [...told].filter(([, about]) => !waiting.has(about)).map(([key]) => key)
}

/** The one standing line: how many other sessions need the person. Undefined at zero. */
export function needLine(snapshot: Snapshot, selfKey: string | undefined): string | undefined {
  const count = snapshot.sessions.filter(member => member.key !== selfKey && member.state === 'waiting').length
  if (count === 0) return undefined
  return count === 1 ? '1 session needs you' : `${count} sessions need you`
}
