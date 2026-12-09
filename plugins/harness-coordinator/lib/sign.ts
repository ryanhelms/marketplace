// Signed instructions between two sessions of the plugin. Pure: no I/O, no
// engine interface, no clock, no randomness, and no import from outside this
// file, so it runs where the hooks module runs.
//
// An instruction travels as `harness-coordinator:{…}` like before, but the
// secret never travels. The message carries a message authentication code
// (HMAC-SHA-256) over a canonical form of: the format version, the session it
// is for, the session it is from, when it was made, a nonce, and the
// instruction. A receiver that holds the same secret can check all of that; a
// reader that does not hold it learns nothing it can reuse.
//
// The instruction itself is an opaque JSON value here. Checking its shape
// (which `op`, which fields) stays with the caller.

// ---- Bytes ------------------------------------------------------------------

/** UTF-8 by hand. A lone surrogate becomes U+FFFD, as `TextEncoder` does. */
export function utf8Manual(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 3)
  let n = 0
  for (let i = 0; i < text.length; i++) {
    let code = text.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff) {
      const low = i + 1 < text.length ? text.charCodeAt(i + 1) : 0
      if (low >= 0xdc00 && low <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (low - 0xdc00)
        i++
      } else {
        code = 0xfffd
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd
    }
    if (code < 0x80) {
      out[n++] = code
    } else if (code < 0x800) {
      out[n++] = 0xc0 | (code >> 6)
      out[n++] = 0x80 | (code & 0x3f)
    } else if (code < 0x10000) {
      out[n++] = 0xe0 | (code >> 12)
      out[n++] = 0x80 | ((code >> 6) & 0x3f)
      out[n++] = 0x80 | (code & 0x3f)
    } else {
      out[n++] = 0xf0 | (code >> 18)
      out[n++] = 0x80 | ((code >> 12) & 0x3f)
      out[n++] = 0x80 | ((code >> 6) & 0x3f)
      out[n++] = 0x80 | (code & 0x3f)
    }
  }
  return out.slice(0, n)
}

type Encoder = new () => { encode(text: string): Uint8Array }

/** UTF-8 with `TextEncoder` when the environment has one, by hand when it does not. */
export function utf8(text: string): Uint8Array {
  const Found = (globalThis as { TextEncoder?: Encoder }).TextEncoder
  if (typeof Found === 'function') {
    try {
      return new Uint8Array(new Found().encode(text))
    } catch {
      // Fall through to the hand-written encoder.
    }
  }
  return utf8Manual(text)
}

const HEX = '0123456789abcdef'

export function toHex(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i] as number
    out += HEX.charAt(byte >> 4) + HEX.charAt(byte & 15)
  }
  return out
}

// ---- SHA-256 (FIPS 180-4) and HMAC (RFC 2104) -------------------------------

// prettier-ignore
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

/** SHA-256 of some bytes: 32 bytes. Synchronous. */
export function sha256(data: Uint8Array): Uint8Array {
  const length = data.length
  // The message, one 0x80 byte, zeros, then the length in bits as 64 bits, to a multiple of 64 bytes.
  const padded = new Uint8Array((((length + 8) >> 6) + 1) << 6)
  padded.set(data)
  padded[length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, Math.floor(length / 0x20000000))
  view.setUint32(padded.length - 4, (length << 3) >>> 0)

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19
  const w = new Int32Array(64)

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getInt32(offset + t * 4)
    for (let t = 16; t < 64; t++) {
      const x = w[t - 15] as number
      const y = w[t - 2] as number
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)
      w[t] = ((w[t - 16] as number) + s0 + (w[t - 7] as number) + s1) | 0
    }
    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + (K[t] as number) + (w[t] as number)) | 0
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0
      h = g
      g = f
      f = e
      e = (d + t1) | 0
      d = c
      c = b
      b = a
      a = (t1 + t2) | 0
    }
    h0 = (h0 + a) | 0
    h1 = (h1 + b) | 0
    h2 = (h2 + c) | 0
    h3 = (h3 + d) | 0
    h4 = (h4 + e) | 0
    h5 = (h5 + f) | 0
    h6 = (h6 + g) | 0
    h7 = (h7 + h) | 0
  }

  const out = new Uint8Array(32)
  const digest = new DataView(out.buffer)
  const words = [h0, h1, h2, h3, h4, h5, h6, h7]
  for (let i = 0; i < 8; i++) digest.setInt32(i * 4, words[i] as number)
  return out
}

