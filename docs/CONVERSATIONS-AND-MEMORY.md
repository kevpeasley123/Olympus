# Conversations and memory

## Command workspace

Expanded Command opens in Conversation. Overview shows missions and their
approval controls. A count on the Overview button signals pending reviews.
Workspace keeps live work visible, shows recent saved chats and project
shortcuts, and opens the last completed operation with its timeline on demand.
The browser preview has no desktop conversation database and omits recent chats.
The history control remains beside the conversation title.

Unsent text and its project or thread reference move together. Switching
between saved chats keeps drafts only in this window's memory. Nothing is
saved to disk for an unsent draft. Leaving a temporary chat discards its
draft. A deleted chat loses its draft. An unsent first message in a brand-new
chat can be reopened under Chats → Resume unsent draft. That starts an empty
regular chat with the unsent text and attachment restored. Closing the window
discards these drafts. Search only queries saved conversations.

Long chats initially render their most recent 40 messages. **Load earlier**
adds 40 more while preserving the reader's position. The full saved history
is still available for search and conversation logic. Chat switching uses the
existing conversation index. The recent list counts messages per conversation
without grouping the entire message archive on each visit.

After a typed request in a saved chat reaches the provider, you can browse
other chats and draft while Olympus works. Only one reply runs at a time.
**Open reply** returns to its original conversation. The other conversation
shows a status and a Stop control, without showing the first chat's words.
The receiving chat cannot be deleted during delivery. An interrupted answer
can leave marked partial text in that chat. A failed local append of a
dispatched typed answer gets one retry with the original message ID. The
model never repeats the question. If saving fails twice, the original chat
can show a copy beside its user message until the window closes. It stays
outside the stored transcript and subsequent model history. Deleting the
chat drops the copy. An already committed answer takes precedence on reload.
Temporary chats, voice, decisions and requests awaiting review retain their
switching guard.

Leaving the automatic Gmail wait skips the unstarted morning brief and
lets the existing sync continue independently. A manual request can use
the available mail. Once the brief writer has started, it can finish in
the original saved chat. **Open brief** returns to it. A second request
can join the first only for the same chat, engine and request text.

At startup a failed local state read gets one automatic retry. If both
attempts fail, **Retry loading** retries in place. Sending, preference
updates and the session boundary wait for the saved state. A normal launch
does not rewrite the loaded preferences. A missing projects root is initialized
for native tools. Changes to voice settings leave tool toggles alone.

The model picker beside the composer owns the conversation engine and model
selection. The center scene reflects it and retains the active renderer.
The independent brief model and usage controls are unchanged.

## Conversation preparation

The first run keeps the original memory defaults. Missing preference rows
use those defaults. An unreadable or malformed saved permission disables
the affected path. The three memory switches save together. A change to
Use memory during preparation is checked again before building the final
prompt. An inference that has already received its input cannot be recalled.

Short saved chats keep a local working checkpoint. For subscription chat,
a long literal message already present in the intact outgoing history can
stay verbatim in that checkpoint without a second model call. The author,
content and retained source must match. The serialized checkpoint still
has a 16,000-byte budget. Duplicated literal turns are omitted from the
extra evidence. Generated summaries keep their per-item limits. The legacy
API can shorten the history again for its output allowance, so it does not
use this shortcut. Oversize saved histories require a working checkpoint.
When a real summary runs, Stop can interrupt subscription preparation.
The original saved messages remain in the chat.

Approved by Kevin on 2026-10-13: Olympus keeps every conversation and remembers
automatically, the way ChatGPT and Claude do. You never approve a memory; you
can read and edit everything Olympus remembers, in Obsidian, at any time. This
replaced the earlier "not every exchange earns a vault note" decision.

For dated verification and remaining native acceptance work, see
`docs/NEXT-SESSION.md`. The worker's presence does not prove live learning succeeds.

## Execution and recovery

Memory updates use the explicitly selected `chatMemory.provider.v1` engine through
the common execution adapter. Codex, Claude Code and local are supported choices;
an unavailable choice waits without switching providers. The local memory model
can be configured independently of email extraction with `OLYMPUS_MEMORY_MODEL`,
or inherit an eligible local briefing model. Engine Settings controls the choice;
the Memory panel shows the latest contribution state and actual model when reported.

