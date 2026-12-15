# Brief content improvement plan

> **For agentic workers:** Use superpowers:executing-plans inline. Kevin's instruction to focus on content and otherwise proceed authorizes this bounded continuation. Keep changes uncommitted.

**Goal:** Improve what the existing desktop brief chooses, concludes and says; defer phone delivery and hosting.

**Architecture:** Keep the current skill, tools, output schema and bounded retry. Make its prose instructions maintainable in a Markdown prompt loaded at compile time. Evaluate against saved historical briefs and synthetic content cases, with a clear distinction between editorial examples and actual engine output.

**Tech Stack:** Existing Rust skill runner and Markdown. No dependencies, API changes, new model runner or infrastructure.

**Spec:** The content requirements and local acceptance in `docs/superpowers/specs/2026-12-07-morning-brief-design.md`, narrowed by Kevin's latest instruction.

## Constraints and review focus

- No current-news claims from historical November mail. Keep personal source text out of repository fixtures.
- Do not infer fresh mail coverage from the newest message date; a quiet inbox can be current. Reconnect only when connection evidence calls for it.
- Do not turn saved proposals, questions or dismissals into commitments or completed work.
- Separate personal relevance from generic importance. Preserve necessary amounts and useful names; never force a connection to a project.
- A partial investigation cannot support a global all-clear. Do not add brittle semantic keyword gates or claim a prompt proves reasoning quality.

## Work

- [x] Read the latest saved brief text and coverage read-only; identify concrete content failures without opening credentials or changing app state.
- [x] Refine and externalize only the opening-brief prompt. Preserve tools, schema, greeting, existing settled matters and bounded retry.
- [x] Add synthetic input/output editorial cases covering priority, quiet inbox, incomplete coverage, corrections, reopening with new evidence and conversational delivery. These are evaluation targets, not generated results.
- [x] Run native skill-runner/expectations regression tests and documentation checks; independently review the revised instruction and examples.
- [x] Update the handoff, active design and shared memory to make content the current milestone and phone delivery deferred.

## Acceptance boundary

This pass can prove prompt wiring, unchanged schema acceptance and grounded editorial choices. Actual engine judgment on fresh mail and audio remain separate runtime acceptance. No hosted prototype or phone work is included.

## Live-result repair — explicitly requested December 7

The first current-mail brief failed on broad all-clear wording, an unnecessary
order number, technical source narration and overstated shipment status. Its
style rewrite was silently discarded: validation checked only the rewrite's
new tool calls although its prompt carried the first answer from this same run.

- [x] Add a regression for a source-preserving rewrite with no repeated reads;
  keep uncalled citations removed and invented references unverified.
- [x] Preserve same-run tool/source receipts and counts across the rewrite;
  record rejection when a proposed revision cannot be accepted. Keep one retry.
- [x] Refine the prompt's investigate/check/speak sequence: item-scoped action
  conclusions, shipment evidence levels, human names, correction of previous
  unsupported claims and no technical narration. No private fixture text.
- [x] Run focused native tests, review the narrow changes, rebuild development,
  refresh sources and generate another real brief through Olympus. Compare its
  claims to the actual messages; iterate if the result still fails.
- [x] Record actual output, evidence, limits and Kevin's feedback in handoff and
  shared memory. Keep OAuth Testing unchanged and all work uncommitted.

Ruling: preserve evidence only for the editorial rewrite whose prompt includes
the accepted first answer. A fresh retry without that context cannot inherit it.
Ruling: keep semantic evaluation in the engine and live source review; broad
keyword bans cannot establish truth and could suppress useful uncertainty.

## Personal relevance refinement — Kevin's subsequent feedback

Kevin judged the repaired result a transaction recap. He requests meaningful
personal consequences, saved-context use and no repeated old updates. Recent
saved Olympus messages also settle two deliveries, reject detailed balance/payment
recitals and request thoughtful recommendations for moving projects forward.

- [x] Change prompt selection to require novelty/usefulness, personal context
  and practical consequence; consult an actual project note for a recommendation.
  Keep newer direct corrections above older settlement entries. No invented tasks.
- [ ] Rebuild and run the native brief again. Verify actual project/context reads,
  no settled delivery or financial-number recap, no unchanged previous update,
  and a useful, supported implication or explicitly proposed next step.
- [x] Save Kevin's feedback, actual result and evidence in handoff and shared memory.

Ruling: this is a prompt-only behavioral refinement within the approved brief
workflow, including an explicit opening-brief task after the supplied context. Live output/source comparison is its meaningful test; no new keyword
validator, model pipeline, schema or UI is needed to test the selection change.

Live iterations exposed a separate scope-erasing style check. The new regression
failed on the actual scoped sentence; removing ambiguous narration substrings
made all seven expectation tests pass. Personalization remains a live outcome
to establish, not something the prompt or unit tests certify.

Final live run at 21:45 Phoenix took 26 seconds and used 17 tool calls, including
saved-preference/goal searches. It delivered the standard scoped quiet sentence,
with no delivery or financial recap, and reached Played. The rerun task above
remains unchecked because useful project synthesis is not demonstrated. Written
coverage still overgeneralizes beyond the bounded source check. The quiet
sentence is a constrained fallback, not an authored personalized recommendation.
