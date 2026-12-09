// Which scope a session belongs to. A resolver is a pure function; the order
// they are tried in comes from config, and the first to answer wins. To add a
// way of placing sessions, add a resolver to RESOLVERS.

import { scopeConfigOf, type Raw } from './config'
import type { Settings } from './discover'
import { matches, type Scope } from './model'

/** What the file system says about one session folder. Gathered by the caller. */
export type FolderFacts = {
  /** The repository the folder is in: the main checkout's folder, for a worktree too. */
  repoRoot?: string
  /** The nearest repo file at or above the folder. */
  config?: { dir: string; raw: Raw }
}

export type Placed = { name: string; cwd: string }

type Hit = { key: string; name: string; root: string }

export type Resolver = (session: Placed, facts: FolderFacts, settings: Settings) => Hit | undefined

function basename(path: string): string {
  return path.slice(path.replace(/\/+$/, '').lastIndexOf('/') + 1).replace(/\/+$/, '') || path
}

export const RESOLVERS: Record<string, Resolver> = {
  // The repo file names the scope.
  config: (_, facts, settings) => {
    if (!facts.config) return undefined
    const { scope } = scopeConfigOf(facts.config.raw, settings.coordination, 'repo')
    return scope ? { key: scope, name: scope, root: facts.config.dir } : undefined
  },
  // The session's name carries the scope.
  name: (session, _, settings) => {
    const hit = settings.hierarchy.nameScope?.exec(session.name)
    const scope = (hit?.groups?.scope ?? hit?.[1] ?? '').trim()
    return scope ? { key: scope.toLowerCase(), name: scope, root: '' } : undefined
  },
  // The repository the session's folder is in, or the folder itself.
  folder: (session, facts) => {
    const root = facts.repoRoot ?? session.cwd
    return root ? { key: root, name: basename(root), root } : undefined
  },
}

export function resolveScope(session: Placed, facts: FolderFacts, settings: Settings): Scope | undefined {
  for (const via of settings.hierarchy.order) {
    const hit = RESOLVERS[via]?.(session, facts, settings)
    if (!hit) continue
    const scope: Scope = { id: `${via}:${hit.key}`, name: hit.name, root: hit.root, via, policy: settings.coordination, declared: [], children: [] }
    if (facts.config) {
      const config = scopeConfigOf(facts.config.raw, settings.coordination, 'repo')
      scope.policy = config.policy
      // The file speaks for one scope: the one it names, or the one rooted at its folder.
      if (via === 'config' || hit.root === facts.config.dir) {
        scope.declared = config.declared
        scope.children = config.children
      }
    }
    return scope
  }
  return undefined
}

/**
 * Each scope's parent, by scope id. A scope that lists another under `children`
 * is its parent; otherwise the parent is the scope with the nearest root folder
 * that contains this one's. A scope with neither has no entry.
 */
export function parentsOf(scopes: Scope[]): Map<string, string> {
  const parents = new Map<string, string>()
  for (const scope of scopes) {
    const listed = scopes.find(other => other.id !== scope.id && matches(other.children ?? [], scope.name))
    const around = scopes
      .filter(other => other.id !== scope.id && other.root && scope.root.startsWith(`${other.root}/`))
      .sort((a, b) => b.root.length - a.root.length)[0]
    const parent = listed ?? around
    if (parent) parents.set(scope.id, parent.id)
  }
  // A loop made by `children` lists is cut: a scope reached again loses its parent.
  for (const scope of scopes) {
    const seen = new Set([scope.id])
    for (let at = parents.get(scope.id); at !== undefined; at = parents.get(at)) {
      if (seen.has(at)) {
        parents.delete(scope.id)
        break
      }
      seen.add(at)
    }
  }
  return parents
}

/** The folder and its parents, nearest first, at most `depth` of them. */
export function ancestors(cwd: string, depth = 6): string[] {
  const parts = cwd.split('/').filter(Boolean)
  const out: string[] = []
  for (let up = 0; up < depth && up < parts.length; up++) out.push(`/${parts.slice(0, parts.length - up).join('/')}`)
  return out
}

/**
 * The repository a `.git` entry in `dir` points to. A `.git` folder: `dir`. A
 * `.git` file (a worktree) names `<main checkout>/.git/worktrees/<name>`.
 */
export function repoRootOf(dir: string, kind: 'dir' | 'file', text = ''): string | undefined {
  if (kind === 'dir') return dir
  const hit = /^gitdir:\s*(.+?)\/\.git\/worktrees\/[^/\n]+\s*$/m.exec(text)
  return hit?.[1] || undefined
}
