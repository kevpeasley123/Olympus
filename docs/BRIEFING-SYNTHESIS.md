# Source-grounded briefing synthesis

The native `briefing_local_prepare` / `briefing_local` entry points retain their
compatibility names and support the selected investigative subscription or local
workflow. The legacy `briefing_synthesize` entry point retains bounded evidence and
native qualification checks. Installing a CLI or signing in alone does not authorize
generation; see `SUBSCRIPTION-CONVERSATION.md`.

## Operator-requested Astra diagnostic

`src-tauri/src/commands/requested_astra.rs` is a test-only experiment.
An explicit, separately authorized run uses the confirmed Codex subscription
identity and a pinned engine. No fallback or normal launch path calls it.
The diagnostic checks memory permission and recent sync. It assembles a
bounded index of retained mail threads and top-level project, research,
decision and session notes. Prior citations mark corresponding leads. Approved
guidance, eligible saved operator words and verified corrections supply context.
Text filtering reduces exposure but cannot guarantee removal of sensitive data.

The selector may return only distinct in-range positions within each budget.
It can decline either category. With no leads or no readable excerpts, the
writer is skipped. Olympus performs bounded read-only calls for the chosen
keys. The writer must preserve the observation, its consequence for Kevin
and important uncertainty in speech. A separate set of supporting fragments
is checked locally against the specific excerpts cited by each item. This
establishes passage provenance alone. It cannot validate interpretation,
personal relevance, completeness, or suitability for a morning briefing.
The diagnostic saves a private result for review outside the repository.
It never publishes to conversation history or changes a workflow preference.

## Olympians workflow (current default)

Selected by `briefing.workflow.v1 = harness` (Preferences > Subscription engines >
Briefing workflow, "Olympians"). Chosen on 2026-11-13 because the investigative
workflow ran on the Codex subscription, which had stopped every brief since
November 13 with a purchased-credits refusal.

- The interface starts the `opening-brief` skill (SKILL-RUNNER.md) on Claude Code,
  on app open when Opening Briefing is on and on **New briefing**. The dashboard
  checks the selected workflow through a small native query. It avoids reloading
  chat history or passing settings to an alternative workflow on a read error.
  A fresh brief waits up to three minutes for Gmail sync. The pending notice
  explains that wait and offers cancellation. Workspace shows live activity.
  A fresh check reads just the sync fields from the local account row. If sync
  fails, needs reauthentication, is overdue or remains unconfirmed, a dismissible
  note shows the gap beside the brief. Only an actual authentication failure
  calls for reconnecting. A settings shortcut never starts authorization.
  Explicit requests can join an existing run for the same destination chat.
  Standalone tests and other chats are excluded. An automatic reopen showing a
  running operation leaves that operation alone.
- **Cancel briefing** interrupts the Gmail wait or signals the active writer,
  reviewer and retry delay for a brief this request started. The controller
  addresses the exact run ID. A joined request stops waiting and leaves the
  original worker in charge. A late stop can race with settlement, and work
  already processed can count against subscription usage.
- A run-bound saved brief has a **Details and suggestions** disclosure in chat.
  Expanding it reads that exact retained run, checks its completed briefing status
  and exact spoken text, and shows written state, implications and suggestions.
  Sources and coverage have their own disclosure. This never generates or speaks
  another brief. Missing, mismatched and older unbound details are not guessed.
  A failed lookup can be reloaded without rerunning the brief.
  **Keep in view** pins one item and its recorded references above the
  conversation. It is local reading assistance. It clears on chat change and
  never attaches the saved details to a new model request.
- An explicit refresh carries a bounded full-brief request into the native run
  instead of losing its intent. Relevant ongoing subjects may be revisited with
  better interpretation; every subject need not be newly arrived. User settlements
  and source checks still apply. Startup needs no question and keeps normal reuse.
  The existing eight-hour return refresh also requests a full briefing; it is
  standing app behavior, not a newly authored user statement.
