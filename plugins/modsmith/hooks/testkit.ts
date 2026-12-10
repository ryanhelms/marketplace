// What the Mod Studio's tests stand in for: the engine beneath the mod, and
// modsmith's MCP server answering through $.mcp. Not part of the hooks
// module: register.tsx never imports it.
import type { McpToolResult, On } from 'claude-code'

export const SERVER = 'plugin:modsmith:modsmith'

export const PANE_PROPS = {
  title: 'Mod Studio',
  isFocused: false,
  bodyColumns: 80,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 40 },
  view: {},
} as const

export type Call = { server: string; tool: string; args: Record<string, unknown> }

export type Answers = Record<string, (args: Record<string, unknown>) => McpToolResult>

export const text = (t: string, structuredContent?: unknown, isError = false): McpToolResult => ({
  content: [{ type: 'text', text: t }],
  isError,
  ...(structuredContent === undefined ? {} : { structuredContent }),
})

/**
 * A view tool's answer as $.mcp.call hands it to a mod on 2.1.341: the
 * server's structuredContent as one JSON text block, its summary dropped.
 */
export const view = (data: unknown): McpToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data) }], isError: false })

/** Recorded answers of modsmith's tools, as the server sends them. */
export const ANSWERS: Answers = {
  search_mods: () =>
    view({
      kind: 'gallery',
      source: 'search',
      title: 'Mods for "hooks"',
      query: 'hooks',
      category: null,
      page: 1,
      hasNext: false,
      rows: [
        {
          slug: 'tool-calls',
          name: 'Tool Calls',
          url: 'https://www.claudemod.com/mods/tool-calls',
          stars: 12,
          category: 'interface',
          badges: [],
          access: null,
          summary: 'Lists the tool calls of a session',
          author: null,
          published: null,
        },
      ],
      notice: null,
    }),
  get_mod: () =>
    view({
      kind: 'mod',
      slug: 'tool-calls',
      name: 'Tool Calls',
      description: 'Lists every tool call in a pane.',
      url: 'https://www.claudemod.com/mods/tool-calls',
      repository: 'https://github.com/acme/tool-calls',
      author: null,
      license: 'MIT',
      language: 'TypeScript',
      category: 'interface',
      stars: 12,
      access: ['Draws UI'],
      scannedCommit: null,
      scannedCommitUrl: null,
      installCommands: ['/plugin install tool-calls --marketplace acme/tool-calls'],
      tags: [],
      capabilities: null,
    }),
  api_lookup: () =>
    view({
      kind: 'api',
      query: '$.mcp',
      build: '2.1.341',
      knowledgeBuild: '2.1.337',
      path: '/x/claude-code.d.ts',
      entry: { name: '$.mcp', kind: 'noun', declaration: 'mcp: { call; connect }', doc: "The engine's MCP servers.", drift: null },
      methods: [
        { name: '$.mcp.call', kind: 'method', declaration: 'call', doc: 'Calls a tool. On a connected server.', drift: null },
        { name: '$.mcp.connect', kind: 'method', declaration: 'connect', doc: 'Connects a server.', drift: 'added' },
      ],
      removed: [],
    }),
  validate_mod: () => text('validate --strict: passed\n✔ Validation passed\n\nplugin test: passed\n 3 pass'),
  github_status: () => text('Signed in to GitHub as @octo, through the gh CLI.'),
  api_drift: () =>
    view({
      kind: 'drift',
      build: '2.1.341',
      knowledgeBuild: '2.1.337',
      path: '/x/claude-code.d.ts',
      added: ['$.ui.blit'],
      removed: [],
    }),
  scaffold_mod: args => text(`Wrote the ${String(args.kind)} mod "${String(args.name)}" in ${String(args.directory)}`),
}

/**
 * The engine beneath the mod: commands register, panes open, the session
 * starts, and modsmith's server answers from `answers`, or, given a
 * `refusal`, is not connected for that reason. Returns the calls the mod
 * made to the server, in order.
 */
export function engine(on: On, answers: Answers = ANSWERS, refusal?: string): Call[] {
  const calls: Call[] = []
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('mcp.connect', (_, e) => ({
    value:
      refusal === undefined
        ? { isConnected: true as const, server: e.server === 'modsmith' ? SERVER : e.server }
        : { isConnected: false as const, reason: 'failed' as const, message: refusal },
  }))
  on('mcp.call', (_, e) => {
    calls.push({ server: e.server, tool: e.tool, args: e.args })
    const answer = answers[e.tool]
    return { value: answer ? answer(e.args) : text(`No answer for ${e.tool}.`, undefined, true) }
  })
  return calls
}
