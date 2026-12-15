# Olympus model routing

Approved architecture, implemented 2026-09-08. The Olympus identity, project truth, local conversation, curated memory, voice answer contract and execution approval gates remain shared.

## Spending authorization

The backend rejects paid API reasoning and realtime voice/transcription before credentials or transport. Configured API models are not spending approval. ElevenLabs retains its separate included-character/no-overage check. Subscription adapters require account-bound confirmation and runtime isolation checks; see `SUBSCRIPTION-CONVERSATION.md`.

## Subscription conversation

The chat model picker can request Sol 6.1 or Astra 6.3 on the Codex subscription. Older saved Codex choices without a model field preserve Sol. An unrecognized choice is not restored. The picker changes chat replies only. See [subscription conversation](SUBSCRIPTION-CONVERSATION.md) for model checks, account confirmation and fallback policy.

## Explicit task engines

`commands/execution.rs` dispatches structured work to the selected `codex`,
`claude-code` or `ollama` adapter. It records the actual model and failure without
switching providers. Subscription conversation selection is explicit and remembered;
each turn still rechecks eligibility, and paid API selection is never restored.
Investigative brief settings persist independently: `briefing.provider.v1` chooses
the engine; `briefing.workflow.v1` selects investigative, legacy or shadow behavior.
The Olympians (`harness`) workflow uses Claude subscription tools and its separate
`briefing.claude-model.v1` choice: Opus 5.5 by default or explicit Sonnet 5.5.
Invalid choices are refused, and the actual model is recorded. This does not
change chat's model, other skills, or the engine stored for other brief workflows.
Email extraction uses the Preferences choice `email.analysis.provider.v1`
(Claude subscription, Codex subscription or local model; since 0.82.0), and
`OLYMPUS_EMAIL_ANALYSIS_PROVIDER` only until a choice is made. Local briefing can use
`OLYMPUS_BRIEF_MODEL` independently of the email provider; local extraction requires
an eligible local email configuration. Local models must already be installed and
must not be cloud-backed tags. The following catalog describes retained model IDs,
not permission to invoke a paid API.

| Selected task engine | Briefing and memory reasoning | Email extraction |
|---|---|---|
| Codex subscription | `gpt-6.1-sol` | Same model when explicitly configured |
| Claude subscription | `claude-opus-5-5` | `claude-sonnet-5-5` |
| Local | Installed briefing or memory model override | Installed email model |

Memory uses `chatMemory.provider.v1` and an optional `OLYMPUS_MEMORY_MODEL`
override. It can inherit the local briefing model. Changing one task's provider
does not change the others. Model request records are the authority for which
model actually completed a particular job.

## Retained API catalog

`src-tauri/src/commands/models.rs` is the production model-ID catalog for reasoning, realtime speech, transcription and delegation:

| Capability | Provider / model | Effort | Max output tokens |
|---|---|---|---|
| PRIMARY | OpenAI gpt-6-sol | medium | 8,000 |
| DEEP_REASONING | OpenAI gpt-6-astra | high | 32,000 |
| CLAUDE_COMPARISON | Anthropic claude-opus-5 | medium | 64,000 |
| Realtime speech | OpenAI gpt-realtime-2.1 | n/a | n/a |
| Transcription | OpenAI gpt-4o-mini-transcribe | n/a | n/a |
| Delegated code execution | Claude Code sonnet | existing driver | n/a |

Optional ElevenLabs spoken replies are outside this catalog. The operator chooses the voice and model ID in Voice settings (default `eleven_v4`, in `src/services/voicePreferences.ts`), and `elevenlabs.rs` records each synthesis in `model_requests` with capability `TTS`. See `ELEVENLABS-VOICE.md`.

The output budget is per route (`Route::max_output_tokens`) because it caps reasoning and answer together on both providers: a shared 8,000 left high-effort Astra requests ending `incomplete`. The Claude budget covers adaptive thinking plus text and is streamed.

