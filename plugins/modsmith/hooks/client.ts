// The one way the Mod Studio reaches modsmith's MCP server: $.mcp.connect by
// the key in the plugin's own .mcp.json, then $.mcp.call with the name the
// engine answers (usually plugin:modsmith:modsmith). The module has no Node
// and no network of its own, so every answer comes from the server.
import type { EngineInterface } from 'claude-code'

export type Dollar = EngineInterface

/** The server's key in .mcp.json. */
export const SERVER_KEY = 'modsmith'

/** A tool's answer: its text blocks joined, its structured data, and whether it failed. */
export type Answer = { text: string; data: unknown; isError: boolean }

/**
 * The name the engine runs modsmith's server under; rejects with the
 * engine's reason. Asked on every call: connect answers at once for a server
 * already connected, and a server that restarts or reconnects is found again.
 */
export async function serverName($: Dollar): Promise<string> {
  const c = await $.mcp.connect(SERVER_KEY)
  if (!c.isConnected) throw new Error(`The modsmith server is not available: ${c.message}`)
  return c.server
}

/** Calls one of modsmith's tools. Rejects only when the call could not be made. */
export async function callTool($: Dollar, tool: string, args: Record<string, unknown> = {}): Promise<Answer> {
  const server = await serverName($)
  const r = await $.mcp.call(server, tool, args)
  const text = r.content
    .map(block => (block.type === 'text' && typeof block.text === 'string' ? block.text : ''))
    .filter(t => t !== '')
    .join('\n')
  return { text, data: r.structuredContent ?? jsonObjectOf(text), isError: r.isError }
}

/**
 * Structured data sent as text. For a tool with an output schema, Claude
 * Code's $.mcp.call answers the structuredContent as one JSON text block in
 * place of the server's summary (seen on 2.1.341), so read it back from there.
 */
function jsonObjectOf(text: string): Record<string, unknown> | undefined {
  if (!text.trimStart().startsWith('{')) return undefined
  try {
    return objectOf(JSON.parse(text))
  } catch {
    return undefined
  }
}

/** Calls a tool and rejects with its own text when it reports a failure. */
export async function askTool($: Dollar, tool: string, args: Record<string, unknown> = {}): Promise<Answer> {
  const a = await callTool($, tool, args)
  if (a.isError) throw new Error(a.text || `${tool} failed with no message.`)
  return a
}

/** An error's message, for showing to the person. */
export const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Shortens text to max characters. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : `${t.slice(0, Math.max(1, max - 1))}…`
}

/** A record, or undefined: for reading structured data defensively. */
export const objectOf = (v: unknown): Record<string, unknown> | undefined =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined

export const stringOf = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)
export const nullableString = (v: unknown): string | null => (typeof v === 'string' ? v : null)
export const numberOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
export const stringsOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
