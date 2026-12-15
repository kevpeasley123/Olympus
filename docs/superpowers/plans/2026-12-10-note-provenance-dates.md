# Keep note dates distinct from event dates

A targeted factual-correction diagnostic still treated a sign-in and an undated
positive remark as proof of usage at a particular time. It is not ready for
integration. Inspection also found read_vault_note intentionally skips large
frontmatter to reach useful prose, but returns none of its provenance dates.
The actual relevant session records explicitly have observed_at null.

Expose a small provenance object alongside unchanged note-body pages: sourceDate,
observedAt, recordedAt and reviewedAt, with unknown/null values explicit. Accept
only bounded valid ISO dates/timestamps from named frontmatter fields. Do not
infer dates from filenames or filesystem modification. State that recorded/reviewed
dates concern the note and do not establish when described events happened.
No new memory store, source rewrite, permissions or automatic priority change.

Test via tool RPC: valid dates survive while prose remains accessible; missing
observed time stays null despite recorded time; malformed/absent dates stay unknown;
pagination remains intact. Run tool regressions, build and inspect actual native
note reads. Treat this as better evidence delivery, not proof of corrected judgment.

## Verification

Regression reproduced missing dates, then tool tests passed. Native build and
actual note read preserve its recorded timestamp and unknown observation time
without hiding prose. No semantic-correction guarantee. A subsequent ordinary
brief with a newly saved research resource produced a stronger but incomplete
candidate; the two changes are not isolated causal evidence.
