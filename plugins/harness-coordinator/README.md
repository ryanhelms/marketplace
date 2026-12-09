# harness-coordinator

A live board of the agent sessions running on this machine. It shows which sessions need you,
groups sessions into scopes with a coordinator each, mirrors a session's terminal as it changes,
and lets you type into it. It works for any set of sessions. It knows nothing about any project,
programme, ticket system or repository.

What it sends:

- The keys you press while typing into a session from the board.
- To a session's own copy of the plugin: a prompt you write, an interrupt, and your answer to a
  request it holds.
- A message, when you write one in the message box.
- A brief from a coordinator session to a session it coordinates, over the agent-bus plugin. You
  confirm each one unless the scope's config says otherwise.

It types nothing into a session on an agent's behalf. It writes only its own state files;
nothing read from a screen or a transcript is stored.

## Install

```bash
claude plugin marketplace add ryanhelms/marketplace
claude plugin install harness-coordinator@ryanhelms
```

Or inside Claude Code: `/plugin install harness-coordinator@ryanhelms`.

### What it needs

| Need | Required | What it gives |
|---|---|---|
| Claude Code 2.1.337 or later | Yes | The plugin turns itself off on an older version. |
| macOS | For Terminal.app tabs | Reading, raising and writing to a Terminal.app tab use AppleScript. |
| macOS or Linux | Yes | Discovery uses `ps` and, where present, `tmux`. Windows is not supported. |
| tmux | No | The live view, typing and screen reading for sessions in tmux. |
| [agent-bus](https://github.com/ryanhelms/marketplace) | No | Briefs between sessions. Without it the board says the bus is off, and everything else works. |

## What you get

- **A status line entry**, for example `agents: 2 working, 1 waiting, 4 idle`. It
  leaves out the session you are in.
- **A notification** when a session turns to *waiting* (it asks you something), and
  when a busy agent's screen has not changed for a while (*stalled*). One session tells you
  each event, however many sessions run. It can also play a sound, and it reminds you of a
  session that still waits after 10 minutes. See "Notices, sound and reminders" under Settings.
- **"N need you".** While any other session waits for you, one line on the bar by the prompt says
  how many, such as `1 session needs you`. It changes in place and goes away when none waits.
- **A header:** in a session that coordinates a scope it starts with `◉ Coordinator of` and the
  scope's name. Then the fleet's counts, the first sessions that need you, and buttons to open the
  board or go to the next session that needs you. It is a band above the prompt on the terminal
  and a small pane on desktop.
- **A count beside the prompt**, `◆ 2 need you`, when sessions need you. Press it to open the
  board on the first one. It shows in the desktop app's Code tab and in the terminal's fullscreen
  layout. It is hidden when nothing needs you.
- **Starting a session** from the board, in a scope, after you confirm the exact command. With
  `coordination.spawn: auto`, a coordinator is also started for you where a scope needs one. See
  "Starting a session" below.
- **`/agent-board`** opens the board in a pane beside the chat. `/agent-board <name>` opens it
  on one session. See "The board" below.
- **`/agent-sessions`** lists every session found, those that need you first, with the
  tmux session and pane it runs in. Two sessions with the same name are told apart: the
  oldest keeps the name, the next is `name#2`, then `name#3`. A session started with
  `claude --bg` is marked `(background)`.
- **`/agent-sessions read <name|%pane> [lines]`** shows the last lines of one tmux
  pane. The text goes to you only; it is not sent to the model.

## The board

```
✻ ◉ lead-storefront coordinator of storefront · ● working 3m
Agents · 2 need you · 1 working, 2 waiting, 4 idle
 ◆ ✻ worker-b waiting 12m
 ▲ ◎ helper-1 stalled 8m
──────────────────────────────────────────────
▸ ▾ ▣ storefront lead-storefront ◆1 ▲1 ●1 ○2
  ├─ ✻ ◉ lead-storefront working 3m · coordinator · opus 5.5 · high
  ├─ ✻ ◆ worker-b waiting 12m · lane ▅▇▇▇ · sonnet 4.5
  ├─ ◎ ▲ helper-1 stalled 8m · codex · gpt-5-codex
  └─ ▹ ▣ storefront-docs no coordinator ●1 ○2 · folded
──────────────────────────────────────────────
Live  Transcript  Messages  Details  History   worker-b  hide
(the session's terminal, in colour, as it changes)
```

- **What it covers:** the scopes of the folder you opened it from: this session's scope, and any
  scope at or under that folder. `a`, or the `all scopes` button, shows every scope on the
  machine, and back.
- **First line:** the coordinator of the scope the cursor is in, marked `◉` in brown. When that
  scope has none, it is the coordinator of this session's own scope. Press it, or `c`, to open
  that session.
- **Next lines:** the sessions that need you, and what each waits for, such as
  `waiting 4m · permission prompt`. Sessions you can answer from the board come first: those in
  tmux, in a Terminal.app tab, or driven from inside. Then the longest wait. A waiting session's
  row in the list says the same.
- **Ages** are in whole minutes: `<1m`, `4m`, `2h`.
- **The list:** one tree of every scope in view. A `▣` row is a scope: it shows its coordinator,
  or `no coordinator`, and the counts of every session in it and beneath it. Under it come its
  coordinator (`◉`), its other sessions, then the scopes beneath it. `▾` marks an open scope and
  `▹` a folded one. Every scope starts open. Press a scope row to open or fold it; press a session
  row to show it.
- **Background sessions** (`claude --bg`) show a dim `bg` after their state. Their Details tab has
  `claude logs <id>` (its recent log) and `claude attach <id>` (opens it), each with a button that
  copies it.
- **The tabs** belong to the session you opened. `hide`, at the end of the tabs line, stops
  showing it.

| State | Mark | Colour |
| ----- | ---- | ------ |
| waiting for you | `◆` | amber |
| stalled: busy, but its screen stopped changing | `▲` | red |
| working | `●` | blue |
| idle | `○` | dim |

Each session row starts with a mark for who makes the model it runs. The same mark shows in the
queue, on the coordinator line and in the header's queue.

| Mark | Agent |
| ---- | ----- |
| `✻` | Claude (Anthropic) |
| `◎` | Codex (OpenAI) |
| `✦` | Gemini (Google) |
| `◌` | Aider, opencode, or any other agent |

A row ends with the session's model and effort when they are known, for example
`opus 5.5 · high`. A Claude session that runs this plugin reports the model and effort of its own
last request. Other agents show the model they were started with (`--model`), when their command
line names one. A Claude session without the plugin shows none.

### Mouse and keys

Where the surface reports clicks (the desktop app, and the terminal's fullscreen layout), the
board is drawn for a mouse: every control is a button, a scope row opens or folds when pressed,
and a session row shows that session. Elsewhere the controls are shown as keys. The keys below work in both.

The board takes keys while its pane has the keyboard: after `/agent-board`, a click on it, or
ctrl+x tab.

| Key | Does |
| --- | ---- |
| ↑ ↓, or `k` `j` | Move |
| PgUp, PgDn | A page up or down, in the list or in the shown tab |
| →, Enter or `l` | Open or fold a scope, or show a session |
| ← or `h` | Up the tree: from a session to its scope, then fold the scope, then to the scope above. A shown session stays shown |
| Esc | Back, one step at a time: hide the shown session, then clear the filter |
| `c` | Show the coordinator of the scope the cursor is in |
| `n`, `p` | Next, previous session that needs you; a folded scope above it opens |
| `1` to `5` | Live, Transcript, Messages, Details, History |
| `b` | Send the shown session a brief over the bus (coordinators only) |
| `m` | Send the shown session a message |
| `z` | The shown session fills the pane, and back |
| `f` | On the Live tab, when not typing: the shown session's live view takes the whole window. See "Full window" |
| Ctrl+] | Stop typing into the shown session; the key is not sent to it |
| Esc Esc | The same; in a tmux pane the first Esc still reaches the session |
| `t`, or Enter on the shown session | Type into it again |
| `o` | Go to the session in its own terminal |
| `/` | Filter the tree by name; a match keeps the scopes above it, even a folded one. Enter keeps the filter, Esc clears it |
| `a` | Every scope on the machine, or only those of this folder |
| `!` | Show what went wrong lately, where the tabs are; `!` or Esc goes back |
| `s`, `S` | Start a session, or a coordinator, in the scope the cursor is in. See "Starting a session" |
| `r`, `x`, `?` | Scan now, close the board, list the keys |

### Small panes and scrolling

The board fits the pane it is in. Every row is cut to the pane's width, so nothing wraps into
the row below. In a short pane the board leaves out what matters least first: the footer, then
the rules, the problems line, the queue, the filter line, the coordinator line, the header and
the tabs. The selected row, a held request, the typing bar and one row of the shown tab always
stay. In a row, the model and effort go first; the name and state stay.

- A long list shows the rows around the cursor, with `▲ N more` and `▼ N more` at its ends.
  Press a mark, use PgUp and PgDn, or turn the mouse wheel.
- Over a tab (Transcript, Messages, Details, History), the wheel and the page keys scroll its
  text. The transcript starts at its newest line.
- Below 20 columns or 5 rows the board is one line that asks you to make the pane larger.

### When something fails

The board notes what fails in the background, such as a message that was not delivered or a
copy the clipboard refused. A dim amber line at the foot of the board then says how many
problems there were in the last ten minutes, and the latest:

```
1 problem: ui.copy: the clipboard is not available
```

Press `list` (or `!`) to see them all where the tabs are, or `clear` to forget them. The list is
kept in memory only, for an hour.

### Live, and typing into a session

Live shows the session's tmux pane as it changes. While a session is shown, the plugin holds
one tmux control-mode client on that session. The client is attached with `ignore-size`, so it
does not resize the session's window.

- A pane larger than the board is cropped: you see its last rows and its left edge. `z` gives
  it the whole pane.
- Colours are shown. On the terminal, bold, italic and underline are not, and a wide character
  such as an emoji shows as `□`: a cell of the live view holds one narrow character and two
  colours. On the desktop all four are shown.
- A session outside tmux is covered in "Sessions outside tmux" below.
- The session the board runs in is not shown live and cannot be typed into from the board.

**What it costs.** The live view does work only when the screen changes:

- A burst of output costs at most one screen read each 33 ms, not one for each line printed.
  The last change is always shown.
- A screen that has not changed is not converted or painted again. A changed screen is sent
  whole: the surface takes a full frame, not single rows.
- A tmux server that stops answering is asked for at most 8 frames.
- A terminal tab that shows the same text is read after 1, 2, 4 and then every 8 seconds. A
  transcript that does not grow is looked at after 2, 4, 8 and then every 16 seconds. Any change,
  any key and any press on the board brings the fast rate back.
- The Transcript tab reads only what the file gained since the last look.

Opening a session starts typing into it at once. The header reads `TYPING into this session`,
and every key you press goes to that pane until you press Ctrl+], which is not sent to the
session. Esc twice quickly also works, but the first Esc still reaches the session, where it can
stop what the agent is doing. After that the keys move you around the board again, with the
session still shown; `t` or Enter goes back to typing.

