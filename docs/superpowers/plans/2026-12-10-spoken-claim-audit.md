# Bounded spoken claim audit prototype

## Evidence and design

An existing verification-assignment run given the whole brief missed a spoken timing error while checking written support. A second blind run given eight exact spoken claims covered all eight and caught the compressed time range. It accepted supported opinions without demanding literal source wording. This supports testing explicit coverage, not assuming a verifier is universally reliable.

Prototype a development-only opt-in audit of ordinary opening briefs. Enumerate all spoken sentences, provide their existing source pointers, and use the existing read-only verification profile and subscription safeguards. Require exactly one verdict per exact claim, with no omissions, duplicates or invented claims. Verify cited mail reads using native receipts. A covered, source-backed opinion is allowed. No new tools, provider, permissions, spending or mailbox writes.

Combine source concerns with existing editorial concerns under the existing single revision cap. Re-audit revised speech before accepting it. Do not publish an unsupported result merely because a verifier failed. Bound the complete opening-brief run by its existing time allowance; each audit uses at most the remaining time and a smaller local cap. Keep written details explicitly outside this audit's assurance; existing source-read and schema gates remain.

The prototype is enabled only by an explicit local development marker. Ordinary requests still choose their own sources; no topic coaching. Measure native latency, coverage, actual repair and remaining editorial defects. Do not adopt the stage by default on mechanical tests alone.

## Work

- Add a small pure module for exhaustive spoken units, source-pointer prompt construction, exact coverage validation and clear repair concerns. Test missing, duplicate, changed and unsupported claims, supported opinions, decimals and bounded long punctuation sequences.
- Wire the opt-in audit into the existing brief revision flow; preserve one revision, source receipts and strict final checks. Test revision audit coverage with synthetic fixtures where feasible.
- Run focused tests and the full Rust suite; build and test an ordinary native candidate. Inspect actual draft, audit and final output separately.
- Review the bounded change, retain only evidence-supported behavior, and record limitations and usage. No commit, release or installation.
