# Dated standing guidance implementation plan

> **For agentic workers:** Use superpowers:executing-plans inline. Kevin authorized autonomous overnight brief refinement; keep changes uncommitted.

**Goal:** Preserve the chronology of approved skill guidance so the model can reconcile it with newer scoped operator corrections.

**Evidence:** Native UI run 71a8ba10 cited an older balance threshold despite newer balance-detail feedback. `standing_guidance` selects title/detail but drops `decided_at`; the prompt describes guidance as mandatory without explaining its relationship to newer operator statements. This is an input-provenance defect, not proof that dates alone will fix interpretation.

**Design:** Keep accepted-only selection, skill scope, ordering and text bounds. Include a validated acceptance timestamp beside each instruction; malformed/missing dates remain unknown, not proposal creation dates. Do not rewrite proposal rows. Clarify newer explicit operator corrections govern their own matter; retain unrelated standing guidance and conditions. No automatic semantic conflict classifier or new inference stage.

- [x] Add a regression in `expectations.rs` for acceptance timestamps, unknown dates, unchanged instruction content and accepted-only scope. Observe its failure.
- [x] Include the date in standing guidance and update the runner's precedence explanation.
- [x] Run focused expectations and runner checks; update `docs/VISION-REVIEW.md`.
- [x] Build and inspect ordinary native output with the dates present. Treat source-provenance checks and semantic quality as separate evidence.

Native e6680c11 used the ordinary request and current synced mail through the development entry point. The prompt contained approval dates; the resulting brief explicitly respected newer balance-detail feedback. Other content faults remain. This verifies provenance and one scoped behavior, not overall brief quality or UI delivery.

Final review found an important boundary regression: putting the date before the existing 1000-character truncation could remove a trailing instruction condition. A regression reproduced it. The repair bounds instruction text before adding separately bounded date metadata. Final suite passed: 1003 tests, 42 ignored (28.77 seconds). This boundary repair is not yet in the running executable; rebuild with the next bounded experiment. No rulings or deferred minors.

**Boundaries:** No schema migration, extra provider calls per run, mailbox writes, spending, releases or retrospective edits to user-approved instructions. Realtime responsiveness remains deferred.
