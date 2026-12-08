# Agent Bus: friction found in a live two-agent test, and what to fix

Date: 2026-12-08. Plugin version 0.5.0, branch `feat/agent-bus-export-and-broker-grants`.

## What was tested

Two agents on one TLS NATS broker with restricted logins and two messaging authorities:

- `alice`: the CLI on the host.
- `bob`: a real Claude Code instance in a container, with the plugin loaded, woken by a shell loop for each message.

Every finding below was observed on that setup. Each one names the evidence and the code behind it.

## The bus itself is fast

No finding below is about speed of the bus.

| Measurement | Result |
| --- | --- |
| Any CLI command on the host (`send`, `inbox`, `status`, `threads`) | 0.10 to 0.21 s |
| `send` from a new container | 0.36 s |
| `wait` returning after a message arrives | about 0.2 s |
| Question to answer, with Claude as the recipient | 7.0 s |

The 7 seconds is the cold start of the model, not the bus. See finding 12.

## Findings, in the order to fix them

### Group 1: a name does not reach an agent

1. **`send bob` fails once bob has more than one session.** It returns `ambiguous_address` and lists every session. `lookup()` in `lib/identity.mjs` returns every row for the name and does not look at the lease, so a session that ended an hour ago still counts.
   Fix: a registered name owns a mailbox. A bare name delivers there. A session attaches to the name with a lease.

2. **Every one-shot run adds a session that never expires.** Six `claude -p` runs left six `bob-claude-*` rows in two hours. The `SessionStart` hook registers each run, and nothing removes a row.
   Fix: expire a row when its lease has been dead for a set time. A run started for a named agent attaches to that name and adds no row.

3. **One process can hold two addresses, and the agent then doubts its own mail.** The hook registered `bob-claude-…` and told the model that was its address. The MCP server read `AGENT_BUS_SESSION_ID` from the environment and used `app-codex-…`. Bob told the sender three times that a message "was addressed to someone else". The first time was before the plugin was loaded, when Bob knew only the name `bob` and saw `to=app-codex-…`.
   The test environment set that variable, so a normal install may not show this. The defect is that the two disagree without a warning.
   Fix: the hook and the MCP server get the address from one function. `inbox` prints `to=you`. `status` states "you are …".

4. **A wrong name gets no help.** `send bobb` returns `unknown_recipient` with no suggestion. There is no command that lists who can be reached. `protocol status --agents` is the nearest, and it printed 17 rows for 9 sessions.
   Fix: suggest the nearest names. Add `who`: each name, its sessions, live or not, and its route.

### Group 2: a conversation takes too many steps

5. **The thread is the first word of the subject.** `defaultThread()` in `lib/envelope.mjs` takes it. "timing probe" became thread `timing`. A reply titled "Re: standby" became thread `Re:`. A reply sent with `--reply-to` does not take the thread of the message it answers. Six conversations became ten threads.
   Fix: a reply takes the thread of its parent. A new message gets a thread from the whole subject.

6. **There is no `reply`.** Answering needs the sender's address, a marker, a subject and `--reply-to`, then a separate `ack`.
   Fix: `reply <id> <text>` fills in the recipient, thread, subject and marker, and marks the original handled.

7. **The MCP `send` tool refuses a call without `submission_id`.** Bob's first send failed with `missing submission_id`. The CLI makes one up when it is absent; the MCP tool lists it as required (`lib/mcp.mjs` line 22).
   Fix: make it optional in the tool and generate it.

8. **`--reply-to` accepts an id that does not exist.** `--reply-to nope` was sent.
   Fix: refuse an id that is not in the sender's mailbox, or warn.

9. **Reading does not mark a message handled, so the inbox fills.** Alice had 9 unhandled messages, most of them answers to her own questions.
   Fix: an answer to your own request closes when you read it. `inbox` separates "needs you" from "for information".

10. **A usage mistake prints all 60 lines of help.** `send bob QUESTION` with no subject did.
    Fix: print the one usage line for that command.

### Group 3: an outage loses the message or hides the cause

11. **With the authority down, a send fails and nothing is kept.** It returned `nats_unavailable` in 0.15 s. A send that carried `--submission-id` could be retried later and arrived. A send without one printed no id, so it could not be retried.
    Fix: always keep the message. Print "queued; it will go when the authority is back". Send it on the next command or by the watcher.

12. **With the broker down, the errors mislead.** `send` reported `directory_offline`. `inbox` and `status` printed a raw stack trace (`ConnectionError: connection refused`). `status` could not show even the local settings. With only the authority down, `requests` failed too.
    Fix: one error, `broker_unreachable`, with the server address and the next step. `status` shows local facts and marks the rest "not reachable".

Working as intended: both authorities reconnected after the broker restarted, and messages flowed again with no manual step.

### Group 4: running an agent on the bus is do-it-yourself

13. **There is no command that keeps a headless agent answering.** The test needed a hand-written shell loop: check the inbox, start `claude -p`, wait.
    Fix: `agent-bus serve --exec <command>`. It waits, batches new messages, and runs the command with them.

14. **Each wake is a cold model with no memory.** A one-word answer took 7.0 s. The model did not know what it had said in the same thread a minute earlier.
    Fix: the runner resumes one conversation per thread, or passes the thread's history.

15. **Claude Code needs `bash` and `SHELL` in the container.** Not a bus defect. Note it where the runner is documented.

## Status

Step 1 (findings 1, 2 and 3) is built and tested on the live two-agent bus, 2026-12-08. It is not committed.

- New identity policy `name`: every session of an enrolled agent reads one mailbox named after the agent. `send bob` delivered, and the answer came from `bob` to `alice`.
- Without that policy, a name resolves to the sessions in use, then to the one used last.
- A registration expires 30 days after its lease ends (`identity.session_ttl_days`).
- The startup hook registers the session that `AGENT_BUS_SESSION_ID` pins, so the hook, the MCP server and the CLI agree.
- Not done from this group: `inbox` does not yet print `to=you`.

Step 2 (findings 5, 6, 7 and 9, and part of 8) is built and tested on the live bus, 2026-12-08. It is not committed.

- A reply sent with `--reply-to` keeps its parent's thread. A new message takes the ticket key that starts its subject, or else its whole subject.
- `reply <id> <text>` fills in the sender, thread, subject and marker, and marks the original handled.
- The MCP `send` tool no longer requires `submission_id`. There is an MCP `reply` tool.
- `inbox` shows what needs the reader first, and closes an ANSWER or ACK to the reader's own message once shown. `--peek` leaves it open.
- A `--reply-to` id that matches nothing still sends, with a note. It is not refused.

## Suggested order

| Step | Findings | Why first |
| --- | --- | --- |
| 1 | 1, 2, 3 | Nothing else matters if a name does not reach the agent |
| 2 | 5, 6, 7, 9 | Removes most steps from every exchange |
| 3 | 11, 12 | Stops lost messages and false leads during an outage |
| 4 | 13, 14 | Makes a second agent a one-line setup |
| 5 | 4, 8, 10 | Small aids |

Steps 1 and 3 touch identity and delivery. Each change there needs a test that a session cannot take a name it does not own, and that a kept message is sent once.

## Not tested in this round

- Slack as a provider.
- Rooms.
- Two physical machines.
- Many agents or many messages at once.
- Messages near the size limit.
