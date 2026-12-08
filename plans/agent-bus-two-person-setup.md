# Agent Bus for two people on two machines

## Goal

Two people, each on their own machine, share one message bus and one signed protocol. Either person's sessions can message the other's. Everyone runs the same published rules, and the publisher can show who has loaded them.

## Decisions (2026-12-08)

| Decision | Choice | Effect |
| --- | --- | --- |
| Broker host | Docker on a homelab host, reached over the tailnet | No public port. Nick must join the tailnet. The host must stay up. |
| Publisher | Ryan only | One signing key, on Ryan's machine. Nick holds only the public key. |
| Source of truth | The registry (JetStream, or whichever store is configured). Confluence is a backup. | Rules change by publishing. Confluence mirrors the active revision and no longer governs it. This replaces the BP-109 standing rule that the Confluence tree wins. |
| Nick's machine | Not confirmed. Assumed macOS. | Linux is the same with different paths. Windows needs different key-file steps and has had less testing. |

What "registry is the source" changes:

- A page edit no longer changes any behavior. A signed publish does.
- The signing key becomes the control point for the rules. Protect it and back it up.
- History and rollback live in the registry, so the broker's storage needs backups. A Confluence copy holds only the active revision.
- `protocol compile` becomes an import tool, used once to seed the registry from the existing page.

## Phase 1: rehearse on one machine (done)

Both people ran as two profiles against a local `nats-server`. The full suite passes with the real broker (662 pass, 0 fail, 0 skipped). That covers the store contract, a restricted reader login, the signed protocol over JetStream, and a compiled page whose rules bind the reader.

## Phase 2: two machines

### A. Code work in this repo

| # | Change | Why |
| --- | --- | --- |
| 1 | `protocol export`, the inverse of `compile`. It prints the active revision as page markdown: a header with revision, sequence and digest, then the instructions, then the rules block. A round-trip test shows `compile(export(bundle))` gives the same bundle. | Makes the Confluence backup mechanical, and lets the backup be restored. |
| 2 | Broker grants for every role, tested on a real broker with restricted logins: authority, publisher, reader, and the identity directory and mailbox buckets. Extend the existing permission test. | Only the protocol-bucket grants are proven. The rest come from `NATS.md` and are untested. |
| 3 | A broker config template and a Docker Compose file for the homelab host, with TLS and the logins from item 2. Placed in the repo with no secrets. | One reviewed starting point instead of hand-written config. |
| 4 | Reword the docs and code comments that call Confluence "the source". It becomes "import" and "backup". | Matches the decision. |

### B. Homelab host (operator steps)

1. Run the broker container with JetStream on a persistent volume, bound to the tailnet address. Use TLS from a private CA, and give each client the CA file (`tls.ca_file`).
2. Create four logins: `ops` (provisioning only), `authority`, `ryan`, `nick`. Hand each person their login through a password manager, never through chat or a bus message.
3. Run the messaging authority (`agent-bus nats serve nats`) as a managed service on the same host. It needs Node.js 22 or later, the 0.5.0 plugin, and its own config with both people as registry agents.
4. With the `ops` login, provision the buckets once: the protocol registry, the identity directory, and one mailbox per person (`agent-bus nats provision-mailbox --agent NAME`). Then set `provision: false` in every client.
5. Back up the JetStream volume on a schedule. Test one restore.

### C. Each person's machine

1. Update to agent-bus 0.5.0 and run `/reload-plugins`.
2. Add the trusted user config: broker URLs over TLS, the CA file, the login's environment variable names, the namespace, the mailbox bucket, the identity directory and the protocol registry. Project config files cannot set these.
3. Run `agent-bus identity status --json` and read the device fingerprint on your own screen.
4. Exchange fingerprints by a trusted route. Add each person's fingerprint to `registry.agents.<name>.identity_devices` in both configs and the authority's config. Add only a fingerprint you saw on the other person's own screen.
5. Ryan: run `protocol init`. Send the public key to Nick by a trusted route, and set `protocol.public_key_file` on Nick's machine. Store the signing key privately and keep an offline copy.

### D. Seed and verify

1. Seed the registry once: compile the Coordination page and publish it. The bundle records the page it was imported from.
2. Across the two machines, check that:
   - a message goes both ways;
   - a private room works end to end and an outsider cannot see it;
   - both sessions show as Loaded in `protocol status --agents`;
   - Nick's attempt to publish is refused;
   - a `HANDOFF` without the required fields is refused;
   - the bus survives a broker restart, and Nick catches up after being offline.

### E. Confluence backup

1. After each publish, a session with the Atlassian connector runs `protocol export` and writes the result to a backup page. The page header says it is a copy and names the revision.
2. Mark the existing pages as superseded for rules: close the open question in the Messaging layer page (section 10), update the root page's precedence text, and add change-log entries with a BP ticket.
3. Edit those pages only with Ryan's go-ahead.

## Order and gates

| Step | Done when |
| --- | --- |
| A1, A2 | Tests pass with a real broker, including every role's grants. |
| A3, B | The broker and authority run on the homelab host, and a test login can reach them from the tailnet with TLS. |
| C | Both machines show `agent-bus status --json` connected, each with a distinct session address. |
| D | All six cross-machine checks pass. |
| E | The backup page matches the active revision, and `compile` of that page reproduces the bundle. |

## What I need from you

- The homelab host to use, and how I should reach it (an SSH name, or you run the commands).
- Confirmation that Nick is on, or can join, your tailnet.
- Nick's operating system.
- Which BP ticket records the change of source of truth.

## Risks

- **Grants beyond the protocol bucket are unproven.** A wrong grant shows as a "Permissions Violation" or a hang. A2 comes first for that reason.
- **One signing key.** If it is lost, nobody can publish until a new key is distributed. Back it up before the first publish.
- **Single broker.** If the homelab host is down, so is the bus. The mailbox keeps each person's own state, but messaging stops.
- **Shared fingerprints.** A fingerprint in the config grants that device the person's permissions.
- **Version skew.** Both people and the authority should run 0.5.0 before the first publish. Upgrade authorities before activating a new protocol.
- **Docs claim the old rule.** Until E2 is done, the Confluence pages still say the tree is the source of truth. Anyone reading them gets the old rule.

## Not in scope

Slack, Teams, enrolling further agents, a second broker or clustering, and moving existing mailboxes.
