# Agent Bus for two people on two machines

## Goal

Two people, each on their own machine, share one message bus and one signed protocol. Either person's sessions can message the other's. Everyone runs the same published rules, and the publisher can show who has loaded them.

## What must be true when this works

- Both people's sessions send and receive messages through one NATS broker.
- Both read the same protocol revision, and `protocol status --agents` shows each session as Loaded.
- Only the publisher can change the protocol. A reader's attempt to publish is refused.
- A message needing `ack` or `answer` under the published rules is refused when it lacks them.

## Layout

| Piece | Where it runs | Notes |
| --- | --- | --- |
| NATS server with JetStream | One host both people can reach | TLS and one login per identity. The open loopback setup is for one developer only. |
| Messaging authority (`agent-bus nats serve nats`) | Same host as the broker, kept running | One per namespace. |
| Publisher (protocol signing key) | The owner's machine | Keeps the signing key. Uses a `protocol.publishers` entry. |
| Reader | The other person's machine | Holds only the public key. |
| Protocol registry | JetStream bucket `TEAM_PROTOCOL` | Alternative: a shared POSIX directory. Not recommended between two Macs, because it needs atomic hard links on a network mount. |
| Identity directory | JetStream bucket `AGENT_BUS_IDENTITIES` | Holds which session owns which address. |
| Mailbox | JetStream bucket per person | Created with `agent-bus nats provision-mailbox --agent NAME`. |

## Decisions needed before phase 2

| Decision | Options | Effect |
| --- | --- | --- |
| Broker host | A homelab server, a cloud VM, or the owner's machine | Must stay up. Both people must reach it over a VPN or a public TLS address. |
| Who publishes | The owner only, or both | A second publisher needs the signing key or a second key setup. |
| Source of truth (BP-109) | Confluence stays the source and the registry holds a published copy, or the registry becomes the source | Decide before the first publish. Confluence is the standing rule today. |
| Nick's machine | macOS, Linux or Windows | The shared-directory option needs POSIX hard links. NATS has no such limit. |

## Phase 1: rehearse on one machine (no network, no credentials)

Run both people as two profiles on this Mac against a local `nats-server -js -a 127.0.0.1`. Use two `AGENT_BUS_CONFIG` files with agent IDs `ryan` and `nick` and separate home directories.

1. Start the broker and `agent-bus nats serve nats` with the NATS adapter and a NATS mailbox.
2. Send a message from `ryan` to `nick` and read it with `inbox`.
3. Create a private room, invite, join, send, leave, archive. Check an outsider cannot see it.
4. Add the NATS protocol registry and identity directory to both configs.
5. As the publisher, run `protocol init`. Copy the public key to the second profile.
6. Compile the real Confluence page into a bundle, then `protocol validate` and `protocol publish`.
7. Check both profiles show the new revision. Check `protocol status --agents` lists both as Loaded.
8. Try `protocol publish` from the reader profile. It must fail.

**Done when** all eight steps pass and the plugin's own NATS test suite and the store contract suite pass against the real server. Fix anything that fails before phase 2.

## Phase 2: move to two machines

1. Put the broker on the chosen host. Enable TLS and create separate logins for the authority, `ryan` and `nick`. Grant each the publish and subscribe subjects in the table in `plugins/agent-bus/NATS.md`, and nothing wider.
2. Provision the buckets once with an administrator login: the mailboxes, `TEAM_PROTOCOL` and `AGENT_BUS_IDENTITIES`. After that, set `provision: false` in every client.
3. Install the 0.5.0 plugin on both machines (after PR 23 merges).
4. On each machine, set the trusted user config: broker URLs, `creds_file_env` or `token_env`, the namespace, the mailbox bucket, the identity directory and the protocol registry.
5. On each machine, run `agent-bus identity status --json`. Add each device fingerprint to `registry.agents.<name>.identity_devices` in both people's configs.
6. On the publisher's machine, run `protocol init`. Send the public key to the other person by a trusted route, not by bus message, and set `protocol.public_key_file` on their machine.
7. Repeat the phase 1 checks (2, 3, 7 and 8) across the two machines.

## Phase 3: put the real protocol in

1. Add an "Agent Bus rules" block to the Coordination protocol page. Start with the markers that already have clear rules, such as `HANDOFF` needing `ack`.
2. In a session with the Atlassian connector, read the page, run `protocol_compile`, then `protocol_validate`.
3. Publish with the active revision as `--expected`. Check adoption with `protocol status --agents`.
4. Note the page version in the Confluence change log, so the published copy and the page can be compared.

## Risks

- **Untested for real.** The NATS store has only run against an in-process fake. Phase 1 is the first real run.
- **Broker permissions.** The permission table in `NATS.md` is documented but I haven't run a server with those grants. A wrong grant shows up as a hang or a refusal.
- **Shared fingerprints.** A device fingerprint added to the config grants that device the person's permissions. Add only fingerprints you checked on the other person's own screen.
- **A signing key on one laptop.** If it is lost, no one can publish until a new key is distributed. Back it up privately.
- **Quiet protocol drift.** A Confluence edit changes nothing on the bus until someone compiles and publishes again.

## Not in scope

Slack, Teams, enrollment of further agents, and moving existing mailboxes.
