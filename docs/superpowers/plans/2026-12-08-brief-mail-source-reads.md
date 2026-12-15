# Brief mail source reads implementation plan

> **For agentic workers:** Use superpowers:executing-plans inline. Kevin explicitly authorized continued refinement and resumed it after usage reset. Keep the work isolated and uncommitted.

**Goal:** Prevent a brief from presenting a cited mail discovery lead as though the original thread was read.

**Architecture:** Track successful mail reads from paired native tool-use/result frames. Validate opening-brief mail citations before acceptance and preserve receipts through its existing single retry. Keep other skill behavior and the general seen-reference diagnostic unchanged.

**Tech stack:** Existing Rust, serde_json and Claude subscription stream. No new provider, dependency, database schema, permission or inference stage.

## Evidence and design

Native run 915f4fa6 cited an unopened mail-attention lead as a factual item. Its coverage admitted that the original was not opened. Current `references_seen` includes requests, searches and activity pointers; it does not establish a successful original read. The prompt already requires original-thread reading.

More prompt wording has not reliably enforced this distinction. A separate verifier adds inference and has not reliably fixed semantic errors in prior comparisons. The chosen repair is a small source-access invariant within the existing acceptance/retry flow.

Pair read results with their tool-use IDs and requested thread IDs. An error, missing result, empty result, mismatched thread or unrelated result cannot count as a successful body read. Search/activity results remain leads. A cited original must identify a successfully read thread; an identifiable mail lead in an item must not stand without that original. Generic current metadata from recent_activity remains usable. Do not infer claim truth, complete thread coverage or semantic relevance from a successful read. Vague metadata citations remain a known limit; do not add keyword-based factual inference.

## Work

- [ ] Add focused source-receipt tests in `src-tauri/src/commands/brief_mail_sources.rs`: paired success, failed/empty/mismatched/unpaired results, string/array text envelopes, discovery-only references, exact identifier boundaries and mixed metadata.
- [ ] Implement the bounded in-memory receipt collector and validation. Keep unrelated input text inert. Observe actual allowed tool frames only.
- [ ] Add receipts to `Turn` in `skill_runner.rs`, collect them during the native run, merge across retries and validate both first and revised opening briefs. Test retained successful reads and refusal when a failed read is reused as support.
- [ ] Update source requirements in the existing brief schema/prompt and feature docs without adding a new model stage.
- [ ] Run focused and full regressions, independent code review, ordinary native build and actual source-backed brief. Inspect the result and receipts; publication mechanics do not establish useful judgment.
- [ ] Record actual results and limitations in the handoff and shared memory.

## Boundaries

No mail writes, publishing changes, commits, installation, hosting or spending. Preserve existing memory permissions, original-source scope, pagination, retry cap, source uncertainty and operator corrections. Failed acceptance must not silently drop written support while leaving unsupported speech intact.
