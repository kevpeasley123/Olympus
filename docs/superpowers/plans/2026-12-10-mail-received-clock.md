# Explicit mail received clock

Native briefs repeatedly call December 9, 2026 Tuesday. Original thread reads
expose internalDate in epoch milliseconds, leaving the model to calculate a
weekday. Add an additive receivedClock projection with RFC3339 UTC/local dates
and computed weekday names. State that it describes provider receipt time, not
events or deadlines in the body. Keep original timestamps and bodies unchanged;
invalid/out-of-range timestamps yield null, not a fabricated time.

The tool-level regression must fail for missing clock data, then pass with the
original timestamp preserved by local conversion. Add a fixed Wednesday check
and invalid-time test. Run tool tests and build, inspect real mail output, then
run one ordinary native brief. Date correctness is the narrow hypothesis;
successful metadata does not establish reliable editorial judgment.

## Observed result

The regression failed for absent weekday data, then the tool suite passed.
Native output for the actual sign-in source shows Wednesday locally and Thursday
in UTC, with exact timestamp preservation. Full Rust regression: 1012 passed,
42 ignored. Native run 39862a57 did not repeat the wrong weekday but did not name
one either, so model improvement remains unproven. Content still recaps testing
and recommends checking work already tested. Keep precise metadata without
claiming editorial success. Reconcile current project state before another run.
