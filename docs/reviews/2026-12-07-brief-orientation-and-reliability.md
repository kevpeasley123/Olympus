# Brief orientation and reliability — December 7, 2026

Development evidence, not a release or Kevin's acceptance of brief quality.
Baseline is `a8e1d57`, version 0.86.0. Changes remain uncommitted.

## Reproduced causes

- A real project note's metadata exceeded the default tool page. The model
  could read a note without reaching its current-state prose. Default reads now
  start at the body, preserving explicit raw offsets and lossless pagination.
- Recent headlines hid meaningful attention evidence already visible in the app.
  `recent_activity` now shares the source-bound attention projection and requires
  original-thread reads. It preserves corrections, forgetting and suppression.
- A reused brief was appended and passed to the speech controller despite its
  skipped-playback flag. Reuse now shows a collapsed dated preview without
  another message, save or speech event. Explicit refresh still generates.
- Full previous spoken prose anchored later drafts, while an old action flag was
  labelled as something waiting on Kevin. Only bounded already-mentioned topics
  now travel forward, with unverified current status and no operator commitment.
- Model-written settlement quotations drifted across briefs. Publication and
  reuse now ground them against retained original user messages, preserving
  full wording, conditions, original dates and source IDs. Ambiguous excerpts,
  paraphrases and assistant claims cannot become operator quotations. Bound
  originals are validated directly, independent of recent discovery windows.

## Native observations

The 21:55 and 21:57 trials reached project prose but remained self-referential.
The 22:06 trial opened a meaningful original mail thread after the attention
repair; its project recommendation still asked Kevin to evaluate the next brief.
The 22:14 trial exhausted its existing step ceiling through repeated reads.
The 22:19 trial completed in 19 seconds with seven successful calls after the
bounded-investigation clarification, but copied earlier advice and recommended
a mechanism already present. These are failed content baselines, retained as
evidence rather than accepted as success. Exact private output and source receipts
remain in the local app database and the private handoff directory.

Native restart held conversation-message and skill-run counts unchanged at 328
and 82. The original completion date and Voice idle were observed. The corrected
collapsed preview was inspected in the actual app; it removed the duplicate
expanded block and misleading update-unavailable label. Existing history remains.
Playback states do not establish independent listening or voice-quality acceptance.

## Verification to this point

- Metadata and delimiter regressions failed before repair; nine tool tests passed.
- Attention projection regression failed before repair; focused situations suite
  passed 13 tests with one ignored, including query-only and forgetting boundaries.
- Real dashboard hook tests passed for reuse, explicit refresh and chat navigation.
- Preview browser regression failed before repair and then passed; TypeScript passed.
- Full Rust suite before the settlement-grounding addition: 977 passed, 41 ignored.
- Full visual regression: 20 of 21 scenario captures passed mechanical checks;
  Armory overflow remains the previously reproduced baseline failure. Functional
  harness and Organizer workflow checks passed. Native and focused preview
  screenshots were inspected separately from mechanical assertions.
- Independent review found and prompted repairs for delimiter handling, aged
  settlement bindings, ambiguous quotes and binding loss in prompt context.

Grounding tests and the next actual content trial are recorded in the current
handoff when complete. No mail writes, paid fallback, OAuth publishing changes,
hosting, installation, release or commits occurred.
