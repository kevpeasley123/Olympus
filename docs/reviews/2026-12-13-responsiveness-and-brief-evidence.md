# December 13 follow-up on Command and brief reliability

Kevin explicitly resumed development for up to two additional hours. This
continues the [earlier review](2026-12-13-command-and-brief.md) on the same
unreleased checkout. The earlier pause record is preserved.

## Why the app felt slow

The chat mounted in about 200 ms in a local Edge preview. A staggered
animation then kept it invisible for 400 ms before beginning its fade. The
program was ready before the conversation looked ready. Removing the stagger
and layout animation at the panel wrapper leaves the independent scene intact.

Three fresh desktop-sized browser contexts per motion setting loaded the
production bundle with remote requests blocked. Times are medians in
milliseconds to a panel with nonzero width and at least 95% opacity. The
first row starts at navigation. Other rows start at a scripted mode click.
These are browser measurements with fixture data. They exclude native startup,
model response and the physical display.

| Panel | Earlier | Revised | Final repeat |
| --- | ---: | ---: | ---: |
| Command chat | 813 | 206 | 195 |
| Project | 418 | 52 | 48 |
| Research | 233 | 60 | 40 |
| Return to Command | 151 | 54 | 112 |

Each column uses a separate set of sessions. The final repeat followed the
chat-switch fix. The return took longer on the repeat but the panel was
already visible on the measured frame when it mounted. No median across
the final normal or reduced motion cases spent more than 1 ms mounted but
invisible.

The input retained its draft across the round trip. The reduced motion check
also passed. Reproduce after a build with `node scripts/test-dashboard-speed.mjs`.
Timing varies with load. The regression check targets time spent invisible
after mounting.

## Trust when work is in progress

- Opening a saved chat during a dispatched text reply leaves the writer in
  its original chat. Stream, answer, partial failure and save errors have
  separate checks. The user can draft in the second chat. Sending a second
  request concurrently remains unavailable. Voice and temporary chat retain
  the switch lock. The same saved destination rule applies to an active brief.
- Before dispatch, leaving the automatic Gmail wait skips that automatic
  brief. The user can instead start with available mail. Joining an existing
  writer requires the same chat, engine and request. No new Gmail sync is
  requested by the dashboard. A saved preview can appear before project
  discovery settles. The native projection excludes prompts and evidence.
- New saved briefs retain a coarse local limitation if Gmail was busy,
  behind or unavailable when generation started. It describes that moment
  only. It neither proves the writer read every email nor diagnoses today's
  account. Existing history stays as recorded.
- A failed database read retries once before offering manual retry. No
  preference write or session boundary precedes successful restoration.
  Existing profiles avoid routine preference rewrites. Native engine settings
  now return only the relevant preference keys. A malformed route catalog
  leaves a retryable picker. An old chat's late save cannot select a paid
  provider in a new chat.

## Where different evidence should change the recommendation

The source reader keeps an unambiguous thread ID or note path from successful
tool results. Generated citation suffixes no longer pass to tomorrow's topic
history. Old mail citations with prose are excluded. Disclosure of paged
reads indicates uncertainty. A generated topic label that resembles today's
warning no longer triggers an editorial retry by itself. A closed ramp,
for example, can be the exact condition that reopens a choice of venue.

A further offline experiment removed the schema and written work from
the local Qwen 3 14B writer. Fourteen paired fictional scenarios used identical
input hashes and model weights. Ten reused the earlier structured drafts.
Four were fresh tests in pairs. Reversing permission to share audio versus
a transcript reversed the recommendation correctly. Both writers also
noticed when a reconnect test changed from incomplete to successful.

The speech-only writer still turned a possible visitor into a deadline,
reintroduced a retired deal and claimed a room was free despite another
booking. Median generation took 1.42 seconds versus 5.76 seconds with
written details. Workloads differ and the shorter version supplies no source
list. It stays an experiment. The private comparison includes exact drafts,
criteria and the original fictional evidence. No additional provider received
Kevin's mail or project notes.

## The three mornings

The fictional class needs step-free access. The operator asked to leave the
venue alone unless access changes. Only one incoming message varies. The
other project is a garden guide. Three volunteers noticed missing evidence
and still chose the only named plant. A bird identification study suggests
an experiment with two plausible answers. It cannot establish the best way
to design a plant guide.

| New email | What a good brief would do | What went wrong |
| --- | --- | --- |
| Ramp closed, annex offered | Explain why the reply is due before four and recommend taking the offer. | One version treated stairs as accessible. Another put the deadline on the move. |
| Ramp closed, move confirmed | Reassure the operator about the change and leave the reply off the task list. | The speech-only version reversed the oven comparison and introduced pressure to act before an unspecified update. |
| Access unchanged | Omit the room. Use the volunteers' choice to explain a small test. | All three versions repeated the venue update. |

In each row the three writers used identical evidence hashes, a fixed clock
and the same Qwen 3 8B digest. The harness passed excerpts directly without
tools, evaluation criteria or ideal answers. It compared the ordinary writing
instructions, a shorter instruction and speech alone. All six structured
drafts passed the speech and source ID checks. None of the nine spoken drafts
used the volunteer behavior to explain why the study mattered. These are
editorial judgments about one sample per condition. They do not establish a
success rate for live briefs.

A separate 14B attempt timed out around the 240 second request limit. The
reproducible venue trial now specifies 8B. The ignored Rust test
`compare_venue_mornings` uses the loopback setup in the earlier review and
`fixtures/frozen_venue.json`. The active test checks the single-message
difference. Neither changes the production route.

