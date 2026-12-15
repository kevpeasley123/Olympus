# Connected Orbit review · December 14, 2026

## Review in development

Kevin asked to preserve the rotating stars and central Ω, give the regions
meaning, and keep connections and underlying memory easy to inspect. The
[Command guide](../COMMAND-MISSION-PANTHEON.md#orbit) covers behavior.
The app uses tracked projects and the local graph. The standalone review
uses a curated sample. Its topic names and handpicked examples are
illustrative and do not establish how a live workspace will be grouped.

## What to try

Open Orbit from Command. Search for a note, inspect a recorded correction,
and follow its source. Use **Trace to…** on a pair from different parts of
a project. In a large project with enough linked notes, switch between
**Type & date** and **By connection**. Pick a source and inspect its direct
neighbors, then return to the date view. Try **Show excerpt** on a
supported record and compare the line with its original in Obsidian.
Compare the displayed labels to the original records. Look for
any generic folder that makes the connection feel more meaningful than it
is. Select Ω to return to the whole field. Visit a project, then return to
Command with a draft still in progress.

## Evidence and limits

- The graph and layout tests exercise aliases, duplicate names, path
  precedence, reachability, shared ownership, source dates, activity,
  spherical motion and the bounded path finder.
- The native scan and frontend projection were paired offline using project
  anchors from the local graph. The check used aggregate results. It did
  not exercise the installed desktop, a live model or a mailbox.
- Browser fixtures exercise a project with a large session history, title
  shortcuts, note-open failure and retry, the tool and agent inspection
  path, active work and the end of a run. Native calls are simulated.
- Rust tests check exact versions, ambiguity, source exclusions, date
  boundaries and excerpt bounds. The browser checks quote failure, retry
  and switching stars before a delayed response.
- A separate production browser check covers returning to a draft after
  opening a project. Browser evidence cannot establish WebView2 frame
  pacing, Obsidian launch or live agent delivery.
- The work remains in the development tree. No release or installation.
  Check the real Command workspace, note launch and a separately authorized
  live read before calling the desktop experience accepted.