The model picker is closed by default and opens only from its composer button. It uses a body-level, viewport-bounded overlay. The backend catalog supplies names, purposes, provider labels, the default capability, and availability (provider configuration, not a live health or credit check). Next answer selects a single request, then resets to the catalog default, including on failure. This chat retains its selected capability in SQLite settings until the chat changes: New chat, Temporary chat or opening another chat returns to the default (since 2026-10-13, when chats became separate). Scope applies to typed and voice reasoning turns, not agent workflows. Unavailable selections block dispatch without substitution. The browser uses a labelled synthetic catalog; its choices are not persisted. Voice turns use the same selector and reasoning path. Completed message disclosures show the actual model identifier from the saved request receipt, or visibly say requested/unconfirmed; current catalog labels never rewrite historical attribution. No automatic cross-provider retry or recursive escalation exists. The existing Anthropic-specific fallback metadata remains scoped to explicit comparison.

The GPT-6 migration changes the shared PRIMARY route from GPT-5.6 Sol to GPT-6 Sol, preserving medium effort. Communication Intelligence v3, situation discovery/briefings and on-demand reply drafts also resolve PRIMARY. Astra remains explicit Deep Analysis at high effort. Speech, transcription and Claude Code use their separate routes. No prompt or execution-authority changes accompany this model update.

## Local task devices

Local extraction, briefing, and memory use `OLYMPUS_EMAIL_DEVICE`,
`OLYMPUS_BRIEF_DEVICE`, and `OLYMPUS_MEMORY_DEVICE` respectively. An unset
per-task value falls back to `OLYMPUS_LOCAL_DEVICE`, then `auto`. Only `auto`
(Ollama scheduling) and `cpu` (zero GPU layers) are accepted. Empty or unknown
explicit values fail before inference; they do not fall back. Device overrides
do not carry across tasks, even when tasks share a model.

For example, `OLYMPUS_LOCAL_DEVICE=cpu` with `OLYMPUS_EMAIL_DEVICE=auto` leaves
briefing and memory on CPU while allowing Ollama to schedule extraction. `auto`
is a scheduling request, not proof of GPU residency; verify the loaded runner
when qualifying performance. Olympus does not download models or change this
configuration automatically. CPU requests retain a 300-second deadline;
automatic scheduling retains the 120-second deadline.

## API boundary

`assistant.rs` builds the existing identity, bounded local history (at most 40 turns and 120,000 characters, newest kept), vault memory and project/research context.

Only handling rules and backend-owned facts go in the system prompt / Responses `instructions`: identity, durable vault notes and the Decision Log (cached), running-build facts, route and environment. Everything another party could have written — tracked project vision, latest commit and next action, the Project Command Board, the research library index (capped at 12,000 characters, newest entries first), selected research excerpts and Gmail evidence — is one user-role item wrapped in `<olympus_evidence>` tags, placed immediately before the operator's latest message and never persisted to history. Embedded copies of the tag are neutralised. The Anthropic messages array still opens on a user turn, and the cache breakpoint stays on the stable system block. `responses.rs` sends Responses requests with `store: false`, explicit effort and `reasoning.context: current_turn`; no provider-side conversation ID or reasoning history is persisted. The existing structured voice answer is requested using strict `text.format` JSON schema. Only existing navigation actions are parsed; this adds no execution tools.

The SSE decoder handles UTF-8 chunk boundaries, actual model metadata, text deltas, completion, refusal, incomplete output and transport interruption. Partial text has a truncation notice; partial structured voice JSON is rejected. Errors remain visible without silently changing providers.

The Anthropic stream follows the same rules: its decoder buffers bytes, an `error` event records its `error.type` as the request's error code, and a stream that ends without a `stop_reason` is interrupted rather than complete (text is kept with a truncation notice and the record is `incomplete`; no text is an error). A refused voice turn on either provider returns a minimal spoken answer carrying the notice, so the microphone session continues.

Neither adapter has a whole-request timeout. Each bounds the connection (15 s) and every silence between chunks (Responses 240 s for chat, 60 s for structured work; Anthropic 120 s), so a long, healthy stream is not cut off. Since 2026-10-07 the console turn as a whole has a four-minute limit and a Stop control (`send_assistant_message`, `cancel_assistant_message`); Stop drops the in-flight request, and provider work already accepted may still incur usage.

## Diagnostics and persistence

The selector reads engine preferences separately from chat history. An
unreadable API catalog clears the available routes and offers a retry. An
in-flight selection that completes after a chat change cannot choose the
paid route in the new chat. The user can select it there explicitly.

