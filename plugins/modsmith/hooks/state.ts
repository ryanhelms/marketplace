// The Mod Studio's constants: the pane, the $.store keys that keep the ideas
// and the build folder across sessions, and each tab's empty value. The
// atoms live in actions.ts, the one file that reads and writes them.
import type { StudioApi, StudioBuild, StudioMod, StudioSearch } from '../types'

export const PANE = 'mod-studio'
export const TITLE = 'Mod Studio'

export const STORE_IDEAS = 'ideas'
export const STORE_FOLDER = 'build-folder'

export const EMPTY_SEARCH: StudioSearch = { status: 'idle', query: '', rows: [], notice: null, error: null }
export const EMPTY_MOD: StudioMod = {
  status: 'idle',
  slug: '',
  name: '',
  description: '',
  url: '',
  license: null,
  stars: null,
  access: [],
  installCommands: [],
  text: '',
  error: null,
}
export const EMPTY_BUILD: StudioBuild = { folder: null, status: 'idle', text: '', at: 0 }
export const EMPTY_API: StudioApi = {
  status: 'idle',
  query: '',
  name: '',
  kind: '',
  build: null,
  declaration: '',
  doc: '',
  methods: [],
  text: '',
  error: null,
}