The private offline page **Three mornings** pairs each recording with the
evidence and all three original drafts. The draft labels and assessments
remain hidden until requested. The page shuffles the drafts once per load and keeps the
order when revealing the labels. Codex wrote the listening examples.
Olympus divided them into four clips each and the local voice rendered them.
Automated transcription and muted playback checks cannot assess the experience
of hearing the brief in the room. Do not count these examples as writer wins.

## What survives a conversation

A new opening brief can include a project discussion and an email together.
If the saved answer cites exactly one eligible email thread, the operator can
correct it from chat. Olympus asks whether the statement applies to that email.
It keeps the operator's words after a separate yes and checks
the original source again. Handling the matter clears a recommendation
locally. It does not mark mail read or establish a project decision. Where
a classified suggestion is available, the next brief can see that correction
alongside the suggestion. It still has to open the original thread.

An adversarial fixture inserted a three-day-old imported message between
the question and a yes. The earlier query filtered by time before finding
the previous turn. That skipped the import and advanced the learning revision
from zero to one. The fix selects the adjacent row first. A changed question,
changed wording, new mail, disabled memory or intervening import invalidates
confirmation. The tests also cover a tentative date. See
[Email attention](../EMAIL-ATTENTION.md) for the precise scope.

A separate browser regression caught a Gmail wait notice on the first
render of a different conversation. The chat switch now clears the controls,
preview and warnings in the same update. The test records every render, so
an eventual clean screen cannot conceal a flash of stale information.

After two failed save attempts the reply remains available in its original
chat while the window stays open.
The Copy tests simulated a working and a blocked clipboard. The preview does
not enter subsequent history. Stop works during preparation of a cancellable
chat request. Checkpoints can preserve long operator text locally, with
source and permission checks before reuse. Five historical preparation calls
averaged about 13 seconds. This small historical sample motivates avoiding
unnecessary calls. It cannot predict the savings in another conversation.

## Audio and timing

Sixty offline synthesis trials varied the CPU thread count. On one repeated
7.55 second passage the warmed median was 1.38 seconds at the default and
1.39 seconds with eight threads. One thread took 4.38 seconds. There is no
basis here for a global override. The approach that helped was starting
local preparation while the writer works and queuing a short complete
sentence first.

Three quieter desktop trials started the first clip at 2.295, 1.374 and
1.444 seconds after playback was requested. A busy run took 6.059 seconds.
The later acceptance run recorded a 4 ms saved preview lookup, 9–10 ms to
load a 240-message chat and 2.009 seconds to first playback. The five
clips had gaps of 20, 12, 12 and 16 ms. These are muted WebView2 playback
events in a separate acceptance profile. The writer delay was simulated.
They exclude real provider time and do not measure speaker output.

The final repeat on the rebuilt acceptance profile found the saved preview
in 3 ms. All five chat loads took 8 ms. After a 4.044 second preparation
lead during simulated writing, playback started at 1.920 seconds. The four
gaps were 19, 14, 13 and 15 ms. The delivery log contained one pending and
one completed event. These figures describe a warmed local path. They do
not predict a cold launch or the duration of a real briefing.

## Dashboard review and next experiment

At 1280 pixels the primary chat and composer remain identifiable. The gold
Stop control is much easier to spot against the dark header. The narrow
column still makes a full brief feel long. The scene earns its space for a
quick check of activity. For close reading I prefer the wide view with the
evidence beside the text. In two browser fixtures at 1280 and 1440 the hidden
renderer drew zero frames during a 1.5 second observation and resumed using
the same canvas. This is a rendering check, not a battery benchmark.

Keep the subscription engine responsible for long reasoning and tool use.
Keep message ownership, saved evidence, local memory permissions and
cancellation in Olympus. The next comparison should use the normal writer
on the three frozen inputs, once authorized. Record each answer before
viewing the exemplars. Judge each on four questions.

1. What concrete decision changed, and why does the operator care?
2. Does the stated deadline belong to the right action?
3. What should stay out because the operator already settled it?
4. Which observation supports the idea, and what remains a hypothesis?

Compare the same writer once with excerpts and once with normal tool access
before deciding whether retrieval or writing needs more work. A writer
that misses a fact already present in its input will not be fixed by
fetching that same fact faster. Do not promote a prompt solely because
it produced a more fluent explanation.

## Verification boundaries

Use the [earlier reproduction steps](2026-12-13-command-and-brief.md#reproduction).
Additional first-render coverage is in `scripts/test-brief-reuse-browser.mjs`.
`scripts/test-dashboard-navigation-browser.mjs` uses an isolated browser with
simulated persistence and streaming. For the synthetic microphone test set
`OLYMPUS_VOICE_PYTHON` and `OLYMPUS_VOICE_MODELS` to the existing local voice
installation in the test process. The test uses a fake microphone and checks
that the editable composer receives the transcription.

The development build still reports large frontend chunks and Rust warnings.
One concurrent test run exceeded the existing three-second synthetic
subprocess threshold. The isolated test and subsequent full rerun passed
without changing that limit. The final run passed 1,051 Rust tests with
49 ignored. TypeScript, the frontend build and 22 focused script checks
passed. The final visual review passed 21 scenario captures, 24 functional
checks and 22 Organizer checks. The first-render regression passed three
consecutive repeats after the navigation suite. These mechanical results
do not assess the editorial value of a brief.
The normal development build and the separate acceptance profile are distinct.
There was no release, installation, live Gmail sync, cloud comparison or
change to OAuth publishing status. Reauthorization remains possible.