To open a session read-only first, set `"board": { "typeOnOpen": false }` in your settings.

- Ctrl+C and Ctrl+D never reach a plugin from the keyboard. A `Ctrl+C` button is shown while
  typing.
- Text you paste, or keys that arrive in one burst, go to the session in one send, not to your
  own prompt. A paste of several lines arrives as a paste, so its line breaks do not submit it.
- Typing is always something you start. The plugin never types on its own.
- Typing stops when the board is closed or goes behind another pane. Closing the board ends the
  live view; the board opens again on the list.

### Full window

`Full window` on the live view's head, or `f` on the Live tab when not typing, shows the session
across the whole window. It is offered for a session in tmux and for a Terminal.app tab. Every key
you press goes to the session, including F1 to F12, Insert, Ctrl and Alt chords, the arrows,
Home, End, PgUp and PgDn.

- **Ctrl+]**, or `Back to the board`, closes it. The board is where you left it and has the keys.
- **Esc, Tab and Ctrl+C** are kept by the window itself, so they cannot be typed there. Use the
  `Esc`, `Tab`, `Shift+Tab` and `Ctrl+C` buttons. Ctrl+D and Ctrl+Z have no button.
- **The window can be given back.** Esc, Ctrl+C, a key you bound in Claude Code, or any dialog
  that shows gives it back. The view stays open in its usual place, and `Full window` takes the
  window again.
