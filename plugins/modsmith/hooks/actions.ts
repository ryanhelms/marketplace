// What the pane's buttons and the commands do. Each action writes its tab's
// value to $.state (loading, then the answer or the error); the pane only
// reads. No action ever rejects: a failure becomes the tab's error text.
import { atom, read, update } from 'claude-code'

import type { StudioApi, StudioBuild, StudioCard, StudioIdea, StudioMethod, StudioMod, StudioSearch, StudioTab } from '../types'
import {
  type Dollar,
  askTool,
  callTool,
  clip,
  messageOf,
  nullableString,
  numberOrNull,
  objectOf,
  stringOf,
  stringsOf,
} from './client'
import { EMPTY_API, EMPTY_BUILD, EMPTY_MOD, EMPTY_SEARCH, STORE_FOLDER, STORE_IDEAS } from './state'

// The values in $.state (declared in types/index.d.ts). Change a shape tag
// when a value's fields change: it declines what an earlier version stored,
// which outlives a reload. validate reads an atom only in the file that
// made it, so every read and write of these goes through this file.
const NO_IDEAS: StudioIdea[] = []

const tab = atom({ plugin: 'modsmith', key: 'tab' } as const, 'search')
const search = atom({ plugin: 'modsmith', key: 'search' } as const, EMPTY_SEARCH, { shape: 'search-1' })
const mod = atom({ plugin: 'modsmith', key: 'mod' } as const, EMPTY_MOD, { shape: 'mod-1' })
const ideas = atom({ plugin: 'modsmith', key: 'ideas' } as const, NO_IDEAS, { shape: 'ideas-1' })
const build = atom({ plugin: 'modsmith', key: 'build' } as const, EMPTY_BUILD, { shape: 'build-1' })
const api = atom({ plugin: 'modsmith', key: 'api' } as const, EMPTY_API, { shape: 'api-1' })

/** Everything the pane draws; read while drawing, so each write redraws it. */
export async function readStudio($: Dollar): Promise<{
  tab: StudioTab
  search: StudioSearch
  mod: StudioMod
  ideas: StudioIdea[]
  build: StudioBuild
  api: StudioApi
}> {
  return {
    tab: await read($, tab),
    search: await read($, search),
    mod: await read($, mod),
    ideas: await read($, ideas),
    build: await read($, build),
    api: await read($, api),
  }
}

/** Shows one tab. */
export async function showTab($: Dollar, to: StudioTab): Promise<void> {
  await update($, tab, () => to)
}

/** The last search. */
export async function readSearch($: Dollar): Promise<StudioSearch> {
  return read($, search)
}


// ── Search ──────────────────────────────────────────────────────────────────

function cardsOf(data: unknown): StudioCard[] {
  const rows = objectOf(data)?.rows
  if (!Array.isArray(rows)) return []
  return rows.flatMap(row => {
    const r = objectOf(row)
    const slug = stringOf(r?.slug)
    if (!r || !slug) return []
    return [{ slug, name: stringOf(r.name, slug), summary: stringOf(r.summary), stars: numberOrNull(r.stars) }]
  })
}

/** Runs search_mods and keeps the results for the Search tab. */
export async function runSearch($: Dollar, query: string): Promise<void> {
  const q = query.trim()
  await update($, search, (): StudioSearch => ({ status: 'loading', query: q, rows: [], notice: null, error: null }))
  try {
    const a = await askTool($, 'search_mods', q ? { query: q } : {})
    const rows = cardsOf(a.data)
    const d = objectOf(a.data)
    const notice = nullableString(d?.notice) ?? (rows.length > 0 ? null : d ? 'No mods found.' : clip(a.text, 300) || 'No mods found.')
    await update($, search, (): StudioSearch => ({ status: 'done', query: q, rows, notice, error: null }))
  } catch (error) {
    await update($, search, (): StudioSearch => ({ status: 'error', query: q, rows: [], notice: null, error: messageOf(error) }))
  }
}

// ── Mod ─────────────────────────────────────────────────────────────────────

/** Opens a mod on the Mod tab and loads it with get_mod. */
export async function openMod($: Dollar, slug: string): Promise<void> {
  await update($, tab, () => 'mod')
  await update($, mod, (): StudioMod => ({ ...EMPTY_MOD, status: 'loading', slug, name: slug }))
  try {
    const a = await askTool($, 'get_mod', { slug })
    const d = objectOf(a.data)
    await update($, mod, (): StudioMod => ({
      status: 'done',
      slug,
      name: stringOf(d?.name, slug),
      description: stringOf(d?.description),
      url: stringOf(d?.url),
      license: nullableString(d?.license),
      stars: numberOrNull(d?.stars),
      access: stringsOf(d?.access),
      installCommands: stringsOf(d?.installCommands),
      text: d ? '' : a.text,
      error: null,
    }))
  } catch (error) {
    await update($, mod, (): StudioMod => ({ ...EMPTY_MOD, status: 'error', slug, name: slug, error: messageOf(error) }))
  }
}

// ── Ideas ───────────────────────────────────────────────────────────────────

