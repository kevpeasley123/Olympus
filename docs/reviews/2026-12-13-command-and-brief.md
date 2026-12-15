# Command and morning brief review

December 13, 2026 · development worktree, based on 0.86.0

## What this should make possible

Kevin should be able to open Olympus, pick up his work immediately and hear
something that changes how he thinks about his day. A good brief identifies a
decision or useful observation, connects it to an objective Kevin actually
expressed, and explains the consequence in ordinary speech. A useful research
analogy suggests a test. It does not establish a project priority. Corrections
must preserve exceptions. An idea, an approval, a finished task and a verified
result are different things.

The long-term aim is a responsive conversation across projects with a choice
of engines and visible, verifiable work. The morning is the first test of that
relationship. Delivery to a sleeping PC or phone, hosting and live duplex
conversation remain separate future decisions.

## What changed

- The desktop can show a recent saved brief without synchronizing Gmail first.
  Reuse needs a completed root run and matching saved assistant text. A manual
  refresh requests new work. Unsaved experiments do not become return greetings
  or a record of topics Kevin heard. Imported dates do not establish recency.
- Mail availability is read separately from the inbox. A quiet inbox, failed
  sync and an account that needs attention mean different things. Freshness is
  visible in chat. The provider's authorization policy remains unchanged.
- A valid Claude retry event can pass through the stream. Tests cover its shape
  and preserve actual errors. No live claim is made about the original outage.
- Chat requests have scoped cancellation and saved-message receipts. A completed
  generation alone is insufficient. A saved message is not proof of listening.
- Command opens to conversation with recent work, project links, approval
  visibility and a single model selector. Long transcripts mount in pages.
  Unsent drafts stay in memory only. Temporary conversations do not contribute
  drafts. A pinned item is a local reading aid. It does not add source text to
  another model request. Engine capabilities still differ.
- Standing guidance favors the most recent twelve instructions per skill in
  decision order. Earlier accepted instructions remain visible. Listing tasks
  cannot mark one done based on a title match. Chat decisions require a literal
  command, a saved user turn and an unchanged set of proposed records inside a
  transaction. Individual controls remain available in Diagnostics.
- Coding approvals belong to a specific chat and immediately preceding offer.
  The simulated workflow covered planning, implementation, failed check and a
  single revision. Real delegation remains unproven.
- A local voice worker can load the model during writing. It receives no text
  until speech starts and expires if unused. Long local briefs can start playing
  one complete passage while the next is synthesized.

## What the timing measures

A synthetic browser test alternated between two 240-message chats five times.
Selection to two animation frames initially took a median 143 ms. After the
change the typical median was about 33 ms on the same PC. The test separately
checks access to all messages and preservation of the reading position when
loading earlier turns. This is a rendering comparison with simulated IPC.

A hidden, muted WebView2 debug window used a separate acceptance identifier,
fictional conversations, a local SQLite database and installed Kokoro speech.
The saved-brief lookup took 3–4 ms. Native loading of the 240 messages took
7–11 ms. These are separate measurements from rendering. The first playback
event followed ready text by 3.19 and 4.77 seconds in two cold runs. With
4.04 seconds of simulated writing time for preparation, playback began after
1.67 seconds. The warm run had four clips and one completion. This overlaps
startup cost. It does not shorten the time the writer needs. Playback events
measure neither device output nor naturalness. No microphone was needed.

## Editorial comparison

Two local Qwen 3 models (8B and 14B) ran offline with tools disabled. The
fixtures are fictional and time is fixed. The first comparison contains 36
drafts across six cases. It compared direct writing, a separate planning pass,
a shorter colleague-style instruction and a reasoning-enabled 14B pass.
The last condition had more room for output. Model size, instructions and
reasoning should not be treated as isolated causal effects across all runs.

All 36 cleared format and speech checks. Nine drafts had unmatched references.
All twelve drafts in the two retired-topic cases mentioned what the operator
had asked to drop. A shorter instruction reduced the median from 59.5 words
to 32.5 in the direct comparison, often losing the reason behind the advice.
The reasoning-enabled condition still invented timing and urgency.

In a second comparison the 14B model first selected references, then received
the original selected records, the planning goal and retained corrections.
The original array selector returned empty lists on all ten trials. Empty
selection now skips writing. With a boolean for each reference the selector
kept the two required sources in ten of ten cases and all four corrections.
The ten paired baselines include six drafts from the first comparison. Four
additional challenges were added. Packet hashes, filtered packet hashes and
model identity were checked. The filtered packet omits the previous summary,
so this is not a pure test of the selector.

Unmatched references fell from three to one and median model time rose from
5.76 to 6.83 seconds. The filtered writer dropped the courier and the projector.
It also guaranteed quiet where gardeners might still be working, turned
wayfinding into a likely cause without evidence, and proposed using a room
that was already booked. Neither experimental change ships as a default.

### Example of the intended judgment

This is a human-directed editorial example written by Codex after the trial.
The models did not receive it. The observation about the volunteers is the
reason to mention the study.

> I keep coming back to the garden guide. All three volunteers spotted the missing evidence, then picked the only plant we named. Maybe they needed another plausible answer. That bird study gives us a small test. On one page, show two possibilities and ask what they’d need to see to tell them apart.

## Where to go next

A useful evaluation should check whether an offer became a booking, whether a
deadline applies to the reply or the event, whether a correction was respected,
and whether the recommendation follows from Kevin's goal. Keep uncertainty and
counterexamples in the source material. Compare candidates blindly against
the same facts before changing the production engine. Do not infer acceptance
from a format pass, a saved chat or one favorable comment.

No live email, private provider comparison, release, account change, autonomous
schedule or real delegated project was needed for this review. A live acceptance
run would be a separate test. The original brief quality goal remains open.

## Reproduction

- Run `cargo test --lib --manifest-path src-tauri/Cargo.toml` and `npm run build`.
  Run the full Rust suite separately from ignored comparison runs to avoid
  Windows locking the test executable.
- From the worktree, use `node scripts/test-dashboard-navigation-browser.mjs`,
  `node scripts/test-brief-reuse-browser.mjs`, `node scripts/test-agent-events.mjs`
  and `node scripts/test-local-brief-playback.mjs`. The navigation test
  deliberately injects a failed save. Its storage warning is expected.
- With a local preview, pass its URL to `scripts/test-command-workspace-browser.mjs`.
  The browser fixture uses invented workshop details. Review the narrow and
  wide layouts, the unchanged draft after Escape, and the cleared pin on switch.
- `scripts/check-native-brief.ps1` is opt-in. It compiles a separate debug
  application and requires the installed offline voice runtime. It writes to
  the dedicated acceptance profile. It does not use an authenticated account.
- The ignored comparison functions in
  `src-tauri/src/commands/frozen_brief_review.rs` require a temporary offline
  Ollama listener at 127.0.0.1 port 31491, with Qwen 3 8B and 14B already
  installed. Each run stores synthetic output under `output/frozen-briefs`.
  Supply the initial, colleague and reasoning directories in order to
  `scripts/review-frozen-briefs.mjs` for the local HTML report. The selection
  comparison is separate. Never place private content in these fixtures.