SQLite `model_requests` stores prompt-free request records: requested/actual model, provider, capability/purpose, effort, timestamp, total and first-token latency, status, reported usage, error code, escalation reason and fallback source when reported. Unknown actual models are labelled requested/unconfirmed. Requests interrupted by application restart are marked accordingly.

`conversation_model` binds a persisted assistant message to an existing backend request ID. The browser cannot fabricate the stored model metadata. Messages and project context retain their existing persistence paths. Preferences → Model diagnostics shows the latest 100 records. Clearing visible conversation removes message links but retains diagnostic records.

Realtime credential creation is recorded by Rust. Audio, previews and input transcription report bounded client telemetry, with model identity explicitly unconfirmed and client-reported purpose labels. Token usage is stored only when supplied by the API; terminal audio event ordering can leave usage unavailable. No per-request dollar estimate is fabricated. Diagnostics are local and may grow over time; no retention policy is introduced here.

## GPT-6 migration verification — 2026-09-23

Source baseline: 0.18.0, commit `cb25daf`, Olympus Memory Worktree. The installed executable also reports 0.18.0; binary/source equivalence was not established.

- Frontend production build passed, with output outside OneDrive. Existing buffer externalization, eval and bundle-size warnings remain.
- Rust regression suite: 317 passed, zero failed, two paid tests ignored in the offline suite. This includes a new regression for nested streaming provider error codes.
- The pre-migration `live_olympus_behavior` baseline failed on its first request. After migration, `live_openai_routes` also failed on its first GPT-6 Sol text request, so its Astra and structured voice checks did not run.
- A minimal synthetic diagnostic received HTTP 200 followed by a streaming `error` and `response.failed`, identifying `credit_balance_exhausted`. No successful model completion, quality comparison, latency comparison, or cost comparison is claimed. The adapter now retains nested `error.code` instead of reporting only `response_failed`.
- No installed-app update, version bump, database migration or production-data API evaluation was performed. Changes remain a release candidate pending live acceptance.

Decision, recorded 2026-09-28: the operator authorized packaging and installing 0.19.0 on September 24, 2026 with GPT-6 Sol as PRIMARY, without the live acceptance described next (the 0.19.0 release record in Git history: no paid acceptance run). The acceptance below is still open and is now post-release evidence, not a gate. The 2026-09-28 per-route output budgets (Astra 32,000) have not been exercised live either.

After restoring API credits, run `cargo test --lib --manifest-path src-tauri/Cargo.toml live_openai_routes -- --ignored --nocapture` and the same command with `live_olympus_behavior`. Complete synthetic communications assessment/briefing/draft checks and desktop acceptance for provenance after restart and one-request Deep Analysis reset. Compare against the previous model using the baseline revision in isolation. Releases through 0.30.0 have shipped without it; `RELEASES.md` still lists live-provider acceptance as pending. Rollback is the prior installer or reverting the PRIMARY catalog change; historical model provenance must remain intact.

## Historical verification — 0.9.0

- Production TypeScript/Vite build; 211 Rust tests passed, two paid tests ignored by default.
- Both paid suites were run separately: three live adapter checks (Sol, Astra, Sol structured voice), and five shared Olympus prompt scenarios with synthetic project/research data (role, attention/next move, source citation, allowed navigation, voice continuity).
- Local HTTP 401 test confirms no provider switch. Streaming/refusal/truncation, route closure, backend provenance and existing authorization regressions pass.
- The automated console fixture in the in-app browser did not pass its initial focus/open-transcript check; it is not counted as passing. Native desktop checks are recorded separately.
- 55 frontend voice protocol checks and model selector/diagnostics browser fixture passed. Physical microphone and listening quality still require operator acceptance.

## Future changes

Update the backend catalog, route tests and this table together. Verify current official model/API documentation and live account access before changing IDs or effort. Do not reuse Anthropic request options in Responses. Do not put model IDs in UI components or permit arbitrary frontend model names.

Official references: [GPT-6 migration](https://developers.openai.com/api/docs/guides/latest-model#migration-quickstart), [Sol](https://developers.openai.com/api/docs/models/gpt-6-sol), [Astra](https://developers.openai.com/api/docs/models/gpt-6-astra), [Responses migration](https://developers.openai.com/api/docs/guides/migrate-to-responses), [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).
