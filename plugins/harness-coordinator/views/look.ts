// One shape, one colour and one word per state, so a row reads without colour.
// The colours are from the Okabe-Ito set, which stays distinct for colour-blind readers.

import type { AgentState } from '../lib/discover'

export const AMBER = '#E69F00'
export const RED = '#D55E00'
export const BLUE = '#56B4E9'
export const GREEN = '#009E73'
/** The coordinator's mark. */
export const BROWN = '#B5651D'

export type Look = { glyph: string; color?: string; word: string }

export function lookOf(state: AgentState, isStalled: boolean): Look {
  if (isStalled) return { glyph: '▲', color: RED, word: 'stalled' }
  if (state === 'waiting') return { glyph: '◆', color: AMBER, word: 'waiting' }
  if (state === 'working') return { glyph: '●', color: BLUE, word: 'working' }
  if (state === 'idle') return { glyph: '○', word: 'idle' }
  return { glyph: '·', word: 'unknown' }
}
