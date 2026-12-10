// The status line: GitHub sign-in state (github_status) and whether the mod
// API on this machine has moved past modsmith's knowledge (api_drift).
// github_status never returns a token; this only reads its sentence.
import { type Dollar, callTool, objectOf } from './client'

/** The GitHub part, from github_status's sentence. */
export function githubPart(text: string): string {
  const login = /Signed in to GitHub as @([A-Za-z0-9-]+)/.exec(text)?.[1]
  if (login) return `GitHub @${login}`
  if (/Not signed in/i.test(text)) return 'GitHub: not signed in'
  if (/refused/i.test(text)) return 'GitHub: sign in again'
  return 'GitHub: unknown'
}

/** The API part, from api_drift's data; null when it could not be read. */
export function driftPart(data: unknown, text: string): string | null {
  const d = objectOf(data)
  const added = Array.isArray(d?.added) ? d.added.length : undefined
  const removed = Array.isArray(d?.removed) ? d.removed.length : undefined
  if (added === undefined || removed === undefined) {
    if (/No drift/.test(text)) return 'API up to date'
    const m = /Drift: (\d+) added, (\d+) removed/.exec(text)
    if (!m) return null
    return driftWords(Number(m[1]), Number(m[2]))
  }
  return driftWords(added, removed)
}

/** api_drift's answer in words: from its data where there is data, else its own text. */
export function driftReport(data: unknown, text: string): string {
  const d = objectOf(data)
  if (!d || !Array.isArray(d.added) || !Array.isArray(d.removed)) return text
  const added = d.added.map(String)
  const removed = d.removed.map(String)
  const build = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback)
  const list = (xs: string[]): string => (xs.length > 30 ? `${xs.slice(0, 30).join(', ')} and ${xs.length - 30} more` : xs.join(', '))
  const head = `modsmith's knowledge: ${build(d.knowledgeBuild, 'unknown')} · installed: ${build(d.build, 'unknown build')}`
  if (added.length + removed.length === 0) return `${head}\nNo drift: every $ noun, method, event and exported type matches.`
  return [
    head,
    `Drift: ${added.length} added, ${removed.length} removed.`,
    ...(added.length ? [`Added: ${list(added)}`] : []),
    ...(removed.length ? [`Removed: ${list(removed)}`] : []),
  ].join('\n')
}

const driftWords = (added: number, removed: number): string =>
  added + removed === 0 ? 'API up to date' : `API changed: ${added} new, ${removed} gone (/mod-kb-refresh)`

/** Builds the status text. Each half falls back on its own; this never rejects. */
export async function statusText($: Dollar): Promise<string> {
  const [gh, drift] = await Promise.all([
    callTool($, 'github_status').then(
      a => githubPart(a.text),
      () => 'GitHub: unknown',
    ),
    callTool($, 'api_drift').then(
      a => (a.isError ? null : driftPart(a.data, a.text)),
      () => null,
    ),
  ])
  return ['modsmith', gh, ...(drift ? [drift] : [])].join(' · ')
}

/** Sets the status line; on any failure, a short line saying so. */
export async function refreshStatus($: Dollar): Promise<string> {
  const text = await statusText($).catch(() => 'modsmith: status unavailable')
  $.ui.status(text)
  return text
}
