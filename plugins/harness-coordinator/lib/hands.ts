// Driving a Claude session from inside it. The plugin runs in every session,
// so the board's session can hand the target's copy an instruction, and the
// target's copy applies it to its own session. Pure: the instructions, how
// they are told from other messages, and how a held request is described.
//
// The channel is the engine's own between sessions. The name on a message is
// only a claim, so every instruction is signed (lib/sign.ts) with a secret
// from the plugin's state folder, which only this person's processes can read.
// The secret itself never travels. The signature also covers who the
// instruction is for, who sent it, when, and a nonce: one made for another
// session, an old one, or one already taken is refused.

import type { HeldRequest } from '../types'
import { MAX_AGE_MS, MAX_SKEW_MS, NOTHING_SEEN, sign, verify, type Refusal, type Seen } from './sign'

export const MARK = 'harness-coordinator:'

/** A request the target is holding for an answer, as the board shows it. */
// `title`: the tool for a permission request, the question's text for a question.
// `options`: the answers that can be given; a permission request has `allow` and `deny`.
export type Held = HeldRequest

// Who sent an instruction is not a field of it: the receiver takes the sender the signature covers.
export type Instruction =
  /** The board shows this session: hold its requests. Repeated while it is shown. */
  | { op: 'watch' }
  | { op: 'unwatch' }
  /** Submit a prompt. */
  | { op: 'submit'; text: string }
  /** Interrupt the running turn. */
  | { op: 'abort' }
  /** Answer the request held under `id`. */
  | { op: 'answer'; id: string; value: string }
  /** From the target to the board: what it is doing, and what it holds. `declined`: it will not be watched. */
  | { op: 'state'; status: string; waitingFor?: string; held: Held | null }

/** How long a request is held before it goes to the engine's own dialog. */
export const HOLD_MS = 120_000
/** A watch lasts this long after its last repeat. */
export const WATCH_MS = 30_000
export const KEEPALIVE_MS = 10_000
/** After `Stop being watched`, the session ignores that board's watch for this long. */
export const DECLINE_MS = 600_000
const MAX_TEXT = 20_000

/** What the signature covers beside the instruction. */
export type Route = {
  /** The session id the instruction is for. */
  to: string
  /** The sender's session id. */
  from: string
  /** When it was made, in milliseconds. */
  at: number
  /** A string this sender has not used before. */
  nonce: string
}

/**
 * A nonce that needs no randomness: the sender, the time and a count kept
 * since the plugin loaded. The signature covers it, so nobody else can make one.
 */
export function nonceOf(from: string, at: number, count: number): string {
  return `${from}.${Math.max(0, Math.floor(at)).toString(36)}.${Math.max(0, Math.floor(count)).toString(36)}`.slice(-120)
}

/**
 * The message to send for an instruction. It does not contain the secret.
 * Throws a TypeError when the secret is empty or the route is not usable.
 */
export function encode(secret: string, instruction: Instruction, route: Route): string {
  return sign(secret, { instruction, to: route.to, from: route.from, at: route.at, nonce: route.nonce })
}

const text = (value: unknown, max = 200): value is string => typeof value === 'string' && value.length > 0 && value.length <= max

/** Why a message is not obeyed. `bad-shape`: signed by us, but not an instruction this version knows. */
export type Refused = Refusal | 'bad-shape'

export type Expected = {
  /** The receiving session's own id. */
  to: string
  /** The receiver's clock, in milliseconds. */
  now: number
  /** The nonces accepted so far. Keep the store the answer carries. */
  seen: Seen
  maxAgeMs?: number
  maxSkewMs?: number
}

export type Decoded =
  | { ok: true; instruction: Instruction; /** The sender the signature covers. */ from: string; at: number; seen: Seen }
  | {
      ok: false
      reason: Refused
      /** With `bad-signature`: the fingerprint of the sender's secret, which is not ours. */
      otherKey?: string
      /** With `bad-shape`: the store to keep, because the message's nonce was taken. */
      seen?: Seen
    }

/**
 * The instruction in a message and who sent it, or why it is refused. A
 * message may arrive wrapped in other text; the instruction is the JSON after
 * the mark. Only `not-ours` is somebody else's text: every other refusal is a
 * message with this plugin's mark, which the caller must not pass on. The old
 * unsigned form (`old-format`) carries a secret in clear.
 */
