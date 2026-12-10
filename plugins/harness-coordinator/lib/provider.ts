// Which company makes the model an agent runs, and which model and effort a
// session uses, as short safe text for a board row. Pure: no I/O.
//
// The mark for each provider is one narrow character, the same on every
// surface: the terminal draws a cell grid, and a desktop Button that holds an
// Svg becomes a card whose children stack, which a one-line row cannot be.
// The marks are plain symbols chosen to suggest each provider, not any
// company's logo.

import type { Member, PresenceEntry } from './model'

export type Provider = 'anthropic' | 'openai' | 'google' | 'other'

/** One narrow mark per provider, its colour (absent: dim), and a word for a reader that cannot see colour. */
export type ProviderLook = { glyph: string; color?: string; word: string }

export const PROVIDER_LOOK: Record<Provider, ProviderLook> = {
  anthropic: { glyph: '✻', color: '#D97757', word: 'Anthropic' },
  openai: { glyph: '◎', color: '#10A37F', word: 'OpenAI' },
  google: { glyph: '✦', color: '#8AB4F8', word: 'Google' },
  other: { glyph: '◌', word: 'other' },
}

/** The columns the mark and the space after it take on a row. */
export const PROVIDER_COLUMNS = 2

/**
 * The provider of an agent kind: `claude` is Anthropic, `codex` OpenAI,
 * `gemini` Google. A kind named in `extraAgents` is judged by its name.
 * Aider, opencode and anything unknown run many providers' models: `other`.
 */
export function providerOf(kind: unknown): Provider {
  const word = typeof kind === 'string' ? kind.toLowerCase() : ''
  if (/claude|anthropic/.test(word)) return 'anthropic'
  if (/codex|openai|gpt/.test(word)) return 'openai'
  if (/gemini|google/.test(word)) return 'google'
  return 'other'
}

/** What a model or effort may hold to be shown: letters, digits, `.`, `-`, `_` and space, 1 to 40 of them. */
export const SAFE_WORD = /^[A-Za-z0-9._ -]{1,40}$/

/** A value read from a file or a process: kept only when it is short and safe, else nothing. */
export function safeWord(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return SAFE_WORD.test(text) ? text : undefined
}

const FAMILY = '(opus|sonnet|haiku|fable)'

/**
 * A model name, short: `claude-opus-5-5` and `claude-opus-5-5[1m]` are
 * `opus 5.5`, `claude-haiku-4-5-20251001` is `haiku 4.5`,
 * `claude-3-5-sonnet-20241022` is `sonnet 3.5`. A provider prefix such as
 * `anthropic/` goes. Any other name is kept as it is when it is safe. The
 * short form gives itself back, so a value can be shortened twice.
 */
export function shortModel(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  let name = raw.replace(/\[[^\]]*\]/g, '').trim()
  name = name.slice(name.lastIndexOf('/') + 1)
  name = name.replace(/^(?:[a-z]{2}\.)?anthropic\./i, '')
  const lower = name.toLowerCase()
  const modern = new RegExp(`^claude-${FAMILY}-(\\d{1,2})(?:-(\\d{1,2}))?(?:-\\d{8})?(?:-v\\d+(?::\\d+)?)?$`).exec(lower)
  if (modern) return `${modern[1]} ${modern[2]}${modern[3] ? `.${modern[3]}` : ''}`
  const older = new RegExp(`^claude-(\\d)(?:-(\\d))?-${FAMILY}(?:-\\d{8})?(?:-v\\d+(?::\\d+)?)?$`).exec(lower)
  if (older) return `${older[3]} ${older[1]}${older[2] ? `.${older[2]}` : ''}`
  return safeWord(name)
}

/** An effort as a word: `low` to `max`, or another safe word. A number budget is not shown. */
export function shortEffort(raw: unknown): string | undefined {
  return typeof raw === 'string' ? safeWord(raw.toLowerCase()) : undefined
}

/** `opus 5.5 · high`, `haiku`, `high`; nothing when neither is known. */
export function modelLine(model?: string, effort?: string): string | undefined {
  const parts = [shortModel(model), shortEffort(effort)].filter((part): part is string => Boolean(part))
  return parts.length ? parts.join(' · ') : undefined
}

/**
 * What a board row shows of a session's provider and model. The session's
 * own presence record says what it runs now; a model read from the process
 * arguments is the fallback.
 */
export function providerFacts(member: Member, presence: readonly PresenceEntry[] | undefined): { provider: Provider; model?: string } {
  const own = Array.isArray(presence) ? presence.find(item => item?.key === member.key) : undefined
  const model = modelLine(own?.model ?? member.model, own?.effort ?? member.effort)
  return { provider: providerOf(member.kind), ...(model ? { model } : {}) }
}

/** The part of a snapshot the provider facts are read from, for the board's memo key. */
export function providerKey(sessions: readonly Member[], presence: readonly PresenceEntry[] | undefined): string[] {
  return sessions.map(member => {
    const facts = providerFacts(member, presence)
    return `${member.key}=${facts.provider}/${facts.model ?? ''}`
  })
}

/**
 * The model an agent was started with, from its command line: `--model x`,
 * `--model=x`, and `-m x` for the agents whose `-m` means the model (codex,
 * gemini, opencode; aider's `-m` is a message). The effort from codex's
 * `-c model_reasoning_effort=x`. Nothing that is not safe.
 */
export function modelFromArgs(args: string, kind: string): { model?: string; effort?: string } {
  const tokens = String(args ?? '').trim().split(/\s+/)
  const shortM = kind === 'codex' || kind === 'gemini' || kind === 'opencode'
  let model: string | undefined
  let effort: string | undefined
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i] ?? ''
    const next = tokens[i + 1]
    if (token === '--model' || (shortM && token === '-m')) model = next
    else if (token.startsWith('--model=')) model = token.slice('--model='.length)
    else if (token === '-c' || token === '--config') {
      const setting = /^model_reasoning_effort=["']?([^"']*)["']?$/.exec(next ?? '')
      if (setting) effort = setting[1]
    } else if (token.startsWith('model_reasoning_effort=')) {
      effort = token.slice('model_reasoning_effort='.length).replace(/["']/g, '')
    }
  }
  return ownModelOf(model, effort)
}

/** What a model request names, as a session keeps it for its presence file: short and safe, or absent. */
export function ownModelOf(model: unknown, effort: unknown): { model?: string; effort?: string } {
  const out: { model?: string; effort?: string } = {}
  const name = shortModel(model)
  const level = shortEffort(effort)
  if (name) out.model = name
  if (level) out.effort = level
  return out
}