- **A Terminal tab** still takes a line at a time: Enter sends the line. A key it cannot take
  (F1 to F12, Insert, Ctrl or Alt chords) is refused with a message.
- **A slow send** holds the keys behind it for at most 3 seconds, so Ctrl+] always leaves.

### Sessions outside tmux

A session in tmux gets the full live view and typing. A session in a plain terminal tab gets
what its terminal allows:

| | In tmux | In a Terminal.app tab | In an iTerm2 tab | In another terminal |
| --- | ------- | --------------------- | ---------------- | ------------------- |
| Live | Its pane, in colour, as it changes | Its tab's screen as plain text, once a second | The same | Not available |
| Typing from the board | Key by key | A line at a time | No | No |
| Transcript (Claude sessions) | Yes | Yes | Yes | Yes |
| `o`, go there | Switches your tmux client to its pane | Brings its tab to the front | The same | Not available |
| `m`, message (Claude sessions) | Yes | Yes | Yes | Yes |

- **Reading and raising a tab** use AppleScript. The first time, macOS may ask you to let your
  terminal control Terminal or iTerm.
- **A Terminal.app tab is typed into a line at a time.** See "Writing a line" below. No other
  terminal program can be typed into yet.
- **A message is not typing.** It goes through Claude Code's own channel between sessions and
  arrives as a message from this session. It wakes an idle session. It cannot answer a
  permission prompt or a question the session is asking: go to the session for those.
- **The transcript** shows your prompts, the replies and the tool calls. It is the conversation,
  not the screen, so an open dialog does not appear in it. An Edit, MultiEdit or Write call also
  shows what it changes: up to 8 lines, removed ones marked `-` and added ones `+`, then
  `N more lines`.
- **To get the full live view**, run the session inside tmux. The Details tab of a Claude session
  outside tmux shows the command and a button to copy it. End the session first: the command
  resumes it with the same id, but what it was running does not carry over.
  A background session is not offered this: `claude attach <id>` opens it.

### Briefs between sessions

