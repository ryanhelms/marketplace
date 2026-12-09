import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import {
  ackNote,
  busRoot,
  dispatchRow,
  inboxDir,
  isCoordinator,
  isLookDue,
  judge,
  markAcked,
  newestScript,
  outcomeOf,
  parseAcks,
  parseInbox,
  pollEveryMs,
  roleNote,
  sendCommand,
  sentId,
  staleSends,
  tooLong,
  wakeText,
  type Sent,
} from '../lib/bus'
import type { Snapshot } from '../lib/model'
import { AMBER, GREEN } from '../views/look'
import { BUS_FIRST, LEASES_TAG, SNAPSHOT_TAG, type On, type State } from './state'

// agent-bus: finding it, running it, the inbox and its bell, sending a brief,
// and the `dispatch` tool: who is offered it, what a call does, and how a call is drawn.

const DISPATCH_TOOL = 'mcp__harness-coordinator__dispatch'
const BRIEF_MARKER = 'HANDOFF'
/** The id of the role note among the system prompt's sections. */
const ROLE_SECTION = 'harness-coordinator:role'
/** What the model is told when the role it was told of has ended. */
const ROLE_ENDED = 'harness-coordinator: this session no longer coordinates a scope and is no lane in one. Earlier notes about its role no longer hold.'

/** The role note from what this session last knew: no engine call, so it is ready at once. */
function roleNow(state: State): string {
  const known = state.known
  return known ? roleNote(known.snapshot, known.leases, state.selfKey) : ''
}

// The atoms this file reads or writes. An atom is declared in each file that uses it: the engine
// lists a module's state from declarations it can read in the file itself, and refuses an atom
// imported from another file. state.ts lists them all, and holds the tags and the first values
// that are more than a literal, so the copies cannot differ in those.
const snapshotAtom = atom({ plugin: 'harness-coordinator', key: 'snapshot' } as const, null, SNAPSHOT_TAG)
const leasesAtom = atom({ plugin: 'harness-coordinator', key: 'leases' } as const, [], LEASES_TAG)
const busAtom = atom({ plugin: 'harness-coordinator', key: 'bus' } as const, BUS_FIRST)

/** How to run agent-bus: the setting, or the newest copy among the installed plugins. */
export async function findBus($: EngineInterface, state: State) {
  if (!state.settings.bus.enabled) return
  let command = state.settings.bus.command
  if (!command) {
    const home = await $.env.get('HOME').catch(() => undefined)
    const cache = home ? `${home}/.claude/plugins/cache` : undefined
    const found: { path: string; mtimeMs: number }[] = []
    for (const market of cache ? await $.fs.list(cache).catch(() => []) : []) {
      const copies = `${cache}/${market.name}/agent-bus`
      for (const version of await $.fs.list(copies).catch(() => [])) {
        const path = `${copies}/${version.name}/scripts/agent-bus`
        const stat = await $.fs.stat(path).catch(() => undefined)
        if (stat?.kind === 'file') found.push({ path, mtimeMs: stat.mtimeMs })
      }
    }
    const script = newestScript(found)
    command = script ? ['node', script] : undefined
  }
  if (!command) return
  state.bus.command = command
  const status = await runBus($, state, ['status'], undefined)
  state.bus.root = status && status.exitCode === 0 ? busRoot(status.stdout) : undefined
  await update($, busAtom, bus => ({ ...bus, isAvailable: true }))
}

/** Run agent-bus as one agent. The child gets only the variables it needs. */
async function runBus($: EngineInterface, state: State, args: string[], busId: string | undefined) {
  if (!state.bus.command) return undefined
  // Each name is spelled out: the engine lists the variables a module reads.
  const env: Record<string, string> = {}
  const put = (name: string, value: string | undefined) => {
    if (value) env[name] = value
  }
  put('PATH', await $.env.get('PATH').catch(() => undefined))
  put('HOME', await $.env.get('HOME').catch(() => undefined))
  put('XDG_STATE_HOME', await $.env.get('XDG_STATE_HOME').catch(() => undefined))
  put('AGENT_BUS_ROOT', await $.env.get('AGENT_BUS_ROOT').catch(() => undefined))
  put('AGENT_BUS_CONFIG', await $.env.get('AGENT_BUS_CONFIG').catch(() => undefined))
  put('AGENT_BUS_AGENT', busId)
  try {
    return await $.process.run([...state.bus.command, ...args], { env, timeoutMs: 20000 })
  } catch {
    return undefined
  }
}

