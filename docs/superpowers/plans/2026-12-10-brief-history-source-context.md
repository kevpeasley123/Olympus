# Brief history without generated interpretations

## Evidence and hypothesis

The actual prompt for native trial fb8d106c carries prior mail headlines about
Nuance, a harness newsletter and a distant vote. Its draft selects those same
three subjects and repeats weak interpretations. Existing non-mail history
already removes generated advice; mixed mail/project history does not.

Keep saved times and mail source references while removing generated mail
headlines from this bounded history projection. Original messages remain
available through normal tools; saved chats and outputs remain unchanged.
This tests whether old interpretations anchor selection. It does not claim
that history alone explains the poor brief or that reference-only history
guarantees deduplication. No new tools, storage or permission changes.

## Work and decision

1. Add a regression showing radically different historical mail advice cannot
   change the next prompt, while distinct thread references and dates survive.
2. Remove mail headlines in previous_brief; preserve existing saved-run binding,
   memory gates, bounds and note paths. Update affected history assertions/docs.
3. Run runner regressions, build the development app and generate an ordinary
   full brief without the experimental spoken audit. Compare actual selection,
   useful implications, unsupported claims and latency. Keep or reject on that
   evidence, not mechanical tests alone. No commit or release.

## Observed result

Regression reproduced the old advice leak after correcting a synthetic receipt.
Runner checks and native build pass. Actual trace confirms source-only history.
Native fa679414 selected delivery implications and a different research idea,
but weakened the delivery range. Combined audit run 264e7528 returned to the
weaker agenda and failed after revision. Retain the cleaner provenance boundary;
do not claim reliable selection improvement. Audit remains off. Next compare
earlier positively received output before another selection experiment.
