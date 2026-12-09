// The provider's mark at the left of a session's row: one narrow coloured
// character and a space, the same on every surface (lib/provider.ts says why).

import type { ElementTable } from 'claude-code'

import { PROVIDER_LOOK, type Provider } from '../lib/provider'

/** The mark for `provider`, keyed `provider:<key>`; an unknown provider is drawn as `other`. */
export function drawProvider(ui: ElementTable, provider: Provider | undefined, key: string) {
  const { Text } = ui
  const look = PROVIDER_LOOK[provider ?? 'other'] ?? PROVIDER_LOOK.other
  return (
    <Text key={`provider:${key}`} color={look.color} dimColor={!look.color}>
      {look.glyph}{' '}
    </Text>
  )
}
