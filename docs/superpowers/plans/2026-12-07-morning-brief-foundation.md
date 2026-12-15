# Morning Brief Foundation Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans for inline execution with a final independent review. User instruction to proceed covers implementation; do not add repeat approval gates. Do not commit without explicit approval.

**Goal:** Establish tested local foundations for the approved morning brief. Kevin has since deferred phone delivery to focus on content.

**Architecture:** Reuse the provider-owned tool loop, indexed memory and existing brief retry. Fix publication and UI lifecycle boundaries rather than introducing another runner. Preserve current data and APIs.

**Tech Stack:** Rust, Tauri, SQLite, React/TypeScript, existing esbuild/Playwright harnesses.

**Spec:** `docs/superpowers/specs/2026-12-07-morning-brief-design.md`

## Global Constraints

- No commits, pushes, merges, installation, mailbox writes, OAuth changes, new paid service or live inference spend without its applicable explicit authorization.
- Do not silently edit substantive model claims or retry indefinitely.
- Respect memory-off; temporary conversations remain excluded from persistence and memory.
- No visual redesign, dependency upgrade or schema rewrite.
- Phone delivery while the PC sleeps is deferred; content quality is the active milestone.

## Review Focus

- A failed rewrite must not publish the original defective brief: Task 1.
- A legitimate spoken amount/time must not be rejected as an identifier: Task 1.
- A later correction can invalidate a retrieved note without editing that note: Task 2.
- Disabling memory during a run must prevent publication with that context: Task 2.
- A stale failed chat load must not replace a newer selection or surface a stale error: Task 3.

### Task 1: Enforce final spoken quality

**Files:** `src-tauri/src/commands/skill_runner.rs`, `src-tauri/src/commands/expectations.rs`, `docs/BRIEFING-SYNTHESIS.md`.

**Interfaces:** `expectations::check_brief(&str, &[String]) -> Vec<CheckResult>` remains the checker; add a reusable final-brief validation function called on the real return path after checks are recorded. Preserve the one-retry budget.

- [x] Add failing native cases for a version/URL/UUID in spoken text, a valid amount/time, and a final brief still failing checks after the rewrite budget is spent.
- [x] Run `cargo test --offline --lib --manifest-path src-tauri/Cargo.toml spoken` and confirm the intended assertion failure.
- [x] Implement deterministic high-confidence identifier checks and final quality rejection. Do not broaden brittle semantic heuristics into hard gates without explicit test evidence.
- [x] Run focused skill-runner and expectations tests; retain existing valid fixtures or correct fixtures only when they violate the newly explicit contract.
- [x] Update the feature doc with actual publication behavior. Leave changes uncommitted.

### Task 2: Carry shared handoffs into the brief

**Files:** new `src-tauri/src/commands/briefing_preferences.rs`; `src-tauri/src/commands/mod.rs`; `src-tauri/src/commands/skill_runner.rs`; existing `briefing_vault_context.rs` tests; `docs/BRIEFING-SYNTHESIS.md`.

**Interfaces:** Reuse `memory::MemoryReader`, `memory::Query`, `briefing_vault_context::query/bindings/revalidate`. New `PreferenceContext` holds the query, packet and source bindings; capture only after a fallible read of the memory-use setting. It supplies labelled JSON evidence and validates it before return. Require canonical Olympus ownership and allowed evidence kinds; omit whole correction components with an ineligible member. Recheck permission before every provider attempt and under the publication lock. Relevant mail/project investigation continues through existing tools.

- [x] Add failing indexed-vault tests with an external handoff, excluded fixture, source edit, new correction and disabled memory.
- [x] Run focused native tests and confirm the new connection is absent/failing.
- [x] Implement the context adapter using the existing index; add it once to the opening-brief prompt, preserve it across the one retry, and revalidate before accepting output. Record a bounded evidence event containing source identities/revisions, not raw private text.
- [x] Keep injected preference evidence in a separate receipt. Do not add it to tool-read references or claim the model called a tool it did not call; factual items require a real read.
- [x] Run memory adapter and skill-runner suites. Document the fixed preference scope and limitations; do not claim general cross-chat synchronization.

### Task 3: Make chat navigation deterministic and reduce database work

**Files:** new `src/services/chatNavigation.ts`; `src/hooks/useDashboardData.ts`; `src/components/panels/ChatHistory.tsx`; new `scripts/test-chat-navigation.mjs` and `scripts/test-dashboard-navigation-browser.mjs`; `docs/CONVERSATIONS-AND-MEMORY.md`.

**Interfaces:** `createChatNavigation<T>()` owns a monotonically increasing selection generation; `open(load, apply, failed)` returns only the latest request's outcome, with `undefined` explicitly meaning superseded, and `invalidate()` abandons pending reads. Reselecting the current chat also invalidates a pending load. Hook keeps its existing busy checks and persistence ownership. Preference effect depends only on `settings`, `tools` and `hydrated`, not the entire dashboard state.

- [x] Test deferred loads finishing in reverse order, stale errors, invalidation on new/temporary chat, and successful/failing latest selections.
- [x] Run `node scripts/test-chat-navigation.mjs` and observe red.
- [x] Integrate the selection guard into the actual hook; invalidate on new chat and unmount. Keep errors from the active selection visible.
- [x] Add a hook/browser test for conversation-only changes causing no save_settings/save_tool_states calls and actual preference changes still saving.
- [x] Run focused frontend tests, TypeScript and production build; inspect the affected chat UI and run full visual regression.

### Task 4: Verify, document and leave a reviewable handoff

**Files:** `docs/GMAIL.md`, `docs/NEXT-SESSION.md`, `docs/reviews/2026-12-07-morning-brief-foundation.md`, this plan.

**Interfaces:** No new runtime API. Google OAuth policy is external evidence; local receipts establish only recorded past behavior.

- [x] Record safe Gmail health evidence and distinguish revoked grants from retryable outages/cursor expiry. Correct Testing-mode guidance using Google's token-expiration documentation; do not alter the Google project.
- [x] Run full offline Rust tests, frontend build, documentation consistency, relevant focused tests and visual regression. Investigate failures without weakening checks.
- [x] Obtain independent review of the actual working diff; resolve important findings with regression tests.
- [x] Rewrite NEXT-SESSION under 150 lines with current version, chosen outcome, exact evidence and the required phone-delivery slice. Do not claim installation or completed morning experience.
- [x] Record the user’s reliability requirements and phone-delivery decision in the vault using compare-and-write. No commit.

## Remaining milestone work

Continue with `docs/superpowers/plans/2026-12-07-brief-content.md`: improve and evaluate the existing desktop brief's judgment and presentation. Kevin deferred phone delivery after the foundation handoff; the private-hosting proposal remains inactive.
