// The plugin's state contract, and the plain data its layers pass to each
// other. Self-contained: the engine reads this file alone. Everything here
// survives JSON: patterns are kept as strings.

export type AgentState = 'working' | 'waiting' | 'idle' | 'unknown'

export type PaneRef = {
  session: string
  window: string
  paneId: string
  panePid: number
  path: string
}

export type Role = 'coordinator' | 'lane' | 'free'

/** How a scope decides whether it gets a coordinator, and who may become one. */
export type Policy = {
  /** `off`: never. `suggest`: ask the best candidate. `auto`: the best candidate claims. */
  mode: 'off' | 'suggest' | 'auto'
  /** A scope with fewer sessions needs no coordinator. */
  minSessions: number
  /** Session-name patterns that mark a preferred coordinator. */
  candidates: string[]
  /**
   * Whether the board may start sessions (`ask`: after the person confirms; `never`: no start
   * control), and with `auto`, whether a coordinator is started without asking for a scope that
   * has none. Only the person's own config sets it.
   */
  spawn: 'never' | 'ask' | 'auto'
  /** `false`: a coordinator's brief to a session of this scope is sent without asking the person. Absent: ask. */
  confirmDispatch?: boolean
}

export type Scope = {
  /** Unique: the resolver's name, a colon, then its own key. */
  id: string
  name: string
  /** The folder the scope is rooted at; empty when the resolver knows none. */
  root: string
  /** The resolver that placed its sessions. */
  via: string
  policy: Policy
  /** Session-name patterns the scope's config declares as its coordinator. */
  declared: string[]
  /** Scope-name patterns its config lists as child scopes. Absent in a snapshot an older version wrote. */
  children?: string[]
}

/** One session as the snapshot keeps it. No screen text. */
export type Member = {
  key: string
  kind: string
  name: string
  cwd: string
  pid: number
  startedAt: number
  state: AgentState
  detail?: string
  pane?: PaneRef
  /** Its terminal device (`/dev/ttys012`) and the program that shows it (`terminal-app`, `iterm`), when known. */
  tty?: string
  terminal?: string
  /** The id of its scope; absent when no resolver placed it. */
  scope?: string
  /** When it entered its current state, in ms. */
  since: number
  /** One letter per scan, oldest first: w(orking) q(uestion) i(dle) u(nknown). */
  trail: string
  /** A hash of its screen, for agents read from a screen. */
  print?: string
  /** Scans in a row with the same screen hash. */
  same: number
  // scan: the name to show and look a session up by. The same as `name`, but for sessions that
  // share a name: the oldest keeps it, the next is `name#2`, by start time. Absent before schema 5.
  display?: string
  // scan part (schema 7): started in the background (`claude --bg`), and its short id for
  // `claude logs <id>` and `claude attach <id>`. Absent before schema 7, and on any other session.
  background?: true
  bgId?: string
  // provider part: the model and effort it was started with, read from its command line
  // (`--model`), short and safe. Absent when not known, and in a snapshot an older version wrote.
  model?: string
  effort?: string
}

// ---- scan: what the scanning session folds into the snapshot (schema 5) ------

/** A session's presence file, as the snapshot carries it. `voice`: it can notify the person. `told`: the last notice it spoke for. */
export type PresenceEntry = { key: string; busId: string; at: number; hands?: boolean; voice?: boolean; told?: number; mode?: string; version?: string
  // provider part: the model and effort this session's own turns use, short and safe. Absent: not known.
  model?: string; effort?: string }

/**
 * spawn part: a session the plugin started as a scope's coordinator, from its file in `spawns/`.
 * `name` and `bgId` say which session it is. `seen`: it has been alive in a snapshot. `endedAt`:
 * when it was first found gone. `failed`: the start failed. Absent before schema 8.
 */
export type Spawned = { scope: string; at: number; name?: string; bgId?: string; failed?: true; seen?: true; endedAt?: number }

/** A session that answered "not now" to coordinating a scope, until a time. */
export type Decline = { scope: string; key: string; until: number }

/**
 * Something to tell the person, and the one session that tells it. `n` orders the
 * events and rises each time a speaker is named; `passed`: speakers that did not answer.
 */
export type NoticeEvent = { key: string; about: string; text: string; at: number; n: number; speaker?: string; passed?: string[] }

export type Snapshot = {
  version: 1
  /**
   * Which fields the writer filled in. Sessions on different versions of the
   * plugin share one file: a session uses a snapshot only when its writer knew
   * every field this session needs. Absent: written before the field existed.
   */
  schema?: number
  at: number
  /** The key of the session that scanned. */
  by: string
  sessions: Member[]
  scopes: Scope[]
  // scan: read once per scan by the scanning session, for every session to use. Absent before schema 5.
  leases?: Lease[]
  presence?: PresenceEntry[]
  declines?: Decline[]
  events?: NoticeEvent[]
  // spawn part (schema 8): the coordinators the plugin started, one per scope.
  spawns?: Spawned[]
}

/** One per scope: the session that coordinates it. */
export type Lease = {
  scope: string
  key: string
  name: string
  pid: number
  startedAt: number
  heartbeat: number
}

