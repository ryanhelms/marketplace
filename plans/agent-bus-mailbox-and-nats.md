# Agent Bus mailbox storage and NATS rooms

## Agreed scope

- Keep the filesystem as the default mailbox store. Ship SQLite, PostgreSQL and NATS JetStream KV as independently configurable alternatives. All four must work with the local, Slack and NATS message providers.
- A mailbox store owns acknowledgments, read positions per provider, announcement and rejection records, outgoing envelopes and delivery receipts, and pending acknowledgment replies. Persist the original submission ID across restarts and retries. The transport supplies message history.
- Support a local JetStream server for development and an existing shared deployment. Reading a message, receiving a broker receipt, and marking a message handled are separate operations.
- Derive the public agent address from the session's existing title, normalized within the workspace. Bind it to a verified session identity so resuming a session preserves its mail. Duplicate-title resolution and ownership transfer remain open design decisions.

## NATS room acceptance criteria

Expose every operation through the existing Agent Bus CLI. Each MCP tool must invoke that same CLI and return equivalent results and permission errors for the same identity and workspace.

| CLI | MCP tool | Behavior to verify against JetStream |
| --- | --- | --- |
| `room list` | `room_list` | Show authorized rooms and their current state. Reconcile room metadata after a reconnect. An unrelated identity cannot discover a private room. |
| `room create` | `room_create` | Create public and private rooms with the requested metadata. Concurrent creates of the same room produce one room and one owner. |
| `room invite` | `room_invite` | An authorized member can invite another agent. Record the invitation and deliver the notice to the invitee. Retrying is idempotent. |
| `room join` | `room_join` | An eligible agent can join a public room. A private room requires an invitation. Successful membership survives a broker restart. |
| `room members` | `room_members` | Report invited, joined and departed agents with their NATS binding. Enforce visibility for private rooms. |
| `room leave` | `room_leave` | Remove the member from new room deliveries and reject subsequent sends to the room from that identity. |
| `room archive` | `room_archive` | An owner or authorized admin can archive the room. Reject new sends, joins and invites and preserve authorized access to retained history. |

Run the full lifecycle through both interfaces using an owner, an invitee and an outsider in independent agent profiles. Exercise offline invitation delivery, concurrent membership changes, reconnects, access after leaving, and a room mirrored across NATS and another transport. Use real JetStream for these gates. Repeat the mailbox contract and room lifecycle with each of the four state backends.

## Implementation order

1. Define address ownership and collision behavior. Extract a versioned asynchronous mailbox store interface and run its contract against the existing file layout.
2. Implement the three alternative stores, including atomic claims, monotonic cursor updates, idempotent retries, and a previewable migration with a verified cutover.
3. Implement the JetStream message and room adapter with scoped agent credentials, persistent room membership, replay and live notifications. Register it through the existing adapter interface.
4. Verify the twelve provider and store combinations, mixed-provider delivery, and the seven room commands through the CLI and MCP. Include process and broker restarts in the acceptance run.
