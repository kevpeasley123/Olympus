# Compact brief instructions comparison

**Goal:** Test whether a concise statement of Kevin's accepted brief outcome
produces better native interpretation than accumulated editorial instructions.
**Spec:** ../specs/2026-12-07-morning-brief-design.md
**Architecture:** Change only opening-brief.md. Keep model, schema, task prompt,
tools, source checks, memory gates, write boundaries and turn/time limits intact.
**Tech stack:** Existing Rust runner with an included Markdown instruction file.

This is an authorized reversible experiment, not an architecture change or a
claim that instruction count caused the failures. Earlier simpler-answer trials
changed other workflow variables and did not improve quality. This comparison
keeps the native brief workflow fixed. Avoid more vault writes between samples.

- [x] Save current instructions and collect a current ordinary full baseline.
- [x] Replace repeated editorial guidance with concise purpose, evidence,
      continuity, speech and output instructions. Preserve substantive limits.
- [x] Run existing runner checks and build; generate the same full request.
- [x] Compare actual implications, uncertainty, operator chores, repetition and
      coverage. No manual polishing, prescribed topics or accepting test counts
      as evidence of judgment. Revert if there is no defensible improvement.
- [x] Record exact output and limitations; update the handoff. No commit.

The live baseline is the behavioral failing example. Prompt text assertions
would only mirror implementation and cannot establish better judgment.

## Result: reverted

Baseline be57e6a6 and compact candidate 4e0ecb55 used the same ordinary full
request and Opus model. The candidate did not improve interpretation: it added
Observed/Inference labels but still overstated shipment status, used a wrong
weekday and revived deferred-work suggestions. It had more tools and subjects,
not better judgment. No vault writes occurred between the paired requests;
live sync and nondeterministic model behavior still limit causal attribution.
The exact original instructions were restored. No new prompt change is retained.
The existing source-loss repair remains. Actual outputs stay in private evidence.