/** HMAC-SHA-256 of `data` under `key`: 32 bytes. Synchronous. */
export function hmacSha256(key: Uint8Array, data: Uint8Array): Uint8Array {
  const block = new Uint8Array(64)
  block.set(key.length > 64 ? sha256(key) : key)
  const inner = new Uint8Array(64 + data.length)
  const outer = new Uint8Array(64 + 32)
  for (let i = 0; i < 64; i++) {
    const byte = block[i] as number
    inner[i] = byte ^ 0x36
    outer[i] = byte ^ 0x5c
  }
  inner.set(data, 64)
  outer.set(sha256(inner), 64)
  return sha256(outer)
}

/**
 * Whether two strings are equal, in time that depends on their lengths only:
 * it does not stop at the first character that differs.
 */
export function sameText(a: string, b: string): boolean {
  const length = Math.max(a.length, b.length)
  let diff = a.length ^ b.length
  // Past its end a string reads as NaN, which `|` takes as 0; the length check above already fails it.
  for (let i = 0; i < length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// ---- Keys -------------------------------------------------------------------

const DOMAIN = 'harness-coordinator'

/**
 * A key for one purpose, made from the secret: 64 hex characters. Different
 * labels give unrelated keys, and a key does not reveal the secret or another
 * key. The result can be used as the `secret` of `sign` and `verify`.
 */
export function deriveKey(secret: string, label: string): string {
  if (!secret) throw new TypeError('sign: the secret is empty')
  return toHex(hmacSha256(utf8(secret), utf8(`${DOMAIN}/key/${label}`)))
}

/**
 * A short id of the secret, for logs and for noticing that two sessions hold
 * different secrets. It cannot be turned back into the secret, and it is not
 * a key: nothing is signed with it.
 */
export function fingerprint(secret: string): string {
  return deriveKey(secret, 'fingerprint').slice(0, 12)
}

// ---- The canonical form -----------------------------------------------------

const MAX_DEPTH = 32

/** A JSON string literal that is the same in every engine: a lone surrogate is always escaped. */
function quote(text: string): string {
  let out = '"'
  let from = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    let escaped: string | undefined
    if (code === 0x22) escaped = '\\"'
    else if (code === 0x5c) escaped = '\\\\'
    else if (code < 0x20) escaped = `\\u00${HEX.charAt(code >> 4)}${HEX.charAt(code & 15)}`
    else if (code >= 0xd800 && code <= 0xdfff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0
      if (code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) i++
      else escaped = `\\u${code.toString(16)}`
    }
    if (escaped !== undefined) {
      out += text.slice(from, i) + escaped
      from = i + 1
    }
  }
  return `${out}${text.slice(from)}"`
}

/**
 * A JSON value as text that does not depend on the order of its keys: object
 * keys sorted by UTF-16 code unit, no spaces, strings escaped one way. It is
 * valid JSON. As in `JSON.stringify`, a key whose value is undefined or a
 * function is left out, and a number that is not finite is `null`.
 * Throws for a value JSON cannot carry, and for nesting deeper than 32.
 */
export function canonical(value: unknown, depth = 0): string {
  if (depth > MAX_DEPTH) throw new TypeError('sign: the value is nested too deeply')
  if (value === null) return 'null'
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : 'null'
  if (typeof value === 'string') return quote(value)
  if (Array.isArray(value)) {
    const items = value.map(item => (item === undefined || typeof item === 'function' ? 'null' : canonical(item, depth + 1)))
    return `[${items.join(',')}]`
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    const parts: string[] = []
    for (const key of Object.keys(record).sort()) {
      const item = record[key]
      if (item === undefined || typeof item === 'function') continue
      parts.push(`${quote(key)}:${canonical(item, depth + 1)}`)
    }
    return `{${parts.join(',')}}`
  }
  throw new TypeError(`sign: a ${typeof value} is not a JSON value`)
}

// ---- The envelope and the wire form -----------------------------------------

/** The same mark as `lib/hands.ts`, so "is this ours?" stays one check. */
export const MARK = 'harness-coordinator:'
/** The unsigned form that carried the secret had no version; this is the first that has one. */
export const VERSION = 2
/** The longest instruction, as canonical JSON, in characters. */
export const MAX_BODY = 200_000
/** How old a message may be, and how far ahead of this clock, when the caller has no reason to choose. */
export const MAX_AGE_MS = 30_000
export const MAX_SKEW_MS = 5_000
/** The most nonces the store holds. */
export const SEEN_CAP = 512

export interface Envelope {
  /** The instruction: any JSON value. This module does not look inside it. */
  instruction: unknown
  /** The session id the instruction is for. */
  to: string
  /** The sender's session id. */
  from: string
  /** When it was made: milliseconds since the epoch, from the caller's clock. */
  at: number
  /** A string the caller has never used before with this secret. */
  nonce: string
}

/** A session id or a nonce: printable ASCII with no space, so it reads the same everywhere. */
const name = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max && /^[\x21-\x7e]+$/.test(value)
const moment = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const MAX_NAME = 200
const MAX_NONCE = 128

/** What the signature covers. Each text field is written with its length, so no field can run into the next. */
function covered(to: string, from: string, at: number, nonce: string, body: string): Uint8Array {
  return utf8(`${DOMAIN}/v${VERSION}\nto:${to.length}:${to}\nfrom:${from.length}:${from}\nat:${at}\nnonce:${nonce.length}:${nonce}\nbody:${body.length}:${body}\n`)
}

function macOf(secret: string, to: string, from: string, at: number, nonce: string, body: string): string {
  // The secret signs nothing directly: instructions have a key of their own.
  const key = hmacSha256(utf8(secret), utf8(`${DOMAIN}/key/instruction`))
  return toHex(hmacSha256(key, covered(to, from, at, nonce, body)))
}

/**
 * The message to send for an instruction. It does not contain the secret.
 * Throws a TypeError when the secret is empty or a field of the envelope is
 * not usable: a sender must not send something no receiver can accept.
 */
export function sign(secret: string, envelope: Envelope): string {
  if (typeof secret !== 'string' || !secret) throw new TypeError('sign: the secret is empty')
  const { to, from, at, nonce } = envelope
  if (!name(to, MAX_NAME)) throw new TypeError('sign: `to` is not a session id')
  if (!name(from, MAX_NAME)) throw new TypeError('sign: `from` is not a session id')
  if (!moment(at)) throw new TypeError('sign: `at` is not a time in milliseconds')
  if (!name(nonce, MAX_NONCE)) throw new TypeError('sign: `nonce` is not usable')
  if (envelope.instruction === undefined) throw new TypeError('sign: there is no instruction')
  const body = canonical(envelope.instruction)
  if (body.length > MAX_BODY) throw new TypeError('sign: the instruction is too long')
  const mac = macOf(secret, to, from, at, nonce, body)
  return `${MARK}{"v":${VERSION},"key":"${fingerprint(secret)}","to":${quote(to)},"from":${quote(from)},"at":${at},"nonce":${quote(nonce)},"body":${body},"mac":"${mac}"}`
}

// ---- Nonces already seen ----------------------------------------------------

/**
 * The nonces of the messages accepted lately. `floor`: a message made before
 * this time is refused whatever its nonce, which is what lets entries be
 * forgotten without a forgotten message becoming acceptable again.
 */
export interface Seen {
  readonly floor: number
  readonly entries: ReadonlyArray<readonly [nonce: string, at: number]>
}

export const NOTHING_SEEN: Seen = { floor: 0, entries: [] }

/**
 * Whether a nonce is new, and the store after it. Pure: the store given is
 * not changed.
 *
 * - An entry made more than `maxAgeMs` before `now` is forgotten, and the
 *   floor rises to that time, so the store cannot grow without bound and a
 *   clock that steps back does not bring a forgotten message back.
 * - At `cap` entries the oldest is forgotten and the floor rises past it.
 * - Not new: a nonce in the store, or a message made before the floor. The
 *   store returned is then the one given, tidied.
 */
export function remember(store: Seen, nonce: string, at: number, now: number, maxAgeMs: number = MAX_AGE_MS, cap: number = SEEN_CAP): { fresh: boolean; store: Seen } {
  let floor = Math.max(store.floor, now - maxAgeMs)
  let entries = store.entries.filter(entry => entry[1] >= floor)
  const tidied: Seen = { floor, entries }
  if (at < floor) return { fresh: false, store: tidied }
  let known = false
  // Every entry is compared, and each comparison reads the whole nonce.
  for (const entry of entries) if (sameText(entry[0], nonce)) known = true
  if (known) return { fresh: false, store: tidied }
  entries = [...entries, [nonce, at] as const]
  const limit = Math.max(1, Math.floor(cap))
  while (entries.length > limit) {
    let oldest = Infinity
    for (const entry of entries) if (entry[1] < oldest) oldest = entry[1]
    // Everything made at that time or before is now refused by the floor, so it need not be kept.
    floor = oldest + 1
    entries = entries.filter(entry => entry[1] >= floor)
  }
  return { fresh: true, store: { floor, entries } }
}

// ---- Verifying --------------------------------------------------------------

export type Refusal =
  /** No `harness-coordinator:{` in the text. */
  | 'not-ours'
  /** The mark, then something that is not a message of this version. */
  | 'malformed'
  /** The unsigned form, which carries the secret in clear: never pass it on. */
  | 'old-format'
  | 'bad-signature'
  /** Signed, but for another session. */
  | 'wrong-target'
  | 'expired'
  | 'from-the-future'
  | 'replayed'

export interface Expect {
  /** The receiving session's own id. */
  to: string
  /** The receiver's clock, in milliseconds since the epoch. */
  now: number
  /** A message made longer ago than this is refused. */
  maxAgeMs: number
  /** A message made further ahead of `now` than this is refused. */
  maxSkewMs: number
  /** The nonces accepted so far. Keep the store this call returns. */
  seen: Seen
}

export type Verified =
  | { ok: true; instruction: unknown; from: string; to: string; at: number; nonce: string; /** The store to keep for the next call. */ seen: Seen }
  | { ok: false; reason: Refusal; /** With `bad-signature`: the sender's secret has this fingerprint, which is not ours. */ otherKey?: string }

const refuse = (reason: Refusal): Verified => ({ ok: false, reason })

/** The JSON object that starts at `start`, by counting braces outside strings; undefined when it never closes. */
function objectAt(text: string, start: number): string | undefined {
  let depth = 0
  let quoted = false
  for (let i = start; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (quoted) {
      if (code === 0x5c) i++
      else if (code === 0x22) quoted = false
    } else if (code === 0x22) quoted = true
    else if (code === 0x7b) depth++
    else if (code === 0x7d && --depth === 0) return text.slice(start, i + 1)
  }
  return undefined
}

const FIELDS = ['v', 'key', 'to', 'from', 'at', 'nonce', 'body', 'mac']

/**
 * The instruction in a message, or why it is refused. The message may be
 * wrapped in other text: the instruction is the first JSON object after the
 * mark. The order of keys in that JSON does not matter.
 *
 * Checked in this order, so nothing about the target, the time or the nonce
 * is told to a sender that could not sign: the mark, the shape, the
 * signature, the target, the time, the nonce. A nonce is remembered only when
 * everything else passed, so a refused message never fills the store.
 *
 * A message made by `sign` contains no secret, so it is safe to pass on as
 * ordinary text when it is refused. A message from the unsigned version DOES
 * contain the secret: it is refused as `old-format`, or as `malformed` when it
 * arrived damaged. Only `not-ours` is certain to be somebody else's text.
 */
export function verify(message: string, secret: string | undefined, expect: Expect): Verified {
  if (typeof message !== 'string') return refuse('not-ours')
  const at = message.indexOf(`${MARK}{`)
  if (at < 0) return refuse('not-ours')
  const json = objectAt(message, at + MARK.length)
  if (json === undefined) return refuse('malformed')
  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(json) as Record<string, unknown>
  } catch {
    return refuse('malformed')
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return refuse('malformed')
  const keys = Object.keys(raw)
  // The unsigned form had no version and carried the secret.
  if (!keys.includes('v') || keys.includes('secret') || (typeof raw.v === 'number' && raw.v < VERSION)) return refuse('old-format')
  if (raw.v !== VERSION) return refuse('malformed')
  // A field the signature does not cover has no place in the message.
  if (keys.some(key => !FIELDS.includes(key))) return refuse('malformed')
  if (!name(raw.to, MAX_NAME) || !name(raw.from, MAX_NAME) || !moment(raw.at) || !name(raw.nonce, MAX_NONCE) || !keys.includes('body')) return refuse('malformed')
  let body: string
  try {
    body = canonical(raw.body)
  } catch {
    return refuse('malformed')
  }
  if (body.length > MAX_BODY) return refuse('malformed')

  if (typeof secret !== 'string' || !secret) return refuse('bad-signature')
  const mac = typeof raw.mac === 'string' ? raw.mac : ''
  const signed = sameText(mac, macOf(secret, raw.to, raw.from, raw.at, raw.nonce, body))
  const key = typeof raw.key === 'string' ? raw.key : ''
  const ours = sameText(key, fingerprint(secret))
  if (!signed || !ours) return !signed && !ours && /^[0-9a-f]{12}$/.test(key) ? { ok: false, reason: 'bad-signature', otherKey: key } : refuse('bad-signature')

  if (!sameText(raw.to, expect.to)) return refuse('wrong-target')
  if (expect.now - raw.at > expect.maxAgeMs) return refuse('expired')
  if (raw.at - expect.now > expect.maxSkewMs) return refuse('from-the-future')
  const next = remember(expect.seen, raw.nonce, raw.at, expect.now, expect.maxAgeMs)
  if (!next.fresh) return refuse('replayed')
  return { ok: true, instruction: raw.body, from: raw.from, to: raw.to, at: raw.at, nonce: raw.nonce, seen: next.store }
}
