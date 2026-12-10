// The Mod Studio's type contract: every value the hooks module keeps in
// $.state, under the plugin's name. `claude plugin validate` holds each
// $.state key the module names to this file. Self-contained: no imports.

/** The pane's tabs. */
export type StudioTab = 'search' | 'mod' | 'ideas' | 'build' | 'api'

/** Where a tab's last request stands. */
export type StudioStatus = 'idle' | 'loading' | 'done' | 'error'

/** One search result, as the Search tab lists it. */
export type StudioCard = {
  slug: string
  name: string
  summary: string
  stars: number | null
}

/** The Search tab: the last query and its results. */
export type StudioSearch = {
  status: StudioStatus
  query: string
  rows: StudioCard[]
  /** Why there are no rows, in the server's words, or null. */
  notice: string | null
  error: string | null
}

/** The Mod tab: the mod opened from Search. */
export type StudioMod = {
  status: StudioStatus
  slug: string
  name: string
  description: string
  url: string
  license: string | null
  stars: number | null
  access: string[]
  installCommands: string[]
  /** The text answer, shown when the server sent no structured data. */
  text: string
  error: string | null
}

/** A technique the person saved. Kept in $.store; the state is its copy. */
export type StudioIdea = {
  id: string
  text: string
  /** The mod it came from, when saved from the Mod tab. */
  from: string | null
  at: number
}

/** The Build tab: the mod in progress and its last check. */
export type StudioBuild = {
  folder: string | null
  status: 'idle' | 'running' | 'passed' | 'failed' | 'error'
  /** The check's result lines, or the error. */
  text: string
  at: number
}

/** One method of a noun, as the API tab lists it. */
export type StudioMethod = {
  name: string
  doc: string
  /** True when the installed build has it and modsmith's knowledge does not. */
  isNew: boolean
}

/** The API tab: the last lookup. */
export type StudioApi = {
  status: StudioStatus
  query: string
  name: string
  kind: string
  build: string | null
  declaration: string
  doc: string
  methods: StudioMethod[]
  /** The text answer, shown when the server sent no structured data. */
  text: string
  error: string | null
}

/** A check of a mod after an edit, drawn under that edit's tool row. */
export type StudioCheck = {
  status: 'waiting' | 'running' | 'passed' | 'failed' | 'error'
  folder: string
  /** One line for the row. */
  line: string
}

declare module 'claude-code' {
  interface PluginState {
    modsmith: {
      tab: StudioTab
      search: Shaped<StudioSearch>
      mod: Shaped<StudioMod>
      ideas: Shaped<StudioIdea[]>
      build: Shaped<StudioBuild>
      api: Shaped<StudioApi>
      checks: StateFamily<StudioCheck | null>
    }
  }
}