/** Register the tool as the model reads it. The answer's `dispose` takes it off the session's list again. */
function registerDispatch($: EngineInterface) {
  return $.tool.register({
    name: 'dispatch',
    title: 'Brief a session',
    description:
      'Send a brief to another agent session on this machine over agent-bus. You have this tool because this session coordinates a scope. It reaches a lane of that scope, the coordinator of a scope directly beneath it, or a session in a scope beneath it that has no coordinator of its own. The person is asked to confirm unless their own config says not to. The receiving session is woken to read the brief, and is asked to acknowledge it.',
    inputSchema: {
      type: 'object',
      properties: {
        to: { type: 'string', description: "The target session's name, as the board shows it, or its bus name." },
        subject: { type: 'string', description: 'One line that names the work.' },
        text: { type: 'string', description: 'The brief itself. At most 16384 bytes: for more, put the detail in a file and name the file.' },
      },
      required: ['to', 'subject', 'text'],
    },
  })
}

/**
 * Offer the dispatch tool to this session's model while the session coordinates a scope, and
 * take it away when it stops. A convenience only: the `tool.run` hook judges every call itself.
 * Called after each scan round and at each look at the inbox.
 */
export async function offerDispatch($: EngineInterface, state: State) {
  if (!state.bus.command || state.bus.isSettlingTool) return
  state.bus.isSettlingTool = true
  try {
    const snapshot = await read($, snapshotAtom)
    const isWanted = snapshot !== null && isCoordinator(snapshot, await read($, leasesAtom), state.selfKey)
    if (isWanted && !state.bus.tool) {
      state.bus.tool = await registerDispatch($)
    } else if (!isWanted && state.bus.tool) {
      const held = state.bus.tool
      state.bus.tool = undefined
      await held.dispose()
    } else if (!isWanted && !state.bus.hasLookedForTool) {
      // A registration this copy holds no handle for (one made at session start) is taken off:
      // registering the name again gives a handle that removes it.
      const listed = await $.tool.list()
      if (listed.some(item => item.name === DISPATCH_TOOL)) await (await registerDispatch($)).dispose()
    }
    state.bus.hasLookedForTool = true
  } finally {
    state.bus.isSettlingTool = false
  }
}

/**
 * The bell. The inbox is a folder of agent-bus's own: listing it costs no process. Only when
 * the listing has changed is agent-bus asked what is unhandled, and the session woken once for
 * each message not yet announced. Where the folder cannot be read, agent-bus is asked each time.
 * While the session is idle and the bus has been quiet, the looks are a minute apart.
 */