export function decode(message: string, secret: string | undefined, expected: Expected): Decoded {
  const checked = verify(message, secret, {
    to: expected.to,
    now: expected.now,
    maxAgeMs: expected.maxAgeMs ?? MAX_AGE_MS,
    maxSkewMs: expected.maxSkewMs ?? MAX_SKEW_MS,
    seen: expected.seen,
  })
  if (!checked.ok) return checked.otherKey ? { ok: false, reason: checked.reason, otherKey: checked.otherKey } : { ok: false, reason: checked.reason }
  const instruction = shaped(checked.instruction)
  if (!instruction) return { ok: false, reason: 'bad-shape', seen: checked.seen }
  return { ok: true, instruction, from: checked.from, at: checked.at, seen: checked.seen }
}

/**
 * A signed message read with no check of its target, its age or its nonce:
 * only that it was signed with `secret`. For a log or a test that looks at
 * what was sent. Never obey what this returns.
 */
export function unsealed(message: string, secret: string): { instruction: Instruction; from: string; to: string; at: number } | undefined {
  const start = message.indexOf(`${MARK}{`)
  if (start < 0) return undefined
  const to = /"to":"([^"\\]*)"/.exec(message.slice(start))?.[1]
  const at = Number(/"at":(\d+)/.exec(message.slice(start))?.[1])
  if (!to || !Number.isSafeInteger(at)) return undefined
  const checked = verify(message, secret, { to, now: at, maxAgeMs: MAX_AGE_MS, maxSkewMs: MAX_SKEW_MS, seen: NOTHING_SEEN })
  const instruction = checked.ok ? shaped(checked.instruction) : undefined
  return checked.ok && instruction ? { instruction, from: checked.from, to: checked.to, at: checked.at } : undefined
}

/** The instruction in a verified body, or undefined when it is not one this version knows. */
function shaped(value: unknown): Instruction | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const raw = value as Record<string, unknown>
  switch (raw.op) {
    case 'watch':
    case 'unwatch':
      return { op: raw.op }
    case 'submit':
      return text(raw.text, MAX_TEXT) ? { op: 'submit', text: raw.text } : undefined
    case 'abort':
      return { op: 'abort' }
    case 'answer':
      return text(raw.id) && text(raw.value, 500) ? { op: 'answer', id: raw.id, value: raw.value } : undefined
    case 'state': {
      if (!text(raw.status, 40)) return undefined
      const held = heldOf(raw.held)
      return { op: 'state', status: raw.status, waitingFor: text(raw.waitingFor, 80) ? raw.waitingFor : undefined, held }
    }
    default:
      return undefined
  }
}

// ---- The secret ---------------------------------------------------------------

/** A secret this version made: a mark, then 32 random bytes as hex. */
const SECRET_FORM = /^v2\.[0-9a-f]{64}$/

/** A secret from 32 bytes of the system's randomness, or undefined when they are not 32 bytes. */
export function secretOf(bytes: ArrayLike<number> | undefined): string | undefined {
  if (!bytes || bytes.length !== 32) return undefined
  let hex = ''
  let sum = 0
  for (let i = 0; i < 32; i++) {
    const byte = Number(bytes[i]) & 255
    sum += byte
    hex += (byte < 16 ? '0' : '') + byte.toString(16)
  }
  // A source that answered nothing but zeros is not a source.
  return sum === 0 ? undefined : `v2.${hex}`
}

/** The 32 bytes in what `od -An -N32 -tx1 /dev/urandom` prints, as a secret. */
export function secretFromHex(printed: string | undefined): string | undefined {
  const hex = (printed ?? '').replace(/\s+/g, '').toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(hex)) return undefined
  return secretOf(Array.from({ length: 32 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16)))
}

/** Whether a secret was made by this version's method. One a person put in the file is used, but is not this. */
export function isMadeSecret(secret: string | undefined): boolean {
  return SECRET_FORM.test(secret ?? '')
}

// ---- Why a watched session does not answer ------------------------------------

/** What a session's presence file says about its copy of the plugin. */
export type Facts = { mode?: string; version?: string }

/** Whether that copy of the plugin reads signed instructions: one that says its version does. */
export function readsSigned(facts: Facts | undefined): boolean {
  return typeof facts?.version === 'string' && facts.version.length > 0
}

export const NO_ANSWER = {
  older: 'That session runs an older version of this plugin: reload its plugins.',
  declined: 'That session declined to be watched. It can be asked again in ten minutes.',
  none: 'No answer yet.',
}

/**
 * Why the watched session has not answered, in words for the board. The
 * engine does not say that it held a message, so this is read from what the
 * two sessions say about themselves.
 */
export function noAnswerText(self: Facts, other: Facts | undefined): string {
  if (!readsSigned(other)) return NO_ANSWER.older
  if (self.mode && other?.mode && self.mode !== other.mode) {
    return `This session and that one are in different permission modes (${self.mode} and ${other.mode}): Claude Code holds messages between them. Put both in the same mode.`
  }
  return NO_ANSWER.none
}

