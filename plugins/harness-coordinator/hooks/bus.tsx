import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import {
  ackNote,
  dispatchRow,
  formatBriefPayload,
  isCoordinator,
  isLookDue,
  judge,
  markAcked,
  outcomeOf,
  parseMessagingEvents,
  parseSpiAcks,
  parseSpiMessages,
  pollEveryMs,
  roleNote,
  staleSends,
  tooLong,
  wakeText,
  type Sent,
} from '../lib/bus'
import type { Snapshot } from '../lib/model'
import type { AgentMessagingMessage } from '../lib/spi'
import { AMBER, GREEN } from '../views/look'
import { ensureMessagingSubscription, invokeSpi, messagingSpoolPath, resolveSpi } from './spi'
import { BUS_FIRST, LEASES_TAG, SNAPSHOT_TAG, type On, type State } from './state'

// Messaging over agent-messaging@1 SPI: finding a provider, registering a CloudEvents
// message.received subscription, checking inbound messages/acks, sending a brief,
// and the `dispatch` tool.

const DISPATCH_TOOL = 'mcp__harness-coordinator__dispatch'
const BRIEF_MARKER = 'HANDOFF'
const MESSAGING_CONTRACT_RANGE = '^1.0.0'
/** The id of the role note among the system prompt's sections. */
const ROLE_SECTION = 'harness-coordinator:role'
/** What the model is told when the role it was told of has ended. */
const ROLE_ENDED = 'harness-coordinator: this session no longer coordinates a scope and is no lane in one. Earlier notes about its role no longer hold.'

/** The role note from what this session last knew: no engine call, so it is ready at once. */
function roleNow(state: State): string {
  const known = state.known
  return known ? roleNote(known.snapshot, known.leases, state.selfKey) : ''
}

// The atoms this file reads or writes.
const snapshotAtom = atom({ plugin: 'harness-coordinator', key: 'snapshot' } as const, null, SNAPSHOT_TAG)
const leasesAtom = atom({ plugin: 'harness-coordinator', key: 'leases' } as const, [], LEASES_TAG)
const busAtom = atom({ plugin: 'harness-coordinator', key: 'bus' } as const, BUS_FIRST)

/** Resolve and initialize the active `agent-messaging@1` SPI provider (fail-open when none exists). */
export async function findBus($: EngineInterface, state: State) {
  if (!state.settings.bus.enabled) return
  const now = await $.clock.now()
  const { resolution } = await resolveSpi($, state, 'agent-messaging@1', {
    requiredFeatures: ['status', 'send'],
    contractRange: MESSAGING_CONTRACT_RANGE,
    now,
  })
  if (!resolution.provider) return

  const status = await invokeSpi(
    $,
    state,
    'agent-messaging@1',
    'status',
    { identity: state.bus.busId ?? null },
    { requiredFeatures: ['status', 'send'], contractRange: MESSAGING_CONTRACT_RANGE, now },
  )
  if (!status.ok || status.result.connected === false) return

  state.bus.provider = status.provider
  state.bus.features = status.features
  state.bus.maxBodyBytes = status.result.maxBodyBytes ?? status.metadata?.maxBodyBytes
  await ensureMessagingSubscription($, state, now).catch(() => undefined)
  await update($, busAtom, bus => ({ ...bus, isAvailable: true }))
}

/** Register the tool as the model reads it. The answer's `dispose` takes it off the session's list again. */
function registerDispatch($: EngineInterface) {
  return $.tool.register({
    name: 'dispatch',
    title: 'Brief a session',
    description:
      'Send a brief to another agent session on this machine over the active agent-messaging@1 provider. You have this tool because this session coordinates a scope. It reaches a lane of that scope, the coordinator of a scope directly beneath it, or a session in a scope beneath it that has no coordinator of its own. The person is asked to confirm unless their own config says not to. The receiving session is woken to read the brief, and is asked to acknowledge it.',
    inputSchema: {
      type: 'object',
      properties: {
        to: { type: 'string', description: "The target session's name, as the board shows it, or its bus name." },
        subject: { type: 'string', description: 'One line that names the work.' },
        text: { type: 'string', description: 'The brief itself. Keep briefs concise; for large payloads, put the detail in a file and name the file.' },
      },
      required: ['to', 'subject', 'text'],
    },
  })
}