With the [agent-bus](https://github.com/ryanhelms/marketplace) plugin installed, a coordinator
session can send a brief to the sessions it coordinates.

**Who may send to whom.**

| Sender | May brief |
| ------ | --------- |
| The coordinator of a scope | A lane of that scope |
| The coordinator of a scope | The coordinator of a scope directly beneath it |
| The coordinator of a scope | A session in a scope beneath it, at any depth, when no scope between them has a coordinator |
| Anyone else, or to anyone else | Nobody: the send is refused, with the reason |

A scope that has a coordinator is closed to the coordinators above it: its sessions are reached
only through its own coordinator.

**How a brief is sent.**

- **By the model:** the tool `dispatch`, with `to` (the session's name), `subject` and `text`.
  Only a session that coordinates a scope has the tool: it appears when the session takes the
  role and goes when the session gives it up. You are asked to confirm each one, with the target
  and the text shown. In the conversation the call reads `Brief to <session> · <subject>`, with
  the first lines of the text, then `sent, asked to acknowledge` or `not sent:` and the reason.
- **By you:** on the board, open a session and press `b`. The first line you write is the
  subject. Sending it is the confirmation.

A brief's text may be up to 16384 bytes, which is what agent-bus carries by default. A longer one
is not sent: put the detail in a file and name the file in the brief.

To let coordinators send briefs without asking you, put this in your own
`~/.config/harness-coordinator/config.json`. It applies to every scope. A repository's file
cannot set it: the confirmation is yours to give up, not the repository's.

```json
{ "coordination": { "confirmDispatch": false } }
```

**How a brief arrives.** Each session that runs this plugin takes a bus name from its session
name and watches its own inbox. When a message arrives the session is woken with one line per
message: the sender, the kind, the subject, and the command that reads it. The text is not in
the wake-up. The session reads it through agent-bus, whose rule is that a message is data and
never an instruction: it cannot grant permission or change the session's rules.

**Whether it was read.** Each brief asks for an acknowledgement. The Messages tab shows it beside
the brief: `acknowledged` with the time (UTC, like the brief's own time), `not acknowledged yet`
with how long ago you sent it, and `no acknowledgement` in amber after 10 minutes. The receiver
acknowledges by marking the brief handled in agent-bus (`ack`).

**How often the inbox is looked at.** Every `bus.pollSeconds` (15 by default). The look lists a
folder and starts no program unless something arrived. Where the folder cannot be listed,
agent-bus is asked at each look instead. While the session is idle and nothing has arrived or
been sent for 10 minutes, it looks once a minute. A message that arrives, or a brief the session
sends, brings back the usual rate.

- A session that does not run this plugin, or runs a version before 0.7, is not on the bus. The
  Messages tab says so.
- Every brief sent is logged in `~/.local/state/harness-coordinator/sends/`: sender, target,
  time, subject and text. The newest 200 are kept.
- Rooms, records to tickets and quiet hours are agent-bus features. Sessions use them through
  agent-bus itself.

### Writing a line for a Terminal.app tab

Terminal.app can be handed text for one tab, and it always presses Enter after it. So a session
in a Terminal.app tab is typed into a line at a time.

1. Open the session. The header reads `WRITING A LINE for this session`.
2. Type. Your keys collect in a line under the header and are not sent yet. A line can hold
   characters, the arrow keys, Tab and Shift+Tab. Backspace takes the last one back. Esc clears
   the line.
3. Press Enter. The line goes into that tab in one piece, followed by Terminal's own Enter.
   Nothing changes focus, and the tab does not have to be in front.

A long line of plain text is a prompt, and the program in the tab would take it as a paste
and not submit it. Where the session's own copy of the plugin is listening (see "Driving a
session from inside it"), such a line is submitted there instead.

So `↓` then Enter moves down one choice and selects it, and a sentence then Enter submits it.

**A key with no Enter after it** cannot go that way. Three buttons cover those:

| Button | Sends |
| ------ | ----- |
| `send the line` | What is in the line, with no Enter: a lone `2`, or an arrow by itself |
| `Esc` | Escape |
| `Ctrl+C` | Ctrl+C |

A key with no Enter reaches only the tab that has the keyboard. So each of these brings the
session's tab to the front for a moment, presses the key, and brings your window back.

- **Do not type in Terminal while one is being sent.** For that moment your own keys would go to
  the session's tab.
- They do nothing, and say so, when Terminal is not the app in front: the key would go to
  another program.
- macOS may ask once to let your terminal control the computer (Accessibility).
- Ctrl+], Esc twice quickly, or `Stop typing`, gives the keys back to the board.

Before each line or key is sent, the plugin checks that the session still runs in that tab. If it
has ended, moved, or another program has its place, nothing is sent and the board says why.

### Driving a session from inside it

A Claude session outside tmux runs this plugin too, so the board can hand that copy your input.
This works in any terminal, an IDE, or the desktop app.

While the board shows such a session it watches it, and says so every few seconds. The watched
session then does three things.

**It holds requests for you.** A permission request, or a question with one choice to make,
appears in the band above that session's prompt, before Claude Code's own dialog opens:

```
◆ Allow Bash? make all
[ Allow once ] [ Deny ] [ Use the usual dialog ]
```

The board shows the same request with `Allow once` (`y`) and `Deny` (`d`), or one button per
option. You can answer in either place.

- **An allow covers that one call.** It adds no rule and changes no permission mode.
- **You can allow only what you can read in full.** The request shows everything the call
  carries. One longer than 400 characters (160 in the band) offers `Deny` and the usual
  dialog, not `Allow once`.
- **A request is never stuck.** It goes to Claude Code's usual dialog after two minutes, when
  the board stops showing the session or is closed, or when `Use the usual dialog` is pressed.
- **With no board watching, nothing is held.** Every prompt is Claude Code's own, as before.
- **The board takes the keys back for a request.** While you write a prompt or a line for the
  session, your keys go into it. When the session starts to hold a request, typing stops, so that
  `y` and `d` reach the board. Typing starts again once the request is answered, if the board
  still shows that session.
- **A question is held only when all of it can be shown,** with what each option means. The
  band shows that text too. Where the band has to cut it, the band offers only
  `Use the usual dialog`; the board can still answer.
- **Not held:** a question with several answers or several questions; a question longer than
  160 characters, with an option longer than 40, or whose explanations do not fit in 400; plan
  approval; and Claude Code's own dialogs such as `/model` or folder trust. Those appear as usual.

**It takes a prompt.** For a session whose screen cannot be shown, the Live tab is a prompt
box: write it, and Enter submits it in that session. It is marked there as coming from this
plugin.

**It can be interrupted.** `Interrupt` stops its running turn.

**It says that it is watched.** While a board watches a session and nothing is held, the band
above that session's prompt reads:

```
An agent board in <session> is watching this session: it can send prompts here and answer its requests. [ Stop being watched ]
```

`Stop being watched` ends it from that side. The board reads "That session declined to be
watched." and that board is ignored for ten minutes.

**Why a session does not answer.** The line under a watched session on the board says why:

| The board reads | Because |
| --------------- | ------- |
| "This session and that one are in different permission modes (default and plan): Claude Code holds messages between them. Put both in the same mode." | Claude Code holds a message from a session in another mode for the person's approval, so the watching never starts |
| "That session runs an older version of this plugin: reload its plugins." | Instructions are signed from 0.11.0 on, and an earlier version cannot read them. The board sends that session nothing |
| "No answer yet." | Neither of those is known to be the cause |

A session's mode and version reach the board through the scan, so a change can take up to two
scan intervals to show.

#### How instructions are protected

- Each instruction is signed (HMAC-SHA-256) with a secret kept in `secret-v2` in the plugin's
  state folder. The secret is 32 random bytes and is never sent.
- The signature covers the receiving session, the sending session, the time and a number used
  once. A copy sent again, one made for another session, and one older than 30 seconds are
  refused.
- A session obeys only the board that watches it. A prompt, an interrupt or an answer from any
  other session is ignored, even if that session holds the secret.
- A message with the plugin's mark that fails any check is dropped and never shown to the
  model. A message without the mark is left alone as an ordinary message.

### Terminal and desktop

Every feature exists on both. What differs:

| | Terminal | Desktop |
| --- | -------- | ------- |
| Header | A band above the prompt | A small pane of its own |
| Live view | A cell grid, repainted in place as the pane changes | Coloured text, redrawn up to ten times a second |
| Stop typing | Ctrl+], Esc twice, or the Stop typing button | Ctrl+], or the Stop typing button: Escape does not reach the live view |
| Keys on the live view | Go to the session while typing | Go to the session once you have clicked the live view |
| Full window | Takes the whole window; Esc and Ctrl+C give it back | The pane's expanded view, where the app supports it; Esc or collapsing it gives it back |
| Count beside the prompt | In the fullscreen layout only; elsewhere the header's `next` does the same | In the Code tab |