export type Tab = 'live' | 'transcript' | 'messages' | 'details' | 'history'

/** One brief this session sent to another over the bus. */
export type SentBrief = {
  at: number
  to: string
  marker: string
  subject: string
  // bus part: the target's bus name, the message's id as the messaging provider returned it, and when the
  // target acknowledged the brief. Absent on a brief an older version sent.
  toBus?: string
  id?: string
  ackedAt?: number
}

/** One row of a session's conversation, as the Transcript tab shows it. */
export type TranscriptRow = { who: 'you' | 'agent' | 'tool' | 'peer'; text: string; diff?: TranscriptDiff }

// ---- board part (wave 4): added in one block ----
/**
 * What an Edit or Write tool call changes, as the Transcript tab shows it: the first lines it
 * removes and adds, and how many more lines there were. Held in memory only, like the row.
 */
export type TranscriptDiff = { removed: string[]; added: string[]; more: number }
// ---- end of the board part's block ----

/** Where the person is on the board. */
export type Nav = {
  /** The scope whose contents are listed; null at the top. */
  at: string | null
  /** The row the cursor was on at each level, so going back returns to it. */
  cursors: Record<string, string>
  /** The session whose tabs are shown. */
  selected: string | null
  tab: Tab
  /** The selected session's tab fills the pane. */
  zoom: boolean
  /** Show every scope on the machine, not only those at or under this session's folder. */
  everywhere: boolean
  filter: string
  /** Keys are going into the filter. */
  isFiltering: boolean
  help: boolean
  /** The message box for the shown session is open. */
  composing: boolean
  /** The brief box for the shown session is open. */
  briefing: boolean
  // board: scrolling and the problems list. Optional: a value an older version stored has neither.
  /** Rows the shown tab's text is scrolled away from where it starts. Absent: 0. */
  scroll?: number
  /** The list of recent problems is shown where a session's tabs are. */
  problems?: boolean
  // board part (tree)
  /** The scopes folded shut in the tree, by id. Absent: every scope is open. */
  collapsed?: string[]
  // spawn part: the box to start a session is open, with what it will start. Absent: it is closed.
  starting?: Starting
}

/** A session about to be started from the board: the person writes its brief, then confirms. */
export type Starting = {
  /** The scope it starts in, by id, and by name for the box's title. */
  scope: string
  scopeName: string
  role: 'session' | 'coordinator'
  /** The name and folder it gets. Shown; never typed by the person. */
  name: string
  folder: string
  /** `tmux`: in a new tmux session. `background`: `claude --bg`. */
  how: 'tmux' | 'background'
}

/** `typing`: the person's keys are being forwarded to the pane. */
/**
 * `source`: `tmux` mirrors a pane and is typed into key by key; `terminal`
 * reads a terminal program's tab, which is typed into a line at a time when
 * `line` is present and is read-only otherwise; `remote` has no screen: a
 * prompt is written and the session's own copy of the plugin submits it.
 */
export type Mirror = {
  pane: string
  width: number
  height: number
  typing: boolean
  source: 'tmux' | 'terminal' | 'remote'
  /** A terminal tab that can be typed into a line at a time: the line being written, as shown. Absent: it cannot. */
  line?: string
} | null

/** A request a watched session holds for an answer. */
export type HeldRequest = { id: string; kind: 'permission' | 'question'; title: string; detail: string; options: string[] }

/** What a watched session last said about itself. */
export type Hands = {
  key: string
  status: string
  waitingFor?: string
  held: HeldRequest | null
  // hands part: why that session does not answer, or that it cannot or will not be watched, in words for the board.
  note?: string
} | null

// hands part: in a watched session, the board watching it, for the line above its prompt.
export type WatchedBy = { sessionId: string; name?: string } | null

/** A scope whose coordinator role this session is offered. */
export type Offer = { scopeId: string; scopeName: string } | null

declare module 'claude-code' {
  interface PluginState {
    'harness-coordinator': {
      snapshot: Shaped<Snapshot | null>
      leases: Shaped<Lease[]>
      nav: Shaped<Nav>
      /** The plugin version this session last loaded, to notice an update. */
      seenVersion: string | null
      /** Counts the mirror's frames, to redraw a surface that has no cell grid. */
      frame: number
      /** The shown session's conversation. Read from its transcript file; kept in this session only. */
      transcript: { key: string; rows: TranscriptRow[] } | null
      /** The session this board watches from inside, and what that session holds. */
      hands: Hands
      /** In a watched session: the request it is holding, for its own dialog. */
      asked: HeldRequest | null
      /** hands part. In a watched session: the board that watches it, while one does. */
      watchedBy: WatchedBy
      /** The bus as this session sees it: whether an agent-messaging@1 provider is available, each session's bus name, and the ids already announced. */
      bus: { isAvailable: boolean; ids: Record<string, string>; announced: string[]; sent: (SentBrief & { toKey: string })[] }
      offer: Offer
      /** Scope ids the person answered "not now" for, in this session. */
      declined: string[]
      /** The live mirror: the pane it shows, that pane's size, and whether keys go to it. */
      mirror: Mirror
      // board: counts the problems noted and cleared, to redraw the board's "problems" line.
      problems: number
    }
  }
}
