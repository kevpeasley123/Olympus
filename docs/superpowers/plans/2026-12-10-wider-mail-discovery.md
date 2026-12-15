# Wider first-page mail discovery

Ordinary brief trials repeatedly inspect only the first mail metadata page.
Pagination makes older eligible messages reachable, but is rarely used. Test
showing fifty headers on the first call instead of fifteen. The observed current
fifteen headers occupy about three thousand JSON characters; fifty remain bounded
metadata, with original bodies still requiring separate reads.

Keep chronological ordering, promotional and scope exclusions, continuation and
unavailable markers. Do not prescribe subjects or change author instructions.
The regression should cover fifty then ten eligible messages, no duplicates and
excluded messages absent. Verify it fails before the production change, then run
tool tests, rebuild and generate one ordinary native brief without a request.

Retain only on useful coverage evidence without unacceptable output growth or
latency. More headers alone do not establish thoughtful interpretation. Save the
actual output and continue to distinguish source coverage from quality acceptance.

Outcome: the regression exposed the generic twenty-element array cap; a scoped
header exception passed all source-tool tests. Native discovery returned fifty
headers in about sixteen thousand JSON characters. Ordinary 9089b1b8 still used
subjects already on the smaller page and retained poor interpretation. No useful
selection benefit was demonstrated. Reverted the larger page and its formatter
exception; the original fifteen-entry page and continuation remain.