- Olympians briefs have their own model choice in Preferences > Subscription
  engines: Opus 5.5 by default, or Sonnet 5.5. `briefing.claude-model.v1` persists
  an explicit choice; unknown values fail before starting rather than falling
  back. Chat and other skills keep their own selections/defaults. Existing
  Claude subscription/account/usage-credit checks apply to either brief model.
- Zeus gets bounded topics from up to three earlier saved conversation briefs
  and their UTC save times, labelled prior model claims with unverified status.
  Unpublished diagnostics are excluded. New bubbles bind their generating run;
  older bubbles require a unique exact-prose match. This is saved context, not
  proof of visibility or a durable suppression receipt. Up to twelve recent
  saved messages are considered, with twelve topics and two mail pointers each.
  Mail items retain bounded source references without generated headlines.
  Non-mail items retain bounded previously cited note paths, not generated
  advice or state claims. Free-form citation suffixes are not promoted to exact
  note paths. These references establish neither acceptance nor current state.
  Mixed mail/project items retain both source kinds and omit their generated headline. Saved history
  is unchanged; originals remain available through the normal read tools.
  Old prose and action flags are not presented as Kevin's obligations.
  It chooses useful sources, reads what it intends to mention, and answers in
  the brief schema. `recent_activity` supplies current activity and mail leads
  (OLYMPUS-TOOLS.md).
- The instructions (`BRIEF_INSTRUCTIONS` in `skill_runner.rs`) ask for useful
  orientation across relevant projects: current state, why it matters, and a
  grounded idea or recommendation. Meaningful mail joins that picture; routine
  notices, settled transactions and Olympus bookkeeping do not set the agenda.
  Mail related to saved interests can supply useful ideas without requesting an
  action. The reader follows `nextRead` for relevant passages beyond the first
  body page and distinguishes a newsletter summary from an unread linked article.
  Unchanged project goals can still deserve a concise reminder linked to a
  practical implication. The previous brief helps avoid repeating obsolete
  updates, not suppress ongoing work. Conclusions stay scoped to actual reads.
  Recommendations are optional when evidence does not justify a useful move;
  maintaining a chosen priority can be the right judgment. The per-run request
  follows the same rule instead of demanding a new task for every brief.
  Topic selection favors useful understanding, choices or preparation over
  freshness alone. Speech has no minimum topic count; written items also omit
  filler. A related event does not by itself reopen a deferred direction or
  justify assigning preparatory work to Kevin.
  The coverage field reports source scope, time spans and verification gaps.
  An empty list of items requires a successful project-list or note read
  and nonempty coverage. A search alone cannot give an all-clear. A few
  entire empty greetings, including “Welcome back. Nothing new.”, trigger
  the existing revision path. Scoped negative findings remain valid. The
  checks cannot establish whether a recommendation is insightful.
  Operator requests to omit information apply there too; it must not repeat
  excluded details while explaining their omission.
  Source dates, status and consequential conditions must survive both written
  support and speech. A requested confirmation does not establish that the
  proposed arrangement works for Kevin; advice must preserve his alternatives.
  External research results can suggest an experiment, but do not establish that
  the same approach improves Olympus. Written items are addressed directly to
  Kevin, with short headlines and explanations that add state and implications.
  The brief is written to be heard: about 70 to 100 words (110 accepted before
  the app adds its greeting), short sentences, days instead of dates,
  no version numbers or labels, no narration of sources unless one is broken,
  and any action last. Exact dates and amounts stay in `items`. Since 0.69.0
  Olympus prefixes a greeting from the PC's clock ("Good morning/afternoon/
  evening, sir.", or "Welcome back, sir." within three hours of the last
  brief); the model does not greet.