function heldOf(value: unknown): Held | null {
  const raw = value as Partial<Held> | null
  if (!raw || !text(raw.id) || (raw.kind !== 'permission' && raw.kind !== 'question') || typeof raw.title !== 'string') return null
  const options = Array.isArray(raw.options) ? raw.options.filter((item): item is string => text(item, 500)).slice(0, 8) : []
  return { id: raw.id, kind: raw.kind, title: raw.title.slice(0, 300), detail: String(raw.detail ?? '').slice(0, 600), options }
}

function clip(value: string, max: number): string {
  const flat = value.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** A permission request as it is shown: the tool, and the part of its input that says what it would do. */
export function describeAsk(id: string, tool: string, input: unknown): Held {
  const fields = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  let main = ''
  let shown: string | undefined
  for (const name of ['command', 'file_path', 'path', 'url', 'pattern', 'query', 'description', 'prompt']) {
    if (typeof fields[name] === 'string') {
      main = fields[name] as string
      shown = name
      break
    }
  }
  // Everything else the call carries is shown too: what a file would be given, a timeout, a flag.
  const rest = Object.fromEntries(Object.entries(fields).filter(([name]) => name !== shown))
  let more = ''
  try {
    more = Object.keys(rest).length ? JSON.stringify(rest) : ''
  } catch {
    more = '(more that cannot be shown)'
  }
  const whole = [main.replace(/\s+/g, ' ').trim(), more].filter(Boolean).join(' ')
  const title = clip(tool, 80)
  // A person allows only what they have read. A request too long to show whole can be refused
  // from here, and allowed only in the session's own dialog, which shows all of it.
  if (whole.length > WHOLE_MAX) {
    return { id, kind: 'permission', title, detail: `${clip(whole, WHOLE_MAX - TOO_LONG.length - 1)} ${TOO_LONG}`, options: ['deny'] }
  }
  return { id, kind: 'permission', title, detail: whole, options: ['allow', 'deny'] }
}

/** The longest request shown whole, in characters: longer ones cannot be allowed from a board or the band. */
export const WHOLE_MAX = 400
const TOO_LONG = '(cut: allow it only in the usual dialog)'
/** What the band above the prompt has room to show whole. */
export const BAND_MAX = 160

/** The longest question, and the longest option, that every view shows whole. */
export const QUESTION_MAX = 160
export const OPTION_MAX = 40

/**
 * A question as it is shown, or undefined for one that is not held: several
 * questions at once, a choice of several answers, no options, or a question
 * that cannot be shown whole. A person answers only what they have read: a
 * question, an option or a description too long for the views goes to the
 * engine's own dialog, which shows all of it.
 */
export function describeQuestion(id: string, input: unknown): Held | undefined {
  const questions = (input as { questions?: unknown } | null)?.questions
  if (!Array.isArray(questions) || questions.length !== 1) return undefined
  const one = questions[0] as { question?: unknown; multiSelect?: unknown; options?: unknown }
  if (typeof one?.question !== 'string' || one.multiSelect === true || !Array.isArray(one.options)) return undefined
  const title = one.question.replace(/\s+/g, ' ').trim()
  if (!title || title.length > QUESTION_MAX) return undefined
  const options: string[] = []
  const notes: string[] = []
  for (const option of one.options) {
    const { label, description } = (option ?? {}) as { label?: unknown; description?: unknown }
    // An option with no usable label cannot be offered: the usual dialog asks.
    if (typeof label !== 'string' || !label || label.length > OPTION_MAX || label !== label.trim() || /[\n\r\t]/.test(label)) return undefined
    if (options.includes(label)) return undefined
    options.push(label)
    if (typeof description === 'string' && description.trim()) notes.push(`${label}: ${description.replace(/\s+/g, ' ').trim()}`)
  }
  if (options.length < 2 || options.length > 8) return undefined
  // What each option means is part of the question.
  const detail = notes.join(' · ')
  if (detail.length > WHOLE_MAX) return undefined
  return { id, kind: 'question', title, detail, options }
}

/** The answer to a held question, in the shape the question tool's result has. */
export function questionResult(input: unknown, label: string): unknown {
  const questions = (input as { questions: { question: string }[] }).questions
  return { questions, answers: { [questions[0]?.question ?? '']: label } }
}

/** The session id in a key such as `claude:<id>`. */
export function sessionIdOf(key: string | null | undefined): string | undefined {
  return /^claude:([A-Za-z0-9-]+)$/.exec(key ?? '')?.[1]
}