export async function checkInbox($: EngineInterface, state: State) {
  await offerDispatch($, state).catch(() => undefined)
  const { busId, root } = state.bus
  if (!busId) return
  const now = await $.clock.now()
  state.bus.activeAt ??= now
  const fastMs = state.settings.bus.pollSeconds * 1000
  const self = (await read($, snapshotAtom))?.sessions.find(member => member.key === state.selfKey)
  if (!isLookDue(now, state.bus.lookedAt, pollEveryMs(fastMs, self?.state === 'idle', now - state.bus.activeAt), fastMs)) return
  state.bus.lookedAt = now

  // `undefined`: the folder cannot be read, so its listing says nothing.
  let names: string | undefined
  if (root) {
    const dir = inboxDir(root, busId)
    names = await $.fs.list(dir).then(
      entries => entries.map(entry => entry.name).join(' '),
      () => undefined,
    )
    // No folder yet is an answer: nothing has arrived. Anything else is not.
    if (names === undefined && (await $.fs.exists(dir).catch(() => true)) === false) names = ''
  }
  if (names !== undefined && names === state.bus.inbox) return
  const listed = await runBus($, state, ['inbox', '--json'], busId)
  if (!listed || listed.exitCode !== 0) return
  // Kept only now: a look that failed is made again.
  if (names !== undefined) state.bus.inbox = names

  const acks = parseAcks(listed.stdout)
  if (acks.length) {
    const before = (await read($, busAtom)).sent
    if (markAcked(before, acks, now) !== before) await update($, busAtom, bus => ({ ...bus, sent: markAcked(bus.sent, acks, now) }))
  }
  const announced = (await read($, busAtom)).announced
  const fresh = parseInbox(listed.stdout).filter(message => !announced.includes(message.id))
  if (!fresh.length) return
  state.bus.activeAt = now
  await update($, busAtom, bus => ({ ...bus, announced: [...bus.announced, ...fresh.map(message => message.id)].slice(-200) }))
  const command = (state.bus.command ?? []).map(part => (/^[A-Za-z0-9_./-]+$/.test(part) ? part : `'${part.replace(/'/g, `'\\''`)}'`)).join(' ')
  void $.prompt.submit({ text: wakeText(busId, fresh, command) })
}

/**
 * Send a brief to another session over the bus. The rule is checked first;
 * the person confirms unless the scope's config says not to, or they wrote
 * the brief themselves on the board. Returns what to tell the sender.
 */
export async function sendBrief($: EngineInterface, state: State, to: string, subject: string, text: string, isFromPerson: boolean) {
  if (!state.bus.command || !state.bus.busId) return 'Not sent: agent-bus is not installed, or this session is not on the bus yet.'
  const snapshot = await read($, snapshotAtom)
  if (!snapshot) return 'Not sent: the running sessions are not known yet.'
  const verdict = judge(snapshot, await read($, leasesAtom), state.bus.presence, state.selfKey, to)
  if (!verdict.ok) return `Not sent: ${verdict.reason}`
  const command = sendCommand(verdict.busId, BRIEF_MARKER, subject, text)
  if (!command) return 'Not sent: a brief needs a subject and a text.'
  const long = tooLong(text)
  if (long) return `Not sent: ${long}`
  if (verdict.confirm && !isFromPerson) {
    const question = `Send this brief to ${verdict.name}?\n\n${subject}\n${text.length > 600 ? `${text.slice(0, 600)}…` : text}`
    const chosen = await $.ui.ask(question, ['Send', 'Do not send']).catch(() => 'Do not send')
    if (chosen !== 'Send') return 'Not sent: the person did not confirm it.'
  }
  const sent = await runBus($, state, command.args, state.bus.busId)
  if (!sent || sent.exitCode !== 0) return `Not sent: agent-bus refused it. ${(sent?.stderr || sent?.stdout || '').trim().slice(0, 300)}`
  const at = await $.clock.now()
  // A send is activity: the inbox is looked at often again, for the answer.
  state.bus.activeAt = at
  const record: Sent = { at, from: state.bus.busId, to: verdict.busId, toKey: verdict.key, marker: BRIEF_MARKER, subject: command.subject, text }
  if (state.dir) {
    const log = `${state.dir}/sends`
    await $.fs.write(`${log}/${at}-${verdict.busId}.json`, JSON.stringify(record)).catch(() => undefined)
    // The log keeps its newest files. Every session writes here, so a file may be gone already.
    const names = (await $.fs.list(log).catch(() => [])).map(entry => entry.name)
    for (const name of staleSends(names)) await $.fs.remove(`${log}/${name}`).catch(() => undefined)
  }
  const id = sentId(sent.stdout)
  await update($, busAtom, bus => ({
    ...bus,
    sent: [...bus.sent, { at, to: verdict.name, toKey: verdict.key, marker: BRIEF_MARKER, subject: record.subject, toBus: verdict.busId, ...(id ? { id } : {}) }].slice(-100),
  }))
  return `Sent to ${verdict.name} over the bus. It is asked to acknowledge.`
}

/** What the board shows of the bus for the shown session. */
export async function busView($: EngineInterface, state: State, snapshot: Snapshot, key: string | undefined) {
  const bus = await read($, busAtom)
  const now = await $.clock.now()
  const verdict = key ? judge(snapshot, await read($, leasesAtom), state.bus.presence, state.selfKey, key) : undefined
  return {
    isAvailable: bus.isAvailable,
    // A presence file exists with or without the bus: it is a bus name only when the bus is there.
    busId: key && bus.isAvailable ? bus.ids[key] : undefined,
    canBrief: bus.isAvailable && verdict?.ok === true,
    whyNot: verdict && !verdict.ok ? verdict.reason : undefined,
    // `ack`: whether the target acknowledged the brief, in words and a tone for the view.
    sent: key ? bus.sent.filter(item => item.toKey === key).map(item => ({ ...item, ack: ackNote(item, now) })) : [],
  }
}

export function registerBus(on: On, state: State) {
  // The role note in the system prompt, at the start of a thread and after a compaction. The
  // engine keeps a thread's prompt as first sent, so a change later goes beside a prompt (below).
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (e.traits.includes('teammate') || e.traits.includes('bare') || e.traits.includes('analysis')) return composed
    const text = roleNow(state)
    state.bus.roleGiven ??= text
    if (!text) return composed
    return { sections: [...composed.sections.filter(section => section.id !== ROLE_SECTION), { id: ROLE_SECTION, text, scope: 'session' as const }] }
  })

  // The role changed since the model was told: the new note rides beside the next prompt, unseen
  // by the person. Nothing is added before the prompt was first composed, which carries it, nor to
  // a slash command: the plugin's own answer themselves, and the model may never read it there.
  on('prompt.submit', ($, e, next) => {
    let note: string | undefined
    if (e.command !== undefined) return next(e)
    try {
      const text = roleNow(state)
      const given = state.bus.roleGiven
      if (given !== undefined && text !== given) {
        state.bus.roleGiven = text
        note = text || ROLE_ENDED
      }
    } catch {
      // A note that cannot be made never holds up the person's prompt.
    }
    return note === undefined ? next(e) : next({ ...e, context: [...(e.context ?? []), note] })
  })

  // The model's way to send a brief. Every check is made here, not left to the caller.
  on('tool.run', { tool: DISPATCH_TOOL }, async ($, e) => {
    const input = e as unknown as { to?: unknown; subject?: unknown; text?: unknown }
    if (typeof input.to !== 'string' || typeof input.subject !== 'string' || typeof input.text !== 'string') {
      return { result: 'Not sent: `to`, `subject` and `text` are required.' }
    }
    return { result: await sendBrief($, state, input.to, input.subject, input.text, false) }
  })

  // A call of the tool in the conversation: whom the brief is for and its subject on one line,
  // then the first lines of its text. The full view (ctrl+o) is the engine's own.
  on('ui.render', { component: 'ToolUse', props: { tool: DISPATCH_TOOL } }, ($, e, next) => {
    if (e.props.isExpanded || e.props.isInterrupted) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const row = dispatchRow(e.props.input, undefined)
    return (
      <Box flexDirection="column">
        <Text bold>{row.title}</Text>
        {row.preview.map(line => (
          <Text dimColor>{line}</Text>
        ))}
      </Box>
    )
  })

  // How it ended, under that row: green when it went, amber with the reason when it did not.
  on('ui.render', { component: 'ToolResult', props: { tool: DISPATCH_TOOL } }, ($, e, next) => {
    const outcome = e.props.isExpanded || e.props.isErrored ? undefined : outcomeOf(e.props.output)
    if (!outcome) return next(e)
    const { Text } = $.ui.resolve(e)
    return <Text color={outcome.isSent ? GREEN : AMBER}>{outcome.text}</Text>
  })
}