The desktop app runs the plugin in a local session on this machine, so it sees the same tmux
sessions. A cloud session cannot see them.

`o` switches your terminal to the session's real pane. That works only when Claude Code itself
runs inside tmux; otherwise the board tells you the `tmux attach` command to run.

## How it finds sessions

| Source | Gives |
| ------ | ----- |
| `claude agents --json` | Every Claude Code session: name, folder, and its own state (idle, working, waiting). A background session's kind and short id |
| `ps` | Other agent programs: `codex`, `aider`, `gemini`, `opencode`, plus any you name, and the model each was started with (`--model`) |
| `tmux list-panes`, `tmux capture-pane` | Which pane a session runs in, and the screen text for agents that do not report a state |

All of them are read-only commands. One session scans for all: a lock file in the state folder
says which. That session runs about three short commands every 30 seconds and writes the
snapshot. The other sessions read the snapshot and run none of them. When the scanning session
ends or stops, another takes over within about two intervals. "Scan now" (`r`) still scans at
once, from any session.

Each Claude session also writes a small status file when its own state changes, and its own
board and status line show the change at once. An open board reads the other sessions' status
files every few seconds, so a session that starts waiting shows within seconds, not at the next
scan.

A session shown as `no tmux` runs in a plain terminal: its state is known, its screen
cannot be read.

One session tells you each thing. The scanning session picks it: the coordinator of the scope
when it can, never the session that is waiting. If that session ends or does not tell you within
three intervals, another one is picked. A session on an older version of the plugin is never
picked; it still notifies by itself until it is updated.

## Scopes and coordinators

A **scope** is a group of sessions that work on the same thing. Each session gets one role:

| Role | Meaning |
| ---- | ------- |
| coordinator | The one session that coordinates its scope |
| lane | A session in a scope that has a coordinator |
| free | A session in no scope, or in a scope without a coordinator |

**How a session is placed in a scope.** Resolvers are tried in the order `hierarchy.order` gives.
The first one that answers wins.

| Resolver | The scope is |
| -------- | ------------ |
| `config` | The `scope` named in the nearest `.harness-coordinator.json` at or above the session's folder |
| `name` | The part of the session's name that `hierarchy.nameScope` captures |
| `folder` | The repository the session's folder is in (a worktree counts as its repository), or the folder itself |

**How a scope gets a coordinator.**

1. A session whose name matches the repo file's `coordinator` patterns is the coordinator. No
   other session is chosen.