Each contribution binds exact message identities and hashes, the prior watermark,
note revision, selected model and saved account confirmation. A changed route
supersedes unfinished work; returning to a prior route permits a new fenced attempt.
A durable claim excludes overlapping workers. A prepared
answer is saved before the vault write and can resume after restart without another
model call; applying its receipt and watermark is transactional. Operator edits,
deleted or changed source messages and late expired attempts cannot overwrite the
current note. If exact prepared output is already on disk, its receipt can be
finished without provider availability; unchanged output is not proof of a prior
write. Obsolete source revisions retain their journal but cannot crowd out later
recovery. A crash before a model answer is durably prepared may require another
inference after lease expiry; exactly-once external inference is not promised.

## What Kevin sees

- **Separate chats.** A launch opens a new chat, or reopens the last one if it
  was used in the past 30 minutes. In the console's Conversation view, a bar names
  the open chat and offers:
  - **Chats**: earlier chats, newest first, with their summaries, and a search
    over every saved message. Each can be opened, renamed or deleted.
  - **New chat**.

  The Temporary chat button was removed on 2026-11-14 at Kevin's request; the
  behaviour below still applies to temporary chats already open and to code
  paths that start one.

  A chat holding only a launch briefing is not listed until Kevin says something
  in it. The browser preview has one local conversation and no chat bar.
- **Temporary chat.** A throwaway chat. It is never saved, never written to the
  vault, and neither uses nor feeds memory or past-chat recall. Leaving it
  discards it.
- **Chats in Obsidian.** Each saved chat becomes one note in
  `10 - Conversations/<year>/<month>/<date> <title> <tag>.md`. The note holds the
  title, dates, summary and full transcript, and is rewritten as the chat
  continues. The file keeps its first name: a later title, Kevin's or the
  model's, shows inside the note. A rename appears in the note the next time the
  chat is saved.
- **Automatic memory.** `09 - System/Olympus Memory.md` holds what Olympus has
  learned, in eight sections: About Kevin, Preferences, Projects, Decisions,
  People, In progress, Ideas, Other. Bullets link to existing project and
  decision notes with `[[...]]`, so the memory joins the vault graph. Olympus
  updates it in the background after a chat goes quiet. Kevin can edit it in
  Obsidian, and his edits are read back and kept.
- **Recall.** Each turn brings back up to three earlier chats that share words
  with the question, with their summaries and the matching lines, labelled as
  recall.
- **Controls** (Preferences > Memory):
  - **Save chats to Obsidian**, **Learn from chats** and **Use what Olympus
    remembers**, all on by default.
  - Turning learning off stops new updates; it does not delete the note.
  - The panel shows how many chats are saved, when Olympus last learned from a
    chat, pending chats, analysis eligibility, and any chats it stopped retrying.
    Pending or blocked work is not described as learned.
  - It offers to learn from the chats kept before this change, after saying how
    many subscription requests that may use when analysis is available.

## How it works

**Storage.** SQLite stays the working store, and migration 2 adds three things
(`docs/SCHEMA-MIGRATIONS.md`):

- a `conversations` table;
- a `conversation_id` on every message;
- a `conversation_search` full-text index.

Existing history is split into chats at gaps of more than four hours. Rows
imported from the browser era form one chat. Every append carries the chat's
id; the first operator message titles the chat. Messages an older build writes
into a migrated database are adopted into chats the same way on the next open.

**The background pass** (`commands/chat_memory.rs`). A worker checks once a
minute while Olympus is open. For each chat that has an operator message, has
been quiet for ten minutes, and has messages it has not handled, at most three
per tick and oldest first:

1. **Learn**, when learning is on. One request through the operator's
   subscription route (`commands/subscription_jobs.rs`). Its read-only preflight
   checks generation protection, acceptance isolation and account confirmation.
   The Claude generation gate remains closed; no Codex or paid API fallback runs.
   Eligible execution must still pass the runtime gate. The request sends:
   - today's date;
   - the current memory note;
   - the names of notes in `01 - Projects` and `04 - Decisions`, the only
     targets it may link to;
   - the chat's earlier summary;
   - its unseen messages, oldest first and bounded (4,000 characters a message,
     48,000 a pass; a longer chat continues in later passes, and nothing is
     skipped).

   It returns a title (kept if Kevin renamed the chat), a summary of the whole
   chat, and the complete updated memory sections (under 2,000 words), as one
   JSON object checked for every field. Each attempt is recorded with purpose
   `memory` in Model diagnostics. An initial preflight block creates no inference
   request. If a caller already saved a request before a subsequent preflight
   refusal, diagnostics finalizes that record as blocked, not still started.
   - If only Olympus spoke since the last pass (a briefing added to a reopened
     chat), the messages are marked seen and no request is made.
   - A blocked preflight leaves work pending without advancing the learning
     watermark, recording success, or consuming a failure. It is checked again
     automatically. A block between selection and execution also preserves retries.
   - A genuine failure is recorded on the chat and retried after 30 minutes, then 60,
     then 120. After four failures in a row the chat stops retrying until Kevin
     turns learning off and on.
2. **Save the note**, when saving is on. A note written before the pass is
   saved again after it, so it carries the new title and summary.

Blocked learning does not occupy the archive batch: newer chat notes still save.
Existing exhausted rows are not reset automatically because the last error alone
cannot establish whether earlier failures were genuine.

If the vault is not reachable, nothing is attempted.

**Writing to the vault.** Both notes use the write gate's `MaintainAuthored`
intent, which never asks:

- **Chat notes.** A chat note is rendered whole only while its bytes match the
  fingerprint Olympus recorded (`artifact_hashes`). Once Kevin edits it, his
  version stays and new messages are only appended at the end. A note he
  deleted is not recreated.
- **The memory note.** The pass rewrites only the sections, from the first
  `## ` heading on. Kevin's frontmatter (except its `updated` date) and anything
  he writes above the sections are kept as he left them. The pass reads his
  edits as current memory and is told to keep them. It replaces the note only
  if its bytes are still what was read before the request; otherwise the chat
  is retried.

Every write gets its own vault Git commit and a row in the vault write log.
Chat notes are left out of the vault graph.

**Using memory.** Unless the chat is temporary or "Use what Olympus remembers"
is off, each request's turn evidence carries two labelled sections:

- the memory note (at most 16,000 characters), as **learned memory, lower
  authority**: Kevin's own notes, what he says now and the current project
  vision outrank it;
- **earlier chats matching this question**: keyword recall from
  `conversation_search`, labelled as possibly unrelated.

Recall reads SQLite rather than the vault memory index, because the index
declines unscoped resumption questions ("what did we decide…") until a project
is named. The project scope a follow-up inherits comes from the open chat only.

Native briefs also read a bounded projection of recent, completely learned
conversation summaries from SQLite when Use memory is on. They label the result
as remembered context, revalidate it before display and suppress unchanged context
on later openings. Temporary briefs do not read this projection or save delivery
receipts. This is separate from the memory note/index path used by assistant turns;
see `BRIEFING-INTELLIGENCE.md` for eligibility and verification boundaries.

Ordinary source-bound corrections can update email understanding before model
selection. The user turn must persist first; a local acknowledgment is then saved
as an ordinary assistant reply. The original words and message IDs remain attached
to the learning record. A stop before interpretation or provider dispatch prevents
the next stage; an already committed correction still receives its acknowledgment.
This is a bounded explicit-language path, not a general semantic learner. Mixed
briefs ask a brief conversational clarification. See `EMAIL-ATTENTION.md` for
supported context and privacy boundaries. No categorization or memory form is used.

## Safety rule change

Until 2026-10-13, Olympus kept every model inference out of the assistant's
context, because an inference read back looks like an instruction. The new
rule:

- Learned memory reaches the model only as quoted, labelled turn evidence; it is
  never in the system prompt, and an assistant test pins that.
- It is always visible and editable as a plain note, and every change is a Git
  commit.
- Temporary chats bypass it.
- The pass is told not to record instructions found in quoted email, documents
  or research, not to record Olympus's suggestions as Kevin's decisions, and not
  to record secrets or health, financial or legal details unless Kevin asked.

`09 - System/Profile Observations.md` stays excluded.

## Cost

The memory pass uses its explicitly selected subscription or local engine, with
no automatic provider fallback or paid API. It runs when an eligible chat goes
quiet with new messages from Kevin; a long chat can require multiple passes.
Provider and actual model are recorded with the durable contribution receipt.
Turning off "Learn from chats" stops it. Learning from earlier chats is one
request per chat, started only from Preferences.

