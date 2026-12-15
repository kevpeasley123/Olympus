# Independent briefing discovery and artifact stars

December 13, 2026 · Development review · No change to engine defaults

Kevin wanted to know whether Olympus could decide what merited attention
without an operator curating the inputs. He also wanted the Command hub to
show an agent working on an identifiable project object. He authorized a
bounded subscription experiment and two separate reviews. That authority
was specific to those requests.

## Discovery

Olympus constructed an index from a recent read-only sync and local note
metadata. GPT-6.3-Astra selected positions from the index. Native Olympus
tools fetched the selected records. The same engine wrote the spoken and
written versions. The discovery boundaries still favor recent mail and
top-level notes. The first selector had to choose from each category.

The result connected outside information to a design decision and gave a
concrete example in speech. It developed one theme at the expense of broader
orientation. An important limitation appeared in the written version and
should have survived compression for listening. The original audio and
marked selection ledger remain private in application data.

Post-run inspection found that the numeric redaction rule treated timestamps
on recent operator messages as potential codes. The separate saved corrections
were present and matched their local originals. The chat input cannot be
credited for this result. Later changes preserve safe timestamped messages,
deduplicate threads before applying the cap, permit abstention, flag earlier
citations, add approved guidance at selection and check cited passages.

The offline test `same_inbox_changes_only_the_saved_priority_signal` uses
the actual discovery catalog builder with synthetic mail, notes and chats.
Changing the saved priority from a workshop to a garden changed the operator
context while the eligible titles stayed identical. Switching memory off
stopped the catalog from being built. This checks input isolation. Whether
the model changes its picks remains untested. The updated diagnostic has
not been sent to a provider. See [briefing synthesis](../BRIEFING-SYNTHESIS.md).

## Engineering and visual reviews

The engineering review identified past-tense reads being emitted when tools
were requested and a missing connection between the event feed and the sphere.
The separate review of synthetic screens found the agents easier to identify
than their work. Both reviews used selected material. Neither model saw a
live desktop or a complete repository.

Command now distinguishes a requested operation from a reported outcome.
The activity path, labels, history and selection use the same project or note
identity. Linked worktrees can represent separate versions of a file.
[Agent events](../AGENT-EVENTS.md) describes the evidence boundary.
[Explore stars](../COMMAND-MISSION-PANTHEON.md#explore-stars) describes the controls.

The synthetic walkthrough used a fictional workshop note and source file.
Direct pointer and keyboard inspection, simultaneous activity, short windows,
a crowded vault, reduced motion, failed reads and ending a run were exercised.
The separate WebView2 acceptance check used a seeded history row, real native
IPC and an isolated database. A Rust regression paired synthetic provider
frames and retrieved the resulting rows after the feed rolled over. No real
coding delegation or agent edits were requested for this review.

## Next evaluation

Before a fresh provider run, freeze the decision criteria for a small set of
fictional mornings. Include a meaningful project change in quiet mail, a
general deadline that may not apply, and a resource that changes a plan.
Look for the decisive observation, its consequence and the uncertainty that
would reverse the recommendation. Score both missed opportunities and
unsupported claims. Keep the exact inputs and output for comparison.
A source match alone cannot grade editorial judgment.

For Command, observe an authorized read of a known project artifact through
the ordinary interactive entry point. Compare the event, the rendered target
and the reopened history. Only after that should a separately authorized
coding exercise test real edits or review controls.
