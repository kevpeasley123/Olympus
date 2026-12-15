# Reliable morning brief

## Approved outcome

Kevin selected a thoughtful, conversational morning brief on December 7 and approved proceeding. It must combine email with relevant, attributed context from Olympus and shared Codex/Claude notes; retain corrections; and feel responsive and dependable. After initially requesting phone delivery while the PC sleeps, he deferred that work: “i'd rather focus on the content of the brief first. otherwise let's proceed”. Content quality in the existing desktop workflow is the active milestone.

## Approaches

The options presented were wording-only polish, one complete morning experience on the existing foundation, and a broad engine redesign first. Kevin chose the complete experience. Preserve the current provider-owned agent loop, Olympus read-only tools and approval boundaries; improve and test the actual path before replacing it.

## First implementation slice

1. Make clear spoken-output defects reject publication after the existing single retry. Keep exact source details in written items. Do not silently edit substantive model claims or retry indefinitely. A previous brief remains explicitly dated; a failed new brief is never presented as current success.
2. Supply relevant shared planning context to the existing Olympians brief through the existing indexed memory reader and its correction/source-revision checks. Treat it as attributed evidence, not instructions or execution authority. Respect memory-off. Revalidate selected context before accepting a completed brief. This is a bridge from saved notes, not a collector of private chats.
3. Fix reproduced chat-selection races and avoid preference writes triggered by unrelated conversation updates. Preserve temporary-chat and in-flight reply ownership. This slice does not promise model first-token latency or unrestricted switching during a live reply.
4. Investigate Gmail recovery from safe health receipts. Preserve the existing automatic retry/cursor recovery unless a regression is reproduced. Correct setup guidance that recommends seven-day Testing grants for a durable personal connection. Do not change OAuth configuration, scopes or credentials in this slice.

These are the bounded local foundations, not proof of semantic quality. The next content pass uses historical observations and synthetic editorial examples, refines the existing instructions and then qualifies actual brief relevance. No visual redesign, dependency upgrade, schema rewrite, release or installation belongs in this slice.

## Deferred delivery boundary

The later delivery slice needs an always-available worker, durable idempotent jobs, email/context access independent of the sleeping PC, a private mobile view/notification route, and a shared correction path back to Olympus. Synchronize only selected attributed memory; local file paths and provider credentials are not portable identities. Keep a run's source revisions, delivery receipt, current/failed state and bounded attempt budget.

Kevin had selected a private hosted service, then deferred phone delivery to focus on content. [Private morning delivery](2026-12-07-private-morning-delivery.md) remains a future proposal, not active implementation work. Existing desktop CLI sign-in does not establish cloud availability or authorization. No external service is activated by this design.

## Acceptance

- Native regression tests reject disallowed spoken strings and a still-invalid final brief, while preserving ordinary language and meaningful amounts/times.
- Synthetic indexed-vault tests retrieve an attributed external handoff and reject changed/deleted/corrected context. Disabled memory contributes none.
- Deliberately delayed chat loads prove the latest selection wins, including stale errors and starting a new/temporary chat during a read.
- A focused frontend test shows conversation-only updates do not write preferences; actual preference changes still persist.
- Full offline native tests, TypeScript/build checks, relevant browser scenarios and the repository visual regression establish development evidence only.
- Real brief relevance, actual audio and native startup/interaction latency need separately recorded dev-app acceptance; never claim they follow from unit tests.
- Active milestone acceptance is a useful desktop brief whose prioritization, evidence, coverage limits and natural delivery hold up on real inputs, with a correction reflected in a subsequent brief. Phone delivery is deferred and no longer a completion requirement for this milestone. Editorial examples are evaluation targets, not proof of engine behavior.

## Builder review decisions

- Hard publication checks are only spoken length, semantic version strings and high-confidence machine identifiers/URLs. Approximate settled-topic/repetition checks remain advisory because new evidence may legitimately reopen a matter.
- Injected planning context is preference evidence. A factual claim in a written item still needs a real tool read; do not invent a tool call to cite injected context. Log source identities/revisions separately.
- The new automatic preference context is omitted when memory use is disabled, and a mid-run disable invalidates a context-bearing result. This does not claim to repair all pre-existing vault-tool memory/privacy behavior.
- Existing indexed correction checks are eventually consistent. Direct edits/deletions are rechecked; a newly created correction is recognized after indexing. Record this limitation and test actual indexing rather than claiming an atomic cross-process correction barrier.

## Authority

Kevin's instruction to proceed authorizes reversible implementation and verification. No commits, pushes, merges, installation, mailbox writes, OAuth changes, new paid service or live inference spend without its applicable explicit authorization. Memory contributions follow the shared compare-and-write protocol. Preserve existing checkout changes.