/**
 * Offer the dispatch tool to this session's model while the session coordinates a scope, and
 * take it away when it stops.
 */
export async function offerDispatch($: EngineInterface, state: State) {
  if (!state.bus.provider || state.bus.isSettlingTool) return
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
      const listed = await $.tool.list()
      if (listed.some(item => item.name === DISPATCH_TOOL)) await (await registerDispatch($)).dispose()
    }
    state.bus.hasLookedForTool = true
  } finally {
    state.bus.isSettlingTool = false
  }
}

/**
 * Read newly arrived `message.received` CloudEvents from this plugin's own subscription spool
 * and, when supported by the provider, `agent-messaging@1` `inbox` operation.
 */
export async function checkInbox($: EngineInterface, state: State) {
  await offerDispatch($, state).catch(() => undefined)
  const { busId, provider } = state.bus
  if (!busId || !provider) return
  const now = await $.clock.now()
  state.bus.activeAt ??= now
  const fastMs = state.settings.bus.pollSeconds * 1000
  const self = (await read($, snapshotAtom))?.sessions.find(member => member.key === state.selfKey)
  if (!isLookDue(now, state.bus.lookedAt, pollEveryMs(fastMs, self?.state === 'idle', now - state.bus.activeAt), fastMs)) return
  state.bus.lookedAt = now

  const collected: AgentMessagingMessage[] = []
  if (state.dir) {
    const spool = messagingSpoolPath(state.dir)
    const chunk = await $.fs.read(spool, { offset: state.bus.eventOffset }).catch(() => undefined)
    if (typeof chunk === 'string' && chunk.length > 0) {
      const parsed = parseMessagingEvents(chunk, 0)
      state.bus.eventOffset += parsed.nextOffset
      collected.push(...parsed.events)
    }
  }

  if (state.bus.features?.includes('inbox')) {
    const inboxRes = await invokeSpi(
      $,
      state,
      'agent-messaging@1',
      'inbox',
      { limit: 50, identity: busId },
      { requiredFeatures: ['status', 'send'], contractRange: MESSAGING_CONTRACT_RANGE, now },
    )
    if (inboxRes.ok && Array.isArray(inboxRes.result?.messages)) {
      collected.push(...inboxRes.result.messages)
    }
  }

  if (!collected.length) return

  const deduped = new Map<string, AgentMessagingMessage>()
  for (const item of collected) {
    if (item && typeof item.id === 'string' && item.id) deduped.set(item.id, item)
  }
  const items = [...deduped.values()]

  const acks = parseSpiAcks(items)
  if (acks.length) {
    const before = (await read($, busAtom)).sent
    if (markAcked(before, acks, now) !== before) await update($, busAtom, bus => ({ ...bus, sent: markAcked(bus.sent, acks, now) }))
  }
  const announced = (await read($, busAtom)).announced
  const fresh = parseSpiMessages(items).filter(message => !announced.includes(message.id))
  if (!fresh.length) return
  state.bus.activeAt = now
  await update($, busAtom, bus => ({ ...bus, announced: [...bus.announced, ...fresh.map(message => message.id)].slice(-200) }))
  void $.prompt.submit({ text: wakeText(busId, fresh, provider) })
}

/**
 * Send a brief to another session via `agent-messaging@1`.
 */