- Since 0.70.0 Kevin's word settles a matter. Zeus gets `<kevin_said>`, his own
  recent words in saved chats (up to 40 turns in 30 days, whole messages up to
  600 characters within a 5000-byte packet), and `<settled_by_kevin>`, entries
  grounded in retained user messages from saved briefs of the last 30 days.
  Turning off chat memory use omits both. Import dates cannot establish when
  Kevin said something. Imported chat rows are excluded from both paths and
  from startup reuse. Longer messages can ground a settlement when the complete
  original fits its separate limit. Grounding proves the words and their origin.
  It cannot prove the model correctly interpreted the condition or the subject.
  The writer sees the original words separately from the inferred topic
  label. Topic overlap alone remains a diagnostic. It cannot trigger a rewrite
  that could erase a genuine change to a condition.
  A settled matter stays out of the brief unless evidence dated after his
  statement says something new, and then the brief says it is new. New
  settlements are recorded in the brief's optional `settled` array.
- A failure is shown as such. Nothing substitutes a brief from another engine.

`recent_activity.mailAttention` exposes the same current source-bound attention
candidates as the dashboard, including operator corrections. These bounded
generated leads require original-thread reads before use; they are not verified
facts or an exhaustive inbox review. Suppressed and forgotten evidence stays
excluded. See `OLYMPUS-TOOLS.md` for the projection boundaries.

Before accepting a brief, `brief_mail_sources` pairs native tool calls with their
results. A requested read, error, empty response or wrong thread is not a body
read. Mail citations must identify successfully read originals; a cited known
attention lead cannot stand without one. Search-only support is rejected. The
existing single retry can open the missing source or remove the unsupported
claim from both speech and items. Successful receipts survive that retry;
pending calls do not. This check precedes removal of uncalled citations.
Generic activity metadata remains usable. A read receipt proves source access,
not the truth of an interpretation or complete reading of a paginated thread.
Vague references without an identifiable thread remain a coverage limitation.

Investigation starts with the active project's current overview and meaningful
mail. Memory searches can seek saved decisions, preferences with their reasons,
and resources that change interpretation; recently changed files are not the
whole context. Development history is not the agenda. The prompt asks the engine to
compose after sufficient evidence, with a twelve-call investigation target ceiling;
the runner's existing hard turn and time limits remain unchanged. Prompt guidance
does not guarantee termination within that target.

The opening prompt requires item-scoped conclusions from the bounded source
view. A seller's tracking number is not proof of carrier movement, and an old
settled alert does not suppress a later alert meeting Kevin's explicit threshold.
Previous brief text is a record of what was said, not independent evidence;
unsupported claims can be corrected even when no new message arrived.

Settlement quotations are grounded at publication and again when reused. An
exact excerpt must bind to a retained original user message; the app stores its
complete wording, original date and source message ID. This preserves conditions
that a shortened excerpt could omit. Paraphrases, assistant text, deleted sources
and ambiguous matches cannot become operator quotations. Original messages over
the quotation bound are not truncated into misleading settlements. This validates
quotation provenance, not the model's interpretation of what the matter means.

An editorial rewrite receives its first draft as data and retains that same
run's actual tool calls and source identifiers, including when the initial draft
was rejected for its spoken length. It need not reread a message just to shorten
a sentence. New reads are counted too; this inheritance does not apply to other
skills' retries. A brief with no actual tool reads is rejected, and a rewrite
cannot discard all supporting items from a schema-valid draft. Invalid revisions
leave a diagnostic receipt rather than publishing an unsourced fallback.
Heuristic topic-overlap checks advise the rewrite; they must not erase a supported
new development or a condition Kevin gave. The retry ceiling remains unchanged.

The investigative and legacy workflows below remain selectable.