function ideasOf(v: unknown): StudioIdea[] {
  if (!Array.isArray(v)) return []
  return v.flatMap(x => {
    const o = objectOf(x)
    const id = stringOf(o?.id)
    const text = stringOf(o?.text)
    if (!o || !id || !text) return []
    return [{ id, text, from: nullableString(o.from), at: numberOrNull(o.at) ?? 0 }]
  })
}

/** Reads the saved ideas and build folder from $.store into $.state. */
export async function loadSaved($: Dollar): Promise<void> {
  const saved = ideasOf(await $.store.get(STORE_IDEAS))
  await update($, ideas, () => saved)
  const folder = await $.store.get(STORE_FOLDER)
  if (typeof folder === 'string' && folder !== '') {
    await update($, build, (b): StudioBuild => (b.folder === folder ? b : { folder, status: 'idle', text: '', at: 0 }))
  }
}

/** Saves an idea to $.store and the Ideas tab. Answers how many there are. */
export async function saveIdea($: Dollar, text: string, from: string | null = null): Promise<number> {
  const t = text.trim().slice(0, 2_000)
  if (!t) return (await read($, ideas)).length
  const at = await $.clock.now()
  const idea: StudioIdea = { id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, text: t, from, at }
  const list = [...ideasOf(await $.store.get(STORE_IDEAS)), idea].slice(-200)
  await $.store.set(STORE_IDEAS, list)
  await update($, ideas, () => list)
  return list.length
}

/** Removes one idea. */
export async function removeIdea($: Dollar, id: string): Promise<void> {
  const list = ideasOf(await $.store.get(STORE_IDEAS)).filter(i => i.id !== id)
  await $.store.set(STORE_IDEAS, list)
  await update($, ideas, () => list)
}

// ── Build ───────────────────────────────────────────────────────────────────

/** A validate_mod answer in one line, and whether it passed. */
export function summarizeCheck(text: string, isError: boolean): { status: 'passed' | 'failed' | 'error'; line: string } {
  const validate = /validate --strict: (passed|failed)/.exec(text)?.[1]
  const tests = /plugin test: (passed|failed|skipped)/.exec(text)?.[1]
  if (!validate) return { status: 'error', line: clip(text || (isError ? 'The check failed.' : 'No result.'), 160) }
  const isPassed = validate === 'passed' && tests !== 'failed'
  const testWords = tests === undefined ? '' : tests === 'skipped' ? ', no tests' : `, tests ${tests}`
  return { status: isPassed ? 'passed' : 'failed', line: `Validate ${validate}${testWords}` }
}

/** Remembers the mod in progress, in $.store and the Build tab. */
export async function setBuildFolder($: Dollar, folder: string): Promise<void> {
  const f = folder.trim().replace(/\/+$/, '')
  if (!f) return
  await $.store.set(STORE_FOLDER, f)
  await update($, build, (b): StudioBuild => (b.folder === f ? b : { folder: f, status: 'idle', text: '', at: 0 }))
}

/** Runs validate_mod on a mod folder and keeps the result for the Build tab. */
export async function runBuild($: Dollar, folder: string): Promise<StudioBuild> {
  await setBuildFolder($, folder)
  const f = (await read($, build)).folder ?? folder
  await update($, build, (b): StudioBuild => ({ ...b, folder: f, status: 'running', text: '' }))
  let next: StudioBuild
  try {
    const a = await callTool($, 'validate_mod', { directory: f })
    const s = summarizeCheck(a.text, a.isError)
    next = { folder: f, status: s.status, text: a.text || s.line, at: await $.clock.now() }
  } catch (error) {
    next = { folder: f, status: 'error', text: messageOf(error), at: await $.clock.now() }
  }
  await update($, build, (): StudioBuild => next)
  return next
}

// ── API ─────────────────────────────────────────────────────────────────────

function methodsOf(v: unknown): StudioMethod[] {
  if (!Array.isArray(v)) return []
  return v.flatMap(x => {
    const o = objectOf(x)
    const name = stringOf(o?.name)
    if (!o || !name) return []
    return [{ name, doc: stringOf(o.doc), isNew: o.drift === 'added' }]
  })
}

/** Looks a $ noun, method, event or type up with api_lookup, for the API tab. */
export async function lookupApi($: Dollar, name: string): Promise<void> {
  const q = name.trim()
  if (!q) return
  await update($, tab, () => 'api')
  await update($, api, (): StudioApi => ({ ...EMPTY_API, status: 'loading', query: q }))
  try {
    const a = await askTool($, 'api_lookup', { name: q })
    const d = objectOf(a.data)
    const entry = objectOf(d?.entry)
    await update($, api, (): StudioApi => ({
      status: 'done',
      query: q,
      name: stringOf(entry?.name, q),
      kind: stringOf(entry?.kind),
      build: nullableString(d?.build),
      declaration: stringOf(entry?.declaration),
      doc: stringOf(entry?.doc),
      methods: methodsOf(d?.methods),
      text: d ? '' : a.text,
      error: null,
    }))
  } catch (error) {
    await update($, api, (): StudioApi => ({ ...EMPTY_API, status: 'error', query: q, error: messageOf(error) }))
  }
}
