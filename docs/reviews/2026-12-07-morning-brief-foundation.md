# Morning brief foundation development record

Base: `a8e1d57`; isolated branch `codex/morning-brief-foundation`. No commit, release or installation authorized.

## Execution ledger

- Baseline: 22 skill-runner Rust tests passed, offline. Existing four compiler warnings retained.
- Design reviewed independently before implementation. Rulings: deterministic spoken checks block; semantic heuristics remain advisory. Injected preferences do not masquerade as tool citations. New context respects memory-off but does not claim a global existing-tool privacy repair. New correction detection retains the index's eventual-consistency boundary.
- Pre-flight: Task 1 retains existing skill interfaces; Task 2 contributes context to the same direct-run lifecycle and must revalidate before its final result; Task 3 changes only local UI lifecycle. No schema/API migration.
- User approved proceeding and specified phone delivery while the PC sleeps, then chose a private hosted service. This first local slice is not completion of that outcome. Hosting activation, account, cost and notification setup remain open. The private-delivery spec is a reviewable recommendation, not a deployment.

## Evidence

Source inspection found Google Testing-grant guidance, an unguarded overlapping chat-load path, preference writes tied to whole-dashboard changes, and non-blocking final brief wording checks. Regression tests reproduced the navigation, persistence and publication defects before their fixes.

### Native acceptance and memory

- Final offline library suite: **968 passed, 0 failed, 41 ignored**. Existing compiler warnings remain. No live-provider or live-Gmail tests were enabled; some existing nonignored tests inspect local vault structures read-only.
- Actual skill settlement rejects machine strings, including prerelease/build versions, Markdown URLs and punctuated UUIDs, while preserving ordinary amounts, times and names. A failed final brief stores no completed output.
- Indexed-vault fixtures prove shared handoff retrieval, memory-off behavior, source edits/deletions, newly indexed corrections, unrelated global research exclusion and alias-scope isolation.
- Review reproduced a three-record correction-chain defect: excluding C that corrects B could leave A behind. The final filter quarantines the entire connected correction component while preserving unaffected evidence; the indexed regression passes and the resulting context validates.
- Permission-read errors no longer silently enable the new context. Permission is checked before every provider dispatch and under the same database mutex as completed-run publication. A controlled disable between judgment and settlement fails publication. Newly created correction detection still depends on index observation; there is no cross-process atomicity claim.

### Frontend and visual evidence

- TypeScript and production build pass. The existing large-chunk warning remains; no measured native startup or first-token improvement is claimed.
- New navigation tests cover reverse-order loads, stale failures and invalidation. The real dashboard-hook/ChatHistory browser test also verifies current-chat reselect, superseded completions not closing history, temporary chats and preference writes only for real settings changes.
- Relevant event and conversation-feedback tests pass.
- Full visual regression: **20/21 scenario captures passed**. The Armory viewport overflow reproduces on an untouched archive of `a8e1d57`, with the same affected labels; it predates this change and remains unresolved.
- The full run initially timed out in functional checks after eight passes. Isolated repeat passed all **24 functional checks**, as did the baseline. Organizer workflow passed **22 browser checks**. This is recorded as an intermittent test timeout, not erased from the evidence.
- A final shipped-composition chat-history capture passed its mechanical checks and was visually inspected. Chat rows, search, selected-state treatment and controls are readable, aligned and contained. The focused hook capture also shows the real component without clipping. No visual redesign was made. Browser evidence does not establish WebView2, Tauri IPC or native acceptance.

### Gmail diagnosis

Read-only historical health receipts showed last successful sync on November 17 Phoenix and varied past network/rate/auth failures. Current Google publishing configuration was not inspected. Google's External Testing refresh tokens with Gmail scope expire after seven days; the setup doc now makes that durability hazard explicit. This is not proof of the cause of Kevin's present experience. No token, scope, OAuth setting or mailbox change occurred. [Google token expiration](https://developers.google.com/identity/protocols/oauth2#expiration).

### Review disposition and limits

Independent implementation review initially requested scope, permission, navigation and spoken-format fixes. Regression tests reproduced the important cases. Final source review reported no outstanding findings; the reviewer did not independently rerun the suites. Hosted design review corrected publication uniqueness across workflow revisions and required independently observable mail-read receipts and unattended account qualification.

Guidance consistency and patch formatting passed. Tests and source review establish a local development foundation only. No native app/audio/live-mail generation, phone delivery, infrastructure activation, release or installation occurred. The installed app and master have not changed.

Private verification receipts include `verified-rust.log`, `final-build.log`, `visual-review.log`, `baseline-visual.log`, `final-visual-targeted.log`, `verified-visual-report.json` and `chat-capture.log`. The source specs and plan are committed to neither repository nor vault; changes remain reviewable in the isolated worktree.
