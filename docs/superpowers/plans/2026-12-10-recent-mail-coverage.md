# Bounded discovery beyond the newest mail

Local inspection of the exact recent_activity result showed fifteen message
headers (fourteen threads) for a three-day window containing sixty eligible
messages. There was no continuation. Its sole attention candidate was a distant
optional vote. Do not suppress that topic by name or change operator priorities.

Add optional bounded mailOffset to recent_activity and an explicit mailCoverage
object. Peek one row beyond the fifteen-message page to report hasMore and exact
nextCall arguments. Keep original sender/subject/date/thread fields and original
thread-read requirements. Offset paging is live, not a snapshot: sync can move
rows between pages; disclose that. Do not claim a full-window review from one
page. Other activity sections and existing diagnostic gating stay unchanged.

Test through the actual tool RPC with more than one page, deterministic tie
ordering, source eligibility exclusions, the terminal page and an unavailable
mail store. No mailbox writes or schema migration. Run focused tool/runner tests,
build, inspect local native paging, then try an ordinary full brief and assess
whether broader discovery improves meaningful content rather than call count.

## Observed result

RPC regression failed then passed; tool tests and full Rust suite pass. Native
paging reached all sixty eligible messages in four pages and terminated. The
ordinary 88e2df65 brief accurately disclosed one page but did not continue, and
its weak assumptions persisted. Retain the visibility repair; do not claim
semantic improvement. Exact output and evidence remain in the private ledger.