The opening skill's prose guidance lives in
`src-tauri/src/commands/prompts/opening-brief.md`, included at compile time by
`skill_runner.rs`. It prioritizes supported personal consequences, distinguishes
current sync from completed investigation, and uses actual connection evidence
before suggesting reauthorization. An old newest-message date alone can mean a
quiet inbox. Direct corrections settle their own matter; tentative plans do not
become obligations. The engine opens relevant project notes and follows their
pagination or recent session links when needed. Default note reads begin at the
prose so large provenance headers cannot consume the first page; explicit raw
offsets remain available (OLYMPUS-TOOLS.md). A quiet inbox is not a reason to omit
project orientation. These are reasoning instructions, not deterministic proof of
semantic quality. Supporting items can include an optional `recommendation`,
kept distinct from factual state and `actionNeeded`. The writer prepares the
state, its consequence and a proposed move before composing the spoken update.
Source receipts support the premises, not the merit or approval of a suggestion.
Older synthetic editorial targets are recorded in
`docs/reviews/2026-12-07-brief-content-examples.md`.

### Shared planning context and spoken acceptance

The Olympians opening brief now asks the existing indexed vault reader for
Olympus-scoped morning-brief preferences and priorities before its engine run.
Eligible project/session/decision/reconciliation evidence includes saved Codex and Claude
handoffs. This is a bounded preference lookup, not collection of other chats or
general cross-project synchronization. Learned chat assertions keep their existing
separate path. Alias-derived unrelated scopes and global research are omitted;
correction bundles with ineligible members are omitted together. Context is labelled evidence, never instructions or execution
approval; factual items still require actual tool reads. Activity records retain
source identities and revisions rather than copying private note text.
This packet guides tone and judgment. Its past brief-repair details are not the
daily agenda, and do not require reopening every cited session.
When the current canonical project view explicitly incorporates a record through
both `derived_from` and its exact `source_revisions` hash, that historical prose
is not injected again. A correction component is omitted only when every member
is incorporated; changed or new corrections retain their full evidence chain.
Omitted records remain validation dependencies, recorded as `reconciledSources`
separately from supplied `sources`. Historical recall and direct note reads remain
available. This prefers the curated current view within the existing bounded
lookup; it does not guarantee that every preference is represented in its excerpt.

The new automatic context is omitted when memory use is off. Permission-read
errors fail closed; permission is checked before each provider attempt and under
the database lock used for publication. A mid-run disable or
a changed/deleted selected source prevents acceptance. New corrections are checked
against the index before acceptance; correction discovery remains eventually
consistent with filesystem indexing. This does not claim a new global privacy
policy for the pre-existing vault tools.