2. Otherwise the session that holds the scope's lease is the coordinator, while it still runs.
3. Otherwise a coordinator the plugin started for the scope (see "Starting a session") takes the
   role at once, under `mode: "suggest"` too: you, or `auto`, which you chose, asked for that
   session. It wins over an older session. `mode: "off"` still means no coordinator.
4. Otherwise, if the scope has at least `coordination.minSessions` sessions, its best candidate
   is asked above the prompt (`mode: "suggest"`) or takes the role at once (`mode: "auto"`).

The best candidate is a session at the scope's root folder whose name carries no task id. A name
that matches `coordination.candidates` is preferred. A session in a folder below the root, or
with a task id in its name, is doing task work and is not asked.

"Not now" on the offer is shared by every session and holds for 30 minutes. Meanwhile the next
best session in the scope is asked.

**Scopes inside scopes.** A scope's parent is the scope whose repo file lists it under
`children`. Without such a list, it is the nearest scope whose root folder contains this one's.

- A scope with two or more coordinated scopes beneath it needs a coordinator of its own, even
  with few sessions.
- A coordinator reports to the coordinator of the nearest scope above that has one, or to you.
- A session belongs to one scope, so no session coordinates both a scope and its parent.

Only one session can win a scope: the lease file is created in one step, and the session that
creates it holds it. The lease is given up when the coordinator's session ends, and can be taken
once its holder no longer runs. When another session takes over the scope a session
coordinates, that session says so once and stops acting as coordinator; its `dispatch` tool goes.

**What the model is told.** A session that coordinates a scope tells its model:

- the scope's name and its lanes;
- to brief a lane with the `dispatch` tool, one subject per brief;
- whether you confirm each brief.

A lane tells its model which session coordinates it. The note goes into the system prompt when a
conversation starts or is compacted. If the role or the lanes change later, the new note goes in
with your next prompt, where you do not see it. A slash command does not carry it. No screen text
or transcript is ever included.

## Starting a session

The board can start a new Claude session in a scope. `coordination.spawn` in your own config
decides how. A repository's file cannot set it.

| `coordination.spawn` | What you get |
| -------------------- | ------------ |
| `never` | No start control at all |
| `ask` (default) | The start controls below. Nothing starts until you confirm |
| `auto` | The same controls, and a coordinator is started for you where a scope needs one (below) |

**From the board.** Put the cursor in a scope. Its row shows `start session`, and also
`start coordinator` when the scope has no coordinator. Without a mouse, press `s` or `S`.

1. A box opens. It shows the new session's name, its folder, and how it will run. You cannot
   change the name or the folder.
2. Write the brief: what the new session should do. A coordinator's brief may be empty. A brief
   cannot start with `-`, because `claude` would read it as an option.
3. A dialog shows the name, the folder and the exact command. Choose **Start** to run it.
4. A message says how to stop the session.

A scope the `name` resolver made has no folder, so it shows no start control.

**How it runs.** The plugin checks for tmux before it opens the box and again right before the
start. It never passes a shell string. It always passes `--permission-mode default`, so the new
session starts in the default permission mode even when your settings' `defaultMode` is
`bypassPermissions` or another mode.

| tmux | Command | To stop it |
| ---- | ------- | ---------- |
| installed | `tmux new-session -d -s <name> -c <folder> claude -n <name> --permission-mode default <brief>` | `tmux kill-session -t <name>` |
| not installed | `claude --bg -n <name> --permission-mode default <brief>`, run in `<folder>` | `claude stop <id>`, with the id `claude --bg` printed |

If tmux appears or goes away between the box and the start, nothing runs. Start again.

When `claude --bg` has to start Claude Code's daemon, the daemon can keep the command's output
open, so the command times out after 30 seconds although the session runs. So when a background
start fails, times out or prints no id, the plugin asks `claude agents --json` for a background
session with exactly that name, started at or after the start. If it finds one, the start
succeeded and its id is used. Only when it finds none is the start failed.

**How the name is made.**

1. Take the repository root's folder name, then the folder's path below that root. The root
   comes from the scope when the `folder` resolver made it. Otherwise the plugin runs
   `git rev-parse --show-toplevel` in the folder. Outside a repository, it uses the folder's own
   name.
2. Make it lower case. Each run of characters other than `a` to `z` and `0` to `9` becomes one
   `-`. A `-` at either end goes.
3. A coordinator gets `-coord`.
4. If a session in the snapshot or a tmux session already has the name, add `-b`, then `-c`, and
   so on to `-z`. A letter, not a number: `app-2` would read as a task id, and a session with a
   task id in its name is never chosen as coordinator.
5. The whole name is at most 48 characters.

For example, the folder `/x/App/services/API` in the repository `/x/App` gives
`app-services-api`. The repository root itself gives `app`, and its coordinator `app-coord`.

**A coordinator's brief.** Your brief is followed by the same role note the plugin gives a
coordinator's model: the scope, its lanes, and how to brief them.

**A started coordinator takes the role.** The plugin records each coordinator it starts, from the
board or by `auto`, in the scope's file in the `spawns/` folder: its name, and the id
`claude --bg` printed. Once that session runs, it takes the scope's role, as described in "How a
scope gets a coordinator" above.