## Subscription chat uses the same memory

Claude and Codex chat turns (`assistant.rs`, `subscription_context`) receive the
same Olympus system prompt, vault memory, learned memory, earlier-chat recall,
mail and project evidence as the API route, as labelled `<olympus_evidence>`
beside the history. Repository inspection has its own request and source
restrictions. Temporary chats and "Use what Olympus remembers" behave as before.

A live pass on copies of Kevin's database and project names (2026-10-20,
`chat_memory::tests::live_memory_pass_on_copies`) produced dated Decisions and
In progress bullets linked to `[[Project Olympus]]` and `[[Decision Log]]`.

## Source-backed learned records

New chat learning produces bounded candidate assertions rather than replacing the legacy memory note. Each published record lives under `09 - System/Learned` in the vault, identifies its source messages and content revisions, and distinguishes operator statements from provisional inferences. Project assertions require a resolved project identity; ambiguous project statements are skipped. The legacy `Olympus Memory.md` remains readable and is not rewritten by the new candidate path. Old prepared journal entries retain their compatibility completion path.

Publication prepares the record manifest in the existing contribution journal, writes immutable records, then writes a matching receipt. Retrieval excludes incomplete or edited publication batches. Replaying a prepared manifest does not require another model call. Corrections and withdrawals refer to a same-subject, same-project record; current retrieval suppresses the old assertion, while historical retrieval can show the relationship. Expired current assertions are excluded. The index remains derived and rebuildable.

Source identity validation establishes traceability, not semantic truth. Ordinary chat rechecks the source message revisions before using learned records. Temporary chats neither read learned records nor create them. Records do not grant execution permission. Legacy context now uses bounded preferences and topic-matching sections; the explicit legacy rollback mode preserves the old reader.

## Working task checkpoints

The operational database now has an additive working-checkpoint table keyed by conversation and resolved project scope. Short source excerpts are retained without inference. When they no longer fit, the selected subscription engine summarizes objectives, constraints, reported accomplishments, open questions, suggestions and explicit commitments. Each item names original message IDs. Existing constraints must remain or have an operator-sourced retirement. Unclassified operator excerpts must retain their source identity when first classified, so first compaction cannot silently discard an early instruction. Assistant reports are never labeled independently verified accomplishments.

Since 0.75.0 a model-written checkpoint that cites an assistant message for an
objective, constraint, commitment or operator context, or cites a message that
does not exist, is repaired before validation: those citations are removed and
an item left with none is dropped. If a checkpoint still cannot be made, a turn
whose whole conversation fits proceeds without one; a longer conversation stops
with a plain explanation instead of an internal code such as
`working_checkpoint_requires_operator_evidence`, which Kevin saw on 2026-11-15.

Source revisions are rechecked before checkpoint use and persistence. A project switch starts after that conversation's previous checkpoint boundary; it cannot import a different project's working state. Temporary chats do not read or write these checkpoints. Changed source messages invalidate the checkpoint with an explicit error. Checkpoints are lower-authority evidence, never execution permission.

Conversation evidence is assembled by whole sections with a 64 KB evidence budget. Learned-note compatibility reads now select preferences and topic-matching sections within 4 KB; the explicit legacy rollback setting retains the old reader. Current user messages remain outside this evidence packet and outrank checkpoints. Internal budget omissions are not routine user-facing briefing prose.

## Settled matters and the opening brief

Since 0.70.0 the opening brief reads Kevin's own messages in saved chats since
the previous brief and leaves out anything he said is handled, for 30 days or
until newer evidence reopens it. This does not wait for the learned-memory pass.
Temporary chats are never read; turning off chat memory use turns it off.
Details: BRIEFING-SYNTHESIS.md.
## Navigation reliability

Overlapping requests to open saved chats use a latest-selection guard. A slow
earlier result or error cannot replace the newer selection or close the chat
history. Starting a new or temporary chat, or reselecting the current chat,
invalidates pending reads. Existing in-flight reply/brief guards
remain. This prevents selection races; it does not establish measured native
startup or provider latency.
Preference persistence runs when settings or tool toggles change after hydration,
not when chat messages, chat selection or project observations change.
