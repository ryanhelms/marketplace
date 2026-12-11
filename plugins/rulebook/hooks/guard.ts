// Sandbox-safe pure ES module implementing deterministic Rulebook pre-commit & policy
// command guards inside Claude Code's Mod runtime (no Node builtins allowed).

import type { RulebookDeniedCommandPrefix } from '../types'

export interface ClaudeRulebookGuardResult {
  readonly allowed: boolean
  readonly denyReason: string | null
}

function splitShellSegments(command: string): string[][] {
  const segments: string[][] = []
  let current: string[] = []
  let token = ''
  let quote: '"' | "'" | null = null
  let escaped = false

  const flushToken = (): void => {
    if (token.length > 0) {
      current.push(token)
      token = ''
    }
  }
  const flushSegment = (): void => {
    flushToken()
    if (current.length > 0) {
      segments.push(current)
      current = []
    }
  }

  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i] ?? ''
    if (escaped) {
      token += ch
      escaped = false
      continue
    }
    if (ch === '\\' && quote !== "'") {
      escaped = true
      continue
    }
    if (quote) {
      if (ch === quote) quote = null
      else token += ch
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === ';' || ch === '\n') {
      flushSegment()
      continue
    }
    if ((ch === '&' && command[i + 1] === '&') || (ch === '|' && command[i + 1] === '|')) {
      flushSegment()
      i += 1
      continue
    }
    if (ch === '|') {
      flushSegment()
      continue
    }
    if (/\s/.test(ch)) {
      flushToken()
      continue
    }
    token += ch
  }
  flushSegment()
  return segments
}

function stripLeadingEnvAssignments(argv: readonly string[]): readonly string[] {
  let idx = 0
  while (idx < argv.length) {
    const tok = argv[idx] ?? ''
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) {
      idx += 1
    } else {
      break
    }
  }
  return argv.slice(idx)
}

function isGitCommitNoVerify(tokens: readonly string[]): boolean {
  if (tokens[0] !== 'git') return false
  // Locate `commit` subcommand (accounting for `git -C <dir> commit ...`)
  let commitIdx = -1
  for (let i = 1; i < tokens.length; i += 1) {
    const t = tokens[i] ?? ''
    if (t === '-C' || t === '-c' || t === '--git-dir' || t === '--work-tree') {
      i += 1
      continue
    }
    if (t.startsWith('-')) continue
    if (t === 'commit') commitIdx = i
    break
  }
  if (commitIdx === -1) return false

  for (let i = commitIdx + 1; i < tokens.length; i += 1) {
    const arg = tokens[i] ?? ''
    if (arg === '--') break
    if (arg === '--no-verify' || arg === '-n') return true
    if (arg === '-m' || arg === '--message' || arg === '-F' || arg === '--file' || arg === '--author') {
      i += 1
      continue
    }
    // Combined short flags like `-am` or `-nm` (note `-n` inside short cluster without `-m` consuming next)
    if (/^-[a-zA-Z]{2,}$/.test(arg) && !arg.startsWith('--')) {
      const mPos = arg.indexOf('m')
      const flagsPart = mPos >= 0 ? arg.slice(1, mPos) : arg.slice(1)
      if (flagsPart.includes('n')) return true
      if (mPos >= 0 && mPos === arg.length - 1) i += 1
    }
  }
  return false
}

function matchesPrefixRule(tokens: readonly string[], pattern: readonly string[]): boolean {
  if (pattern.length === 0 || tokens.length < pattern.length) return false
  for (let i = 0; i < pattern.length; i += 1) {
    if (tokens[i] !== pattern[i]) return false
  }
  return true
}

export function checkBashRulebookGuard(
  command: string,
  deniedPrefixes: readonly RulebookDeniedCommandPrefix[] = [],
): ClaudeRulebookGuardResult {
  const segments = splitShellSegments(command)
  for (const rawSeg of segments) {
    const tokens = stripLeadingEnvAssignments(rawSeg)
    if (tokens.length === 0) continue

    if (isGitCommitNoVerify(tokens)) {
      return {
        allowed: false,
        denyReason:
          'Rulebook policy guard: Never bypass pre-commit checks with `git commit --no-verify` or `-n`. Update affected docs/projections or set `DOCS_SYNC_OK=1 git commit ...` for zero-doc internal refactors.',
      }
    }

    for (const rule of deniedPrefixes) {
      if (matchesPrefixRule(tokens, rule.pattern)) {
        return {
          allowed: false,
          denyReason: `Rulebook executable policy denied \`${rule.pattern.join(' ')}\`${rule.justification ? `: ${rule.justification}` : '.'}`,
        }
      }
    }
  }
  return { allowed: true, denyReason: null }
}