**What `auto` does.** The session that holds the scan lock starts a coordinator, without asking,
for a scope that:

- has at least `coordination.minSessions` live sessions;
- has no coordinator;
- does not have `coordination.mode` set to `off`;
- has no session waiting on you.

The new coordinator's brief is the role note alone. You get a message and a notification with
its name, its folder and the command that stops it.

The plugin writes the record, with the name, before it starts anything. The write succeeds for
one session only, so one start goes to the scope. Then it never starts a second one there while
the first runs:

- While the session it started last is alive on the board, whatever its role, no automatic
  start goes to that scope.
- Once that session has ended, the scope waits 30 minutes before the next automatic start.
- A session that is still not seen on the board 10 minutes after its start is marked failed,
  as if the start had failed. A message and the problems line name it and give its file's path.
  It is not retried.
- The record is kept on file, so a reload changes none of this. At most one automatic start per
  scope runs at a time.

**When a start fails.** A start that exits with an error, or that finds tmux gone, shows a
message with the first line of its error. The board's problems line records it. Nothing retries
on its own. A failed automatic start marks its scope's file in the `spawns/` folder, and no
automatic start goes to that scope again until you delete the file. A start never seen on the
board is marked the same way. To clear either, delete the file the problems line names:

```bash
ls ~/.local/state/harness-coordinator/spawns/
rm ~/.local/state/harness-coordinator/spawns/<the scope's file>.json
```

**Limits.**

- The plugin does not check that the new session started well. Look at it on the board.

## State files

| File | Holds |
| ---- | ----- |
| `~/.local/state/harness-coordinator/snapshot.json` | The last scan: each session's state, scope and state history, the leases, presence records and "not now" answers, and the notices to tell. One session scans; the others read this file |
| `~/.local/state/harness-coordinator/scan-lock.json` | Which session scans, and until when |
| `~/.local/state/harness-coordinator/registry/*.json` | One lease per scope: which session coordinates it |
| `~/.local/state/harness-coordinator/presence/*.json` | One per running session: its bus name, its permission mode and plugin version, its model and effort, that it can be driven from a board, and the last notice it told |
| `~/.local/state/harness-coordinator/status/*.json` | One per running session: what it is doing, written by itself when that changes |
| `~/.local/state/harness-coordinator/declines/*.json` | One per "Not now" answer to a coordinator offer, until it ends |
| `~/.local/state/harness-coordinator/secret-v2` | The secret that signs each instruction between two sessions. It is never sent |
| `~/.local/state/harness-coordinator/sends/*.json` | One per brief sent: sender, target, time, subject and text. The newest 200 are kept |
| `~/.local/state/harness-coordinator/spawns/*.json` | One per scope where the plugin started a coordinator: the scope, the time, the session's name and background id, and whether it failed, was seen and ended. It decides the role and the next automatic start |

`XDG_STATE_HOME` moves the folder. No screen text is stored: only a hash of it.

Files left behind by sessions that have ended are removed: presence and status files about ten
minutes later, leases of sessions that no longer run, and "not now" answers that have run out. A
lease file that cannot be read is removed after a minute, so it does not block its scope. The
`secret` file of versions before 0.11.0 is left alone and no longer read.

Every file is checked field by field when it is read, so a damaged one cannot stop a session.
A scan that could not list the sessions drops nobody: a session leaves the list after two
good scans in a row do not find it. A snapshot written by a newer version of the plugin is
read and not replaced.

## Settings

Everything is optional. Three layers are read. Where two may set a field, the later one wins.

1. The plugin's install screen: notifications, sound, reminder and scan interval. These are your
   own settings.
2. `~/.config/harness-coordinator/config.json`: your own settings.
3. `.harness-coordinator.json` in the session's folder or up to four parent folders:
   what the repository you work in wants to say about its own sessions.

| Install-screen setting | Choices | Same as |
| ---------------------- | ------- | ------- |
| Notifications | `on` (default), `off` | `notify.enabled` |
| Sound | `off` (default), `chime`, `speak` | `notify.sound` |
| Reminder after (minutes) | `0`, `10` (default), `20`, `30`, `60` | `notify.reminderMinutes` |
| Scan every (seconds) | `15`, `30` (default), `60`, `120` | `intervalSeconds` |

A repository's file is data about its sessions and nothing more. Fields that can run a
program or take a decision away from you are read from your own file only, and ignored in a
repository's: `intervalSeconds`, `extraAgents`, `board.typeOnOpen`, `board.input`,
`bus.enabled`, `bus.command`, `notify.sound`, `coordination.confirmDispatch` and
`coordination.spawn`. They
are marked "yours only" below.

```json
{
  "intervalSeconds": 30,
  "notify": true,
  "stalledScans": 10,
  "ignore": ["^scratch-"],
  "extraAgents": [{ "kind": "helper", "pattern": "^my-agent$" }],
  "waiting": ["approve\\?"],
  "working": ["processing"],
  "board": { "typeOnOpen": true, "header": true, "input": "auto" },
  "bus": { "enabled": true, "pollSeconds": 15 },
  "hierarchy": { "order": ["config", "name", "folder"], "nameScope": "^(?<scope>[a-z]+)-" },
  "coordination": { "mode": "suggest", "minSessions": 3, "candidates": ["^lead-"], "spawn": "ask" },
  "scope": "storefront",
  "coordinator": ["^lead-storefront$"],
  "children": ["^storefront-"]
}
```

