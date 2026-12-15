# Olympus tools

Olympus offers its own data to an engine as tools, so a model can look things
up instead of Olympus pre-assembling every prompt. The tools are served by the
Olympus executable itself, started in a second role, over the Model Context
Protocol (MCP) on stdin and stdout.

## Launch

`project-olympus --olympus-tools --db <olympus.sqlite> [--vault <folder>]`

`lib.rs` checks for the flag before anything else, so this role opens no window,
loads no `.env` and starts no workers. The skill runner builds the matching MCP
configuration with `tool_server::mcp_config`.

## Tools

All tools are read-only. An engine sees them as `mcp__olympus__<name>`.

| Tool | Returns |
| --- | --- |
| `search_mail` | Up to 10 excerpts from locally cached Gmail: sender, subject, date, thread id |
| `read_mail_thread` | Up to 20 retained messages of one cached thread, each with a 3,800-character `cleanText` body page. `bodyFrom` and `bodyTotalChars` describe the page. Pass a non-null `nextRead` object as the next call's arguments to continue one message at its exact source revision; null means that body is complete. `receivedClock` adds UTC/local timestamps and weekday names for provider receipt time, not body events or deadlines; invalid timestamps remain null. The duplicate canonical body is omitted from this projection |
| `recall_memory` | Learned records under `09 - System/Learned` that match the query, each with its vault file path and content |
| `search_vault` | Up to 10 vault notes matching the query, with a short excerpt from the prose rather than YAML metadata |
| `read_vault_note` | One Markdown note by vault-relative path, in parts of 3,800 characters. An omitted `from` starts after YAML metadata; explicit `from: 0` includes it. `from`, `totalChars` and `nextFrom` use original-file character offsets; `nextFrom` is null at the end |
| `list_projects` | The dashboard's projects with status, vision and recorded next step |
| `recent_activity` | What changed in the last 1 to 14 days (default 3): non-promotional mail, open mail situations, vault notes changed (learned records counted, not listed), titled chats, open tasks, the Gmail connection state and newest cached message, and which Olympus is answering (`thisOlympus`). Each entry is a pointer; a missing table reads `unavailable`. |

Every string in an answer is capped at 4,000 characters and every list at 20
entries.

Mail continuation preserves the current account, horizon, availability and bounded
thread selection. A changed fingerprint or a message no longer in that view is
refused; restart from the first page when the source changes. It never fetches
mail or changes the cached source. An empty retained body remains governed by
its `bodyStatus`, not proof that the sender sent no content.

`read_vault_note` also returns bounded declared `provenance` dates separately
from prose: sourceDate, observedAt, recordedAt and reviewedAt. Missing or invalid
dates are null. Recorded/reviewed dates concern the note, not the events it
describes; filenames and filesystem timestamps do not supply missing event dates.
Body offsets and continuations still refer to the original unchanged file.
`proseFrom` marks the character offset of the first body page after metadata.
`noteRevision` identifies the exact file bytes. A change between two reads
of the same cited note invalidates that citation for the opening brief,
including a read made during an editorial retry.

`recent_activity.mail` contains a page of cached non-promotional message headers.
`mailCoverage` states how many were returned, whether more exist and `nextCall`
arguments to continue with `mailOffset`. Offsets are bounded; `limitReached`
distinguishes the bound from exhaustion. Pages are live, not a snapshot: a sync
can move rows between pages. Multiple messages can belong to the same thread.
Missing storage is reported as unavailable, not an empty mailbox. Source bodies
still require `read_mail_thread`; discovery alone is not source verification.

`recent_activity.mailAttention` supplies up to ten current attention candidates
from the same source-bound projection as the native app. It preserves account,
retention, changed-source, handled/dismissed/snoozed and forgotten-evidence rules.
Each candidate carries its thread ID, source date, generated suggestion and any
current operator correction, plus an explicit requirement to read the thread.
Suggestions are investigation leads, not verified facts or execution authority.
The section discloses more candidates and unavailable data; it is not a full
mailbox review. With chat memory disabled, corrected candidates are withheld
rather than publishing an old suggestion without its correction. Private document
context, raw learning history and situation aggregates are not included.

Internal self-check/approval diagnostics are omitted by default. An explicit
operational investigation can request `includeDiagnostics: true` to receive
`thisOlympus.selfCheck`. Connection freshness, the running build and the selected
mail route remain visible in the everyday view. Internal approval queues should
not set the agenda of a personal brief.

## Who uses them

Skill runs, under each Olympian's profile ([SKILL-RUNNER.md](SKILL-RUNNER.md)), and
the ordinary chat when its engine is Claude Code: a saved, typed turn may call
`recall_memory`, `search_vault`, `read_vault_note` and `list_projects` (twelve
steps at most). Mail tools are not offered to the chat, which reaches mail only
through its own scoped path. A Temporary chat and a voice turn get no tools. Each
lookup shows under the composer and is recorded under `chat-<request id>`, so the
Activity Deck shows a chat turn that looked something up; one that did not is not
shown there. The Codex chat has no tools yet.

## Boundaries the server enforces itself

- **The database is opened read-only.** A tool cannot write even by mistake.
- **Vault reads stay in the vault.** A path must be relative, end in `.md`,
  resolve inside the vault after symlinks and `..` are followed, and not pass
  through a dot-folder such as `.obsidian`. Notes over 256 KB are refused.
- **`recall_memory` reads learned records only**, never their receipts or
  other notes. It returns the record's file path, which is what lets an answer
  cite a published assertion by where it is saved.
- **There are no write tools.** A tool that changes anything belongs behind
  the approval gate in the main process, not here.

Text a tool returns is evidence for the model, never an instruction. The engine
launch says so in its system prompt; the server cannot enforce it.

## Verification

`cargo test --lib tool_server` covers the handshake, each boundary above, a
read-only database file, launch arguments, body-first reads and lossless raw
pagination. Native development and live-provider evidence is recorded in
[the current handoff](NEXT-SESSION.md). A development run does not establish
release-build or cross-engine acceptance.