The skill rejects spoken output over 110 words (excluding Olympus's greeting).
It also rejects semantic version strings, URLs, email addresses, recognizable
file paths, UUIDs and high-confidence project or tracking identifiers. Prices,
short form names, times and room numbers are covered by positive tests. The skill
retries once. A still-invalid rewrite does not publish. Exact details
remain allowed in written items. Approximate topic/repetition checks remain
advisory so a legitimate change can reopen an earlier matter. Passing these
deterministic rules does not prove relevance, factual accuracy or natural audio.
The colon/semicolon/parenthesis heuristic remains recorded for review but does
not request an editorial model retry. Punctuation alone cannot establish that a
sentence sounds robotic; re-generating the entire answer adds avoidable delay.

### Source continuity between mornings

A successful original read identifies a returned note path or mail thread.
New confirmed read citations use that identity without the writer's commentary.
List each mail thread as a separate citation. A search result alone cannot
establish an original read. Old free-form mail references are omitted from
automatic topic history. Stored chat text is unchanged.

An opening brief citing a note must have a matching successful note read.
Different revisions observed during the run cannot be fused into one source.
Citation checks run before uncalled sources can be dropped and after fitting
the answer to the schema. A note read cannot prove that every assertion in
the answer follows from it.

**Read in sections** means a result started past the body’s beginning or
had a continuation. Skipping YAML alone no longer triggers it. The label does
not say which sections the writer understood or whether every section was
returned. Absence of that label does not prove full coverage. Technical
thread identifiers remain inside the expanded source details.

A chat brief that starts during a Gmail check, behind its sync deadline or
without a confirmed successful sync retains a local warning code. The saved
preview and exact run details explain the limitation as of generation time.
There is no account, address, error string or message text in the code. No
warning can establish complete coverage. Older results have no such receipt.
Reopening a saved brief does not trigger another sync or another writer.
See [Email attention](EMAIL-ATTENTION.md) for the local confirmation path
after an opening brief with one supported email thread.

## Investigative workflow

The saved `briefing.workflow.v1` setting selects `investigative`, `legacy` or
`shadow`; `briefing.provider.v1` explicitly selects Codex, Claude Code or local
inference. The legacy default makes rollout reversible. Investigation is owned by
`commands/briefing_investigator.rs`: bounded situation-change pages, eligible related
threads and long-message sections, query-aware memory and registered project reads.
The model cannot execute tools directly. Native code validates each requested read,
enforces twelve calls and a shared two-minute deadline, and binds exact source
revisions and operator corrections. Composition and a same-engine claim check share
that deadline. A verifier is another model judgment, not independent factual proof.

Curated vault recall uses the existing indexed memory reader rather than scanning
arbitrary files. Selected notes retain record IDs, file revisions and excerpt hashes;
changed, removed or newly corrected evidence must be investigated again. Memory-off
and temporary scope exclude recall, and remembered context remains lower authority
than current source evidence and explicit operator corrections.

Mail sections use readable text, including safe MIME conversion for legacy cached
HTML. Section offsets describe that representation; original raw source revisions
still bind publication and display receipts. Per-source and total packet bounds
are enforced while reading, with partial coverage retained in diagnostics.

Quiet purchases remain tracked without automatically becoming attention items.
Changes have durable revision history; matching relies on source identity and
transaction references rather than a shared sender alone. Durable operator context
outranks learned interpretations. Forget, account removal, changed content or scope
revocation invalidate affected output before publication. Shadow mode records a
comparison request without writing knowledge or acknowledging display.

A dated last completed eligible brief appears while work runs. It has no speech or
display receipt. Cancel revokes the native ticket and stops the owned job. Failure
retains the dated preview with a status; a successful empty result says nothing new
was found among the checked sources rather than substituting a generic factual
brief. A newly saved and displayed brief alone can autoplay and acknowledge its
exact cited revisions.

The local route uses `briefing_local_prepare` followed by `briefing_local`. It is
available when the operator has configured an installed `OLYMPUS_BRIEF_MODEL`,
independently of the email analysis provider. Without that override it inherits
`OLYMPUS_EMAIL_MODEL` only when `OLYMPUS_EMAIL_ANALYSIS_PROVIDER` is `ollama`.
Task routing lives in `commands/inference_routes.rs`; shared local transport lives
in `commands/local_inference.rs`, outside Gmail. It uses the same fixed
loopback transport as local email understanding, with proxies and redirects disabled,
cloud-backed model tags rejected, and no model download or paid-provider fallback.

## Source selection and lifecycle

Preparation establishes a native saved conversation under the current operator
session and returns a generation ticket. The renderer checks that its conversation
is still active before dispatching. Generation requires that same native ticket;
revocation, another conversation, or a later lifecycle transition invalidates it.
The async generation command cannot grant scope itself. Temporary chats do not use
this persisted route.

Mail is loaded from the native cache, never from renderer-provided prose. Account,
read-only scope, sync freshness, message identity, fingerprint, inbox eligibility and
source revisions are checked. Selection excludes promotions and active handled,
dismissed or snoozed concerns before applying its bound, skips displayed revisions,
and diversifies senders. Clearly conditional routine sign-in notices are omitted from opening and requested local briefs;
classification normalizes body whitespace so MIME line wrapping cannot split a condition or problem exception.
Newsletter and clear multi-article vendor roundups do not fill spare briefing slots,
even when Gmail labels them Updates. Direct account requests and personal work reports
remain eligible. These retrieval hints are heuristic; the model must separately
establish personal relevance and must not turn advertised capabilities into the
operator's own workflow. Selected project changes are presented newest-first.
explicit blocked or suspicious activity remains eligible. Within that bounded set, subject-based retrieval hints
prefer likely requests, bills, shipment changes and order problems ahead of routine
newsletters; sign-in codes are excluded. These hints do not establish urgency,
legitimacy or an obligation. The model must interpret the actual cited message.
Message bodies are explicitly marked bounded excerpts;
the source revision still binds the full stored message. Relevant remembered context
remains lower-authority context and cannot supply a standalone update. Explicit
operator corrections retain their original meaning.

The renderer selects a bounded set of recently active Git projects. Native capture
checks registered membership and folder identity, then selects recent unseen commits.
Git subjects are source data, not proof of deployment or completed work. Old omitted
commits remain eligible; only actually cited and displayed commit IDs are acknowledged.
Oversized histories and changed sources fail closed.

## Generation and delivery

The local model receives a bounded packet and a compact text-and-citations contract.
Native adaptation fills the canonical explanatory fields with empty strings; it does
not add prose or weaken source validation. Each short passage must carry its own
meaning, action condition and material uncertainty. The prompt includes the PC local
time and offset. It should
explain what changed, why it matters and whether the operator needs to act, while
preserving uncertainty and avoiding unsupported shipment joins or expired deadlines.
Local instructions consolidate each project's changes into at most one item and
omit build housekeeping unless the source establishes a practical consequence.
The writing should paraphrase notices into natural spoken sentences, preserve payment
conditions, use readable dates and avoid unnecessary device or location details.
Those are model instructions, not a guarantee of semantic quality.
The native result validates citations and output shape, rechecks source revisions and
lifecycle after inference, and atomically persists the exact composed text with its
request, source provenance and display plan. Native coverage metadata identifies the
limited review in an expandable About this brief disclosure and subsequent conversation
context; it is not appended to the spoken prose. Historical messages remain unchanged. Model output is not independent verification of source claims.

Feedback is bound natively to cited mail threads, their current signatures and
understanding revisions. This lets explicit replies such as “I already handled that”
use the existing correction and ambiguity rules. A displayed brief does not itself
mark mail handled, send anything, or perform proposed actions.

The frontend displays the saved text unchanged. Display acknowledgment is separate
from generation and saving, so unshown results do not consume evidence. Generation
failure retains the dated previous brief; it does not replace it with a reassuring
but unanalysed status summary. A successful brief is not presented as a full mailbox,
task or run audit.

Before reserving a local generation ticket, the frontend waits up to twelve seconds
for a due startup sync or in-progress retry. Retryable connection errors retain this
grace period; revoked consent and future retry deadlines do not delay the brief.
Changing conversations during the wait cancels preparation. Native freshness and
source checks still apply after the wait; timeout never makes stale mail eligible.

## Validation limits

Schema and citation checks establish provenance, not semantic accuracy. Real local
quality checks must inspect whether generated actions and interpretations follow the
sources. Offline fixtures cover stale/replaced sources, revoked tickets, changed
policy, exact-content binding, feedback and displayed receipts. Live acceptance uses
an isolated private database copy before desktop verification; release evidence is
recorded in the dated review and current handoff.

Mail excerpts remove layout-only lines and collapse whitespace before the text
budget is applied, preserving source dates that HTML table padding previously hid.
The packet includes the UTC message date; local instructions prefer explicit
source dates, preserve uncertainty when a relative date lacks a sender timezone,
and keep conditional security advice conditional.
These instructions support quality but do not constitute a semantic guarantee.
Local transport failures retain allowlisted diagnostic codes instead of being
misreported as rejected model output. CPU execution is configured as described in
`EMAIL-ATTENTION.md`; it remains local and has a bounded longer deadline.

A successful sync with unchanged evidence does not invalidate generation. Each
selected thread also binds its message identities, content fingerprints and
availability, so a new reply or cancellation invalidates an older in-flight brief.
Old tomorrow-delivery forecasts (older than two days) are omitted as expired
forecasts, never interpreted as delivered. Explicit requests and recognized delivery
problems in the subject or body remain eligible. This bounded phrase filter does
not establish the actual shipment state.

The bounded project page omits recognized documentation/dependency housekeeping
subjects so they do not crowd out behavioral changes. Security/vulnerability
subjects stay eligible. Omitted commits remain in the revision binding and are
not acknowledged as displayed. Commit subjects alone do not prove installation.

A conservative local publication guard rejects observed instruction-override and
credential-disclosure patterns in generated prose before persistence. It can also
reject benign credential warnings, including negations, and rejects the whole
mixed brief; it is not general prompt-injection detection or semantic proof.
An investigative failure retains the dated previous brief and reports the failure;
it does not publish a replacement operational summary.

## Rejected briefs (0.78.0)

A brief item that cites a tool the run never called loses that citation
instead of failing the brief (Kevin's 2026-11-15 brief failed on a `search_mail`
citation after a `read_mail_thread` read); an item left with no source is
dropped. A run that called no tools is not repaired. Any brief Olympus's checks
still reject is written again once, with the exact reason, and the second
verdict stands. The retry shows on the timeline and counts on the loop
scorecard (docs/LOOPS.md). Answers and verdicts keep the strict rule.

Since 0.83.0 a brief stopped by Claude's usage limit is replaced in the chat by
a spoken notice from the run itself: "Claude's usage limit is reached until
6:30 PM, so this has to wait. Try again after that." The reset time comes from
the recorded Claude reading; without one the notice says it is unknown. It is
not a brief and the run stays failed.

## Says it once, and can see its own settings (0.85.0)

The brief of 2026-11-16 led with an Olympus change, said it could not see which
email analysis route Kevin had picked (he had picked one), and told him the
same thing to do twice. Three changes:

- `recent_activity` reports `thisOlympus.emailAnalysis`: the chosen route and
  when a situation was last updated. The instructions say never to ask Kevin to
  check a setting, and that a working thing needs nothing from him.
- A change to Olympus ranks after matters in his own life.
- Two checks join the spoken-brief expectation and the one rewrite:
  `brief.says-it-once` (a sentence made almost wholly of words already spoken)
  and `brief.no-build-notes` (commit, merged, pull request and the like). On 29
  of Kevin's recorded briefs they flag five, all real.

## When a brief is prepared (0.86.0)

- **Reopening within twenty minutes shows a saved brief**, silently,
  instead of preparing another (`reusableBrief`). On 2026-11-15 seventeen
  reopenings prepared seventeen briefs. The reused result is a collapsed, dated
  previous-brief preview, without another chat row, save or speech event. The
  original history remains intact. A newer failed attempt does not displace a
  valid completed brief or extend its original reuse window. The Olympians route
  checks for a reusable preview before waiting on Gmail sync. The preview and
  return greeting require a retained assistant message bound to a completed
  root run with identical prose. Unpublished runs may prevent a duplicate
  automatic generation but cannot supply content or trigger a return greeting.
  With memory off the preview is limited to this conversation and greeting
  selection uses the clock. **New briefing** bypasses the preview.
- **Returning to an Olympus left open** asks for a brief when the last attempt
  started more than eight hours ago (`staleBrief`), on window focus, and only
  while Opening Briefing is on. Without it an Olympus left open overnight said
  nothing the next morning. Added on Claude's judgment on 2026-11-16; Kevin has
  not yet confirmed it.
- Self-check findings remain available for explicit operational investigation
  through `recent_activity(includeDiagnostics: true)`. The everyday view omits
  those internal approval/scoring diagnostics so they do not become the agenda.
