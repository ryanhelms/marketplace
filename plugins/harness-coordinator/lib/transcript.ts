// A Claude session's conversation, read from its transcript file: where the
// file is, and which of its records are worth showing. Pure. The caller reads
// the end of the file by byte range and hands the text here; nothing read is
// written anywhere.

import type { TranscriptDiff, TranscriptRow } from '../types'

export type { TranscriptRow } from '../types'

/** How much of the end of the file is read: records can be large, the view needs only the last few. */
export const TAIL_BYTES = 256 * 1024
const MAX_ROWS = 60
const MAX_TEXT = 600

/** The transcript file of a Claude session: its folder with every other character made a dash, then its id. */
export function transcriptPath(home: string, cwd: string, key: string): string | undefined {
  const id = /^claude:([A-Za-z0-9-]+)$/.exec(key)?.[1]
  if (!id || !home || !cwd) return undefined
  return `${home.replace(/\/+$/, '')}/.claude/projects/${cwd.replace(/[^A-Za-z0-9]/g, '-')}/${id}.jsonl`
}

function clip(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT - 1)}…` : flat
}

/** A short form of a tool call's input: its command, path or pattern, whichever it has. */
function brief(input: unknown): string {
  if (!input || typeof input !== 'object') return ''
  const fields = input as Record<string, unknown>
  for (const name of ['command', 'file_path', 'path', 'pattern', 'query', 'url', 'description', 'prompt', 'skill']) {
    if (typeof fields[name] === 'string') return fields[name] as string
  }
  return ''
}

/** The most lines of a change the Transcript tab shows, removed and added together. */
const DIFF_LINES = 8
const DIFF_TEXT = 200

/** The lines of a text, each cut to a length a row can show; tabs made spaces. */
function linesOf(text: string): string[] {
  const lines = text.replace(/\t/g, '  ').split('\n')
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines.map(line => (line.length > DIFF_TEXT ? `${line.slice(0, DIFF_TEXT - 1)}…` : line))
}

/**
 * What an Edit, MultiEdit or Write call changes: its first lines removed and added, at most
 * `DIFF_LINES` in all, and how many more there were. Undefined for any other call, or one whose
 * input is not what those tools take.
 */
export function diffOf(name: string, input: unknown): TranscriptDiff | undefined {
  if (!input || typeof input !== 'object') return undefined
  const fields = input as Record<string, unknown>
  const pairs: { old: string; new: string }[] = []
  if (name === 'Edit' && typeof fields.old_string === 'string' && typeof fields.new_string === 'string') {
    pairs.push({ old: fields.old_string, new: fields.new_string })
  } else if (name === 'MultiEdit' && Array.isArray(fields.edits)) {
    for (const edit of fields.edits as { old_string?: unknown; new_string?: unknown }[]) {
      if (edit && typeof edit.old_string === 'string' && typeof edit.new_string === 'string') pairs.push({ old: edit.old_string, new: edit.new_string })
    }
  } else if (name === 'Write' && typeof fields.content === 'string') {
    pairs.push({ old: '', new: fields.content })
  }
  if (pairs.length === 0) return undefined
  const removed = pairs.flatMap(pair => (pair.old === '' ? [] : linesOf(pair.old)))
  const added = pairs.flatMap(pair => (pair.new === '' ? [] : linesOf(pair.new)))
  // Half the room each, and what one side leaves unused goes to the other.
  const half = Math.floor(DIFF_LINES / 2)
  const takeRemoved = Math.min(removed.length, Math.max(half, DIFF_LINES - added.length))
  const takeAdded = Math.min(added.length, DIFF_LINES - takeRemoved)
  return { removed: removed.slice(0, takeRemoved), added: added.slice(0, takeAdded), more: removed.length - takeRemoved + added.length - takeAdded }
}

function rowsOf(record: unknown): TranscriptRow[] {
  if (!record || typeof record !== 'object') return []
  const item = record as { type?: unknown; isMeta?: unknown; origin?: { kind?: unknown }; message?: { content?: unknown } }
  const content = item.message?.content
  const blocks: unknown[] = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
  const rows: TranscriptRow[] = []
  for (const raw of blocks) {
    const block = raw as { type?: unknown; text?: unknown; name?: unknown; input?: unknown }
    if (item.type === 'user' && block.type === 'text' && typeof block.text === 'string') {
      const kind = item.origin?.kind
      // A message from another session is shown as such; engine notes and task notices are not shown.
      if (kind === 'peer') rows.push({ who: 'peer', text: clip(block.text) })
      else if (item.isMeta !== true && (kind === undefined || kind === 'human')) rows.push({ who: 'you', text: clip(block.text) })
    } else if (item.type === 'assistant' && block.type === 'text' && typeof block.text === 'string') {
      rows.push({ who: 'agent', text: clip(block.text) })
    } else if (item.type === 'assistant' && block.type === 'tool_use' && typeof block.name === 'string') {
      const diff = diffOf(block.name, block.input)
      rows.push({ who: 'tool', text: clip(`${block.name} ${brief(block.input)}`), ...(diff ? { diff } : {}) })
    }
  }
  return rows.filter(row => row.text !== '')
}

/**
 * The rows in the end of a transcript file. `isWhole` says the text starts at
 * the start of the file; otherwise its first line is a cut record and is
 * dropped. A line that is not a whole record (cut, or longer than what was
 * read) is skipped.
 */
export function parseTail(text: string, isWhole: boolean): TranscriptRow[] {
  const lines = text.split('\n')
  if (!isWhole) lines.shift()
  const rows: TranscriptRow[] = []
  for (const line of lines) rows.push(...(lineRows(line) ?? []))
  return rows.slice(-MAX_ROWS)
}

/** The rows of one line of the file, or undefined when the line is not a whole record. */
function lineRows(line: string): TranscriptRow[] | undefined {
  if (!line.startsWith('{')) return undefined
  try {
    return rowsOf(JSON.parse(line))
  } catch {
    return undefined
  }
}

/** Which bytes of the file to read. `isFresh`: the end of the file, read anew; otherwise only what was added. */
export type TailRange = { offset: number; length: number; isFresh: boolean }

/**
 * The bytes to read from a file that is now `size` bytes long, when every
 * byte before `at` has been taken already. Only what was added is read. The
 * end of the file is read anew when nothing was taken yet (`at` undefined or
 * negative), when the file is shorter than what was taken (it was replaced),
 * or when more was added than the view shows.
 */
export function tailRange(at: number | undefined, size: number): TailRange {
  if (at === undefined || at < 0 || at > size || size - at > TAIL_BYTES) {
    const offset = Math.max(0, size - TAIL_BYTES)
    return { offset, length: size - offset, isFresh: true }
  }
  return { offset: at, length: size - at, isFresh: false }
}

/** How many bytes a text takes in the file (UTF-8). */
function byteLength(text: string): number {
  let bytes = 0
  for (const char of text) {
    const point = char.codePointAt(0) as number
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4
  }
  return bytes
}

/**
 * The rows after reading `text`, the bytes of `range` of a file of `size`
 * bytes, and where the next read starts. Rows read before are kept in front
 * of the new ones, unless the read was a fresh one.
 *
 * A last line with no line end is taken when it is a whole record. When it
 * is not (it is still being written), it is left for the next read: `at`
 * points at its first byte. When its bytes cannot be counted (the range cut a
 * character), `at` is -1 and the next read is a fresh one.
 */
export function takeTail(before: TranscriptRow[], text: string, range: TailRange, size: number): { rows: TranscriptRow[]; at: number } {
  const lines = text.split('\n')
  if (range.isFresh && range.offset > 0) lines.shift()
  const last = lines.pop() ?? ''
  const rows: TranscriptRow[] = range.isFresh ? [] : [...before]
  for (const line of lines) rows.push(...(lineRows(line) ?? []))
  let at = size
  if (last !== '') {
    const whole = lineRows(last)
    if (whole) rows.push(...whole)
    else at = last.includes('\ufffd') ? -1 : size - byteLength(last)
  }
  return { rows: rows.slice(-MAX_ROWS), at }
}