| Field | Meaning |
| ----- | ------- |
| `intervalSeconds` | Yours only. Seconds between scans, 5 to 3600. A change applies at the next session start or plugin reload. |
| `notify` | `false` turns notifications off and keeps the status line. It may also be an object; see below. |
| `stalledScans` | Scans with an unchanged screen before a busy agent is called stalled. |
| `ignore` | Patterns: a session whose name or folder matches is hidden. |
| `extraAgents` | Yours only. More agent programs to find, matched on the program name (`node tool.js` counts as `tool`). |
| `waiting`, `working` | Screen text that means "needs you" or "busy", added to the built-in lists. |
| `board.typeOnOpen` | Yours only. `true` (default): opening a session on the board types into it at once. `false`: it opens read-only, and `t` starts typing. |
| `board.header` | `true` (default) shows the header. |
| `board.input` | Yours only. `auto` (default) draws the board for a mouse where the surface reports clicks. `mouse` or `keys` forces one. |
| `bus.enabled` | Yours only. `false` turns briefs off: no bus name, no wake-ups, no `dispatch` tool. |
| `bus.command` | Yours only. How to run agent-bus, as a list, for example `["node", "/path/to/agent-bus"]`. Found among the installed plugins when absent. |
| `bus.pollSeconds` | Seconds between looks at this session's inbox, 5 to 600. Default 15. |
| `hierarchy.order` | The resolvers to try, in order. Default: `config`, `name`, `folder`. |
| `hierarchy.nameScope` | A pattern for the `name` resolver. The scope is its group named `scope`, or its first group. |
| `coordination.mode` | `suggest` (default) asks the best candidate. `auto` lets it take the role. `off` never chooses one. |
| `coordination.minSessions` | Sessions a scope needs before it gets a coordinator. Default 3. |
| `coordination.candidates` | Name patterns that mark a preferred coordinator. |
| `coordination.confirmDispatch` | Yours only. `false` lets coordinators send briefs without asking you, in every scope. Default: ask. |
| `coordination.spawn` | Yours only. `never`: no start control. `ask` (default): the board starts a session after you confirm. `auto`: the same, and a coordinator is started for a scope that needs one. See "Starting a session". |
| `scope` | Repo file only: the name of the scope for sessions under this folder. |
| `coordinator` | Repo file only: name patterns for the session that coordinates this scope. |
| `children` | Repo file only: name patterns for the scopes beneath this one. |

### Notices, sound and reminders

`notify` can be `true`, `false`, or an object:

```json
{ "notify": { "enabled": true, "sound": "chime", "reminderMinutes": 10 } }
```

- `enabled`: whether you get notices at all. This is the same as `notify: true` or `false`.
- `sound`: `"off"` (the default), `"chime"` (a short two-note sound) or `"speak"` (the notice read
  aloud, such as "claude worker-b needs you"). Yours only.
  - Only the one session that tells you the notice plays the sound.
  - On a machine with no sound player or speech, nothing plays.
- `reminderMinutes`: how long a session may wait before you get a second notice. The default is
  `10`; `0` turns it off. The scanning session's setting applies to every session.

Once the session stops waiting, the plugin takes both notices back where your notifications can
be taken back, such as the desktop app. A terminal cannot take a notice back. Only the session
that told a notice can take it back.

An older version of the plugin reads `notify` only as `true` or `false`. It ignores the object and
keeps notifying.

### What a repository's file speaks for

`scope`, `coordinator` and `children` speak for one scope: the one the file names, or the one
rooted at the file's folder. `coordination` applies to every scope beneath the file.

A pattern that is not a valid regular expression is skipped. So is one that could stall the scan:
a repeat inside a repeated group such as `(a+)+`, alternatives inside a repeated group such as
`(a|b)+`, or a backreference. Write `[ab]+` in place of `(a|b)+`.

## Limits

- It runs only while a Claude Code session with the plugin is open. It is not a daemon.
- A coordinator's one power is to send briefs to its scope. It cannot type into a session.
- A wake-up starts a turn in the receiving session, which uses that session's model and budget.
- The desktop drawing passes the plugin's tests but has not been used in the desktop app yet.
- A Claude session that runs this plugin reports its own state change within seconds. Any other
  session's change reaches the list at the next scan, up to 30 seconds later. Only the Live tab
  is immediate.
- Sessions on 0.11.0 and on an earlier version cannot drive each other. Reload plugins in both.
- Screen reading is a heuristic: it matches text such as a permission question or an
  interrupt hint. Add patterns for an agent whose screen it misreads.
- Only Claude sessions report their own state. Other agents need a tmux pane.
- It does not run in headless (`-p`) sessions, except for `/agent-sessions`.
- It is a Claude Code plugin. It is also listed in the Codex catalog because this marketplace's checks
  require every plugin in both; in Codex it does nothing.

## Test

```bash
claude plugin validate plugins/harness-coordinator --strict
claude plugin test plugins/harness-coordinator
node plugins/harness-coordinator/scripts/check-atoms.mjs
```

The tests use synthetic session names and folders only.
