# Private morning delivery

**Deferred by Kevin:** After reviewing this proposal, Kevin said phone delivery may be too ambitious for now and asked to focus on brief content first. This document retains the optional future design; it is not the active milestone or next implementation step.

## Status and outcome

Kevin chose “On my phone too, even while my PC is asleep” and “Design around a private hosted service” on December 7. This authorizes design, not service activation, new spending, uploading private notes, or changing account permissions. No hosted component is deployed by this work.

The first complete outcome is a thoughtful brief ready on the phone at the chosen morning time, with natural spoken delivery, readable supporting detail and a conversation that retains Kevin's corrections. The desktop and phone must show the same brief and correction state. Morning time and phone platform remain setup inputs, not inferred commitments.

## Recommended architecture

Use a small private Cloudflare Worker with D1 for job state, approved context, briefs, correction records and notification receipts. Serve a lightweight authenticated mobile web app from the same service. Keep the 3D desktop as another client. This is a proposed implementation choice, not a claim that infrastructure exists.

Use the engine's native hosted execution rather than building another reasoning loop. First qualify Claude Code's subscription-backed scheduled tasks with a deliberately restricted Olympus MCP connector. Keep an execution adapter boundary for other engines. The current desktop skill runner only supports Claude Code; taking over development with Codex did not change that.

Anthropic documents hosted scheduled tasks, account connectors and subscription usage. Its experimental fire API returns a session ID and URL, not the completed brief. Therefore the design requires an authenticated Olympus MCP submission tool; do not invent a result-fetch API or scrape the account UI. Account entitlement, connector compatibility and unattended completion must be proven before selecting this adapter for production. [Scheduled tasks](https://code.claude.com/docs/en/routines), [fire API](https://platform.claude.com/docs/en/api/claude-code/routines-fire).

## Run and delivery contract

1. A scheduler atomically creates one delivery slot per operator, local date and schedule slot. Store workflow/engine revisions on attempts, not in the publication uniqueness key: a same-day deployment must not send a second morning notification. Store the timezone explicitly as America/Phoenix. The time is configurable and has not been chosen.
2. Before inference, collect fresh mail through a read-only connector and load selected context with source revisions, explicit corrections and synchronization timestamps. Olympus must observe trustworthy mail-read receipts independently of the model's answer, through an Olympus-mediated adapter or a verifiable provider receipt. A model's assertion that it read a message is insufficient. A sleeping PC cannot provide newly edited local notes; disclose a material context gap without presenting stale data as current.
3. Trigger the selected native engine. It must claim the pending job before doing work and receive only that job's allowed tools. No mail sending, repository writes or arbitrary account connectors. Disable usage-credit overage; on exhausted subscription or uncertain billing mode, stop with a clear availability state. Do not substitute a paid API.
4. The engine reads evidence and submits structured spoken text, written items and source references. Olympus validates actual evidence receipts, current context revisions, output format and attempt cap outside the model. One bounded rewrite; a failed check never publishes a supposedly successful brief.
5. Commit a validated result and a notification outbox entry together. Push says only “Your morning brief is ready” by default. Open the authenticated brief to see private content. Retry transient notification failures with backoff and a stable delivery ID. Push acceptance is not proof Kevin saw it.
6. The phone opens the already prepared brief immediately; reasoning continues independently for follow-up questions. Keep the last brief available with its date during an outage. Cached views must not be labelled current success.

The fire API has no idempotency key: a successful retry creates another session. Do not blindly retry an ambiguous trigger timeout. Mark it uncertain and reconcile a claimed job/session before retrying. Job claims, submission validation and the notification outbox prevent duplicate publication even if duplicate execution occurs. [API idempotency](https://platform.claude.com/docs/en/api/claude-code/routines-fire).

## Context, corrections and privacy

- Sign in as the single operator; no public brief URLs. Human sessions and engine connector credentials have separate scopes. Validate authentication before reading job state or evidence. Keep OAuth refresh material in server secrets, never browser storage or model prompts.
- Prefer a provider-managed read-only Gmail connector if it passes the necessary freshness and independently verifiable evidence tests. Direct attachment alone does not provide that proof. Otherwise design an Olympus-mediated server OAuth connection explicitly; do not copy a desktop refresh token into hosting. The connector choice is not settled by this document.
- Sync a reviewed selection of project and session records, identified by stable record ID and content revision. No wholesale vault upload, no automatic harvesting of Codex/Claude chats. Transfer explicit exclusion/deletion tombstones and linked corrections so old evidence cannot silently return.
- Store brief artifacts and minimal evidence receipts; proposed retention is 30 days. Keep preferences and corrections until superseded or deleted. Avoid retaining full mail bodies beyond a bounded run cache. Retention and exactly which records leave the PC must be reviewable before activation.
- A direct correction such as “that delivery arrived” is saved as attributed feedback and used in the next brief. Ambiguous preferences remain proposals. Do not turn a suggestion into a commitment or an execution approval. Show a short confirmation and allow undo.
- Sync corrections back to the vault with the existing compare-and-write protocol when the PC reconnects. Preserve concurrent versions and explicit provenance; never overwrite a shared project note from stale bytes.
- This is authenticated hosted processing, not end-to-end encryption: hosting and the chosen model provider process the selected data. Include this in the concrete activation review.

## Phone and voice

Use Web Push plus a mobile web app as the initial delivery route. Apple supports push for Home Screen web apps on iOS 16.4 or later; phone setup and notification permission require a user gesture. Qualify Android and Kevin's actual device before claiming delivery works. [Apple Web Push documentation](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers).

Start with a text brief that reads naturally and a Play control. Voice quality is a separate acceptance gate: desktop Kokoro availability does not establish phone audio while the PC sleeps. Evaluate phone-native speech first on the real device; if inadequate, propose a hosted voice option with its own cost and privacy implications. Do not silently add paid speech synthesis or autoplay private content.

## Cost envelope to review before setup

Cloudflare Workers has a free tier; Workers Paid starts at $5 USD/month and has usage charges beyond its allowances. D1 includes storage and operations in both tiers, with different limits. Recommend a free technical qualification followed by the $5 base plan only if its higher execution allowance is needed. This is an infrastructure estimate, not an all-inclusive cap. Configure product-specific spending/usage limits and app-level run caps before activation. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/).

Model runs consume the existing eligible subscription. A domain, voice service, connector fees, taxes or additional storage are not included in that estimate; none is selected or authorized here. If the subscription-hosted path cannot be qualified, return with a concrete alternative rather than enabling API billing.

## Build and proof sequence

1. Complete and review the local brief-quality, memory and navigation foundation.
2. Implement a local hosted-service prototype with fake mail/engine adapters: authenticated job lifecycle, duplicate/timeout handling, source revision checks, correction storage, private mobile view and notification outbox. No credentials or private uploads needed for these tests.
3. Prepare the exact activation package: account owner, hosting plan and limits, selected records, Gmail permissions, engine entitlement/overage setting, retention and notification/voice route. Obtain only the permissions not already given.
4. Qualify the real connector and native hosted engine with a bounded run requiring no interactive approval. Inspect the actual tool list: native scheduled tasks can include all account connectors by default and can pause for permission. Remove unrelated connectors and verify the necessary read/submission actions can finish unattended. Prove subscription accounting and result submission; deliberately test a failed run, revoked connection and stale context.
5. With the PC asleep, deliver a real morning brief to Kevin's phone. Have Kevin correct it conversationally, then prove the next brief uses the correction and desktop synchronization preserves it.

Completion requires that last real-device proof. Unit tests, a mock mobile screen and a successful scheduled trigger cannot substitute for it.