export async function sendBrief($: EngineInterface, state: State, to: string, subject: string, text: string, isFromPerson: boolean) {
  if (!state.bus.provider || !state.bus.busId) return 'Not sent: no agent-messaging@1 provider is available, or this session is not registered yet.'
  const snapshot = await read($, snapshotAtom)
  if (!snapshot) return 'Not sent: the running sessions are not known yet.'
  const verdict = judge(snapshot, await read($, leasesAtom), state.bus.presence, state.selfKey, to)
  if (!verdict.ok) return `Not sent: ${verdict.reason}`
  const payload = formatBriefPayload(verdict.busId, BRIEF_MARKER, subject, text)
  if (!payload) return 'Not sent: a brief needs a subject and a text.'
  const long = tooLong(text, state.bus.maxBodyBytes, state.bus.provider)
  if (long) return `Not sent: ${long}`
  if (verdict.confirm && !isFromPerson) {
    const question = `Send this brief to ${verdict.name}?\n\n${subject}\n${text.length > 600 ? `${text.slice(0, 600)}…` : text}`
    const chosen = await $.ui.ask(question, ['Send', 'Do not send']).catch(() => 'Do not send')
    if (chosen !== 'Send') return 'Not sent: the person did not confirm it.'
  }
  const at = await $.clock.now()
  const correlationId = `hc:${state.bus.busId}:${at}`
  const sent = await invokeSpi(
    $,
    state,
    'agent-messaging@1',
    'send',
    { to: payload.to, room: null, body: payload.body, correlationId },
    { requiredFeatures: ['status', 'send'], contractRange: MESSAGING_CONTRACT_RANGE, now: at },
  )
  if (!sent.ok || !sent.result.delivered) {
    const reason = sent.ok ? 'delivery refused' : sent.error.message
    return `Not sent: ${state.bus.provider} refused it. ${reason.trim().slice(0, 300)}`
  }
  state.bus.activeAt = at
  const record: Sent = { at, from: state.bus.busId, to: verdict.busId, toKey: verdict.key, marker: BRIEF_MARKER, subject: payload.subject, text }
  if (state.dir) {
    const log = `${state.dir}/sends`
    await $.fs.write(`${log}/${at}-${verdict.busId}.json`, JSON.stringify(record)).catch(() => undefined)
    const names = (await $.fs.list(log).catch(() => [])).map(entry => entry.name)
    for (const name of staleSends(names)) await $.fs.remove(`${log}/${name}`).catch(() => undefined)
  }
  const id = typeof sent.result.messageId === 'string' && sent.result.messageId ? sent.result.messageId : undefined
  await update($, busAtom, bus => ({
    ...bus,
    sent: [...bus.sent, { at, to: verdict.name, toKey: verdict.key, marker: BRIEF_MARKER, subject: record.subject, toBus: verdict.busId, ...(id ? { id } : {}) }].slice(-100),
  }))
  return `Sent to ${verdict.name} via ${state.bus.provider}. It is asked to acknowledge.`
}

/** What the board shows of the bus for the shown session. */
export async function busView($: EngineInterface, state: State, snapshot: Snapshot, key: string | undefined) {
  const bus = await read($, busAtom)
  const now = await $.clock.now()
  const verdict = key ? judge(snapshot, await read($, leasesAtom), state.bus.presence, state.selfKey, key) : undefined
  return {
    isAvailable: bus.isAvailable,
    busId: key && bus.isAvailable ? bus.ids[key] : undefined,
    canBrief: bus.isAvailable && verdict?.ok === true,
    whyNot: verdict && !verdict.ok ? verdict.reason : undefined,
    sent: key ? bus.sent.filter(item => item.toKey === key).map(item => ({ ...item, ack: ackNote(item, now) })) : [],
  }
}

export function registerBus(on: On, state: State) {
  on('prompt.compose', async ($, e, next) => {
    const composed = await next(e)
    if (e.traits.includes('teammate') || e.traits.includes('bare') || e.traits.includes('analysis')) return composed
    const text = roleNow(state)
    state.bus.roleGiven ??= text
    if (!text) return composed
    return { sections: [...composed.sections.filter(section => section.id !== ROLE_SECTION), { id: ROLE_SECTION, text, scope: 'session' as const }] }
  })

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

  on('tool.run', { tool: DISPATCH_TOOL }, async ($, e) => {
    const input = e as unknown as { to?: unknown; subject?: unknown; text?: unknown }
    if (typeof input.to !== 'string' || typeof input.subject !== 'string' || typeof input.text !== 'string') {
      return { result: 'Not sent: `to`, `subject` and `text` are required.' }
    }
    return { result: await sendBrief($, state, input.to, input.subject, input.text, false) }
  })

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

  on('ui.render', { component: 'ToolResult', props: { tool: DISPATCH_TOOL } }, ($, e, next) => {
    const outcome = e.props.isExpanded || e.props.isErrored ? undefined : outcomeOf(e.props.output)
    if (!outcome) return next(e)
    const { Text } = $.ui.resolve(e)
    return <Text color={outcome.isSent ? GREEN : AMBER}>{outcome.text}</Text>
  })
}
