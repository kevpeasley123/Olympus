# Coding-agent delegation contract

This document defines the recoverable boundary Olympus uses to launch Claude
Code, Codex, or another coding agent. The first registered pilot driver is
Claude Code on Windows; driver selection remains explicit rather than
automatic. The version is not pinned: it is read when a proposal is prepared and
recorded with the run. The pilot was written against 2.1.220; the installed
executable reported 2.1.222 in the September 23, 2026 audit.

## Pilot outcome

From a project briefing, Kevin can approve a bounded task. Olympus creates an
isolated workspace, launches one known coding-agent driver, shows meaningful
progress, pauses at critical decisions, and returns a reviewable result with a
clear recovery path.

The pilot does not auto-route between models, deploy, push, merge, delete human
work, or run arbitrary command text supplied by the frontend.

## Run record

Every delegated run needs durable, inspectable state:

| Field | Meaning |
| --- | --- |
| Run ID | Stable identifier for events and recovery |
| Project ID | One tracked project, resolved by Olympus |
| Task | The approved outcome in plain language |
| Driver | A fixed registered adapter such as Codex or Claude Code |
| Model | Model selected by the adapter, if exposed |
| Phase | Current state from the state machine below |
| Workspace | Isolated worktree or equivalent sandbox |
| Branch | Dedicated, attributable branch |
| Started / updated | Honest elapsed time and liveness |
| Milestone | Latest meaningful progress statement |
| Checkpoint | Decision or approval currently needed |
| Recovery | How to inspect, keep, or abandon the result |
| Outcome | Summary, verification evidence, changed files, and remaining risk |

## State machine

```text
proposed
  -> approved
  -> preparing
  -> planning
  -> editing
  -> testing
  -> reviewing
  -> awaiting_review
  -> complete

Any active phase -> waiting
Any active phase -> failed
Approved or active -> cancelled
```

`waiting` always names what is needed and who can provide it. `complete` means
the approved outcome is actually achieved, not merely that an agent stopped.

## Isolation and recovery

- Work starts from a known commit in a dedicated worktree and branch.
- Existing uncommitted project work is never adopted silently. Olympus refuses
  to prepare a run while the primary checkout has uncommitted work; the operator
  commits or stashes it first. There is no in-app protect action.
- The run records the base commit, branch, and workspace before editing begins.
- Agent commits remain attributable to the run.
- Push, merge, deploy, and deletion stay separate operator-approved actions.
- Abandoning a run should preserve the branch by default. Destruction requires
  explicit confirmation and a precise target.

## Checkpoints

Olympus pauses before:

- a better direction conflicts with the current project vision;
- requirements are materially ambiguous;
- architecture or visual language would change;
- external communication, push, deployment, or purchase;
- overwriting or deleting human work;
- expanding the task beyond the approved outcome;
- continuing after verification reveals a broader defect.

Ordinary file edits, local tests, and small implementation choices may proceed
inside the isolated worktree. The worktree isolates changes from the primary
checkout; it does not isolate processes (see Containment and residual risk).

## Driver boundary

The Tauri backend owns process launch. The webview selects only a registered
driver ID and run ID; it never supplies an executable, shell command, or raw
argument string.

Each driver adapter must:

1. confirm its executable and version;
2. build fixed arguments in Rust;
3. constrain the working directory to the run workspace;
4. pass only the minimum required environment (Claude Code and checks each get a
   cleared environment plus an allowlist of system, profile and temp variables;
   neither receives an API key or token);
5. emit structured phase, milestone, checkpoint, and completion events;
6. distinguish process output from user-facing progress;
7. terminate cleanly and report whether child processes remain.

Raw chain-of-thought is neither requested nor displayed. The activity surface
shows observable actions and milestones: planning, editing named areas, running
checks, reviewing, waiting, complete, or failed.

## First driver

Claude Code is the pilot driver. The backend resolves its native executable
(`OLYMPUS_CLAUDE_CODE`, then `PATH`, then `~/.local/bin`, then npm's global
install); the webview cannot choose a program or arguments. The adapter uses
structured streaming output, a fixed UUID session, a turn limit and a 45-minute
wall-clock limit per launch, and a two-stage permission boundary:

1. A read-only planning run creates the isolated branch/worktree and ends in
   `waiting`.
2. A second operator approval resumes that same session with a bounded set of
   edit and local verification tools.

Launches run only on a Claude subscription sign-in. `claude auth status --json`
runs with the launch environment when a proposal is prepared, before an approval
is consumed, and again immediately before each launch. Anything other than a
claude.ai sign-in with no API key configured refuses the run, including a sign-in
Olympus cannot confirm (`engines.rs`). Usage is bounded by Claude Code's
`--max-turns` (40 for planning, 120 for implementation) and the 45-minute limit,
both per launch; the earlier `--max-budget-usd 5` assumed API billing and was
removed on 2026-10-12. A launch that stops at its turn limit is recorded as
failed, not as an outcome. Planning, implementation and every resume are
separate launches, so a run's total can exceed one launch's limits.

Every launch passes an exact built-in tool inventory (`--tools`: `Read,Glob,Grep`
for planning; `Read,Glob,Grep,Edit,Write,Bash` for implementation, with
`--allowedTools` pre-approving only `git status`, `npm run build`, `npm test`,
`cargo test` and `cargo check` under `dontAsk`), loads no user, project or local
settings (`--setting-sources ""`, so no hooks, MCP servers or allow rules from
settings files), and loads no MCP servers (`--strict-mcp-config` with an empty
config). Arguments end with `--` so the variadic tool lists cannot swallow the
prompt. The empty `--setting-sources` value was verified against Claude Code
2.1.283; it is not yet confirmed on the installed driver (2.1.222 at the last
audit). It also stops an `apiKeyHelper` in user settings from loading.

Both prompts carry the pinned Hephaestus guidance
(`src-tauri/src/commands/hephaestus-guidance.txt`); its text and SHA-256 are part
of the approved scope. See `SUPERPOWERS-COLLECTION.md`.

The bundled Codex executable is not used because Windows currently refuses
standalone execution. Auto-routing belongs after this one driver proves its
end-to-end behavior.

## Implementation map

- Durable run and event records: SQLite `delegation_runs` and
  `delegation_events`.
- Driver, worktree creation, progress parsing, cancellation, recovery, and diff:
  `src-tauri/src/commands/delegation.rs`.
- Proposal, checkpoint, progress, cancellation, and review surface:
  `src/components/panels/DelegationPanel.tsx` and `DelegationReview.tsx`; the
  review form's rules are pure functions in `src/services/delegationReview.ts`,
  and prepare blockers are `prepareBlocker` in `src/services/projectCommandBoard.ts`.
- Entry points, desktop only: **Prepare Claude run** in a project's **Coding runs**
  disclosure (titled **Current work & reviews** while a run is open), shown for a
  project with a folder under the projects root; the button is disabled with the
  reason when Olympus would refuse (see the section at the end). An adopted
  Organizer task can also prepare a run through `prepare_organizer_delegation`,
  which uses the same approval records (see `ORGANIZER.md`).

The process boundary, persistence, state transitions, frontend build, and unit
tests are verified. No delegated run has completed. A real Claude Code run and
its human checkpoint remain the acceptance test; Olympus does not initiate that
run without the operator's button press.

The backend stores the Claude process ID and, beside it in `delegation_events`,
the process creation time. Cancellation terminates the full Windows process tree
so a child test runner does not survive invisibly; restart recovery reports a
recorded process as still present only while both the ID and the creation time
match, so a reused ID is never reported as running or killed. Each Claude
launch and each verification check is assigned to a Windows Job Object with
kill-on-close: when the process exits, leftover descendants are stopped, and
when Olympus exits or crashes the whole tree is stopped with it. Job assignment
happens just after spawn, so a descendant started in that instant could escape
it. A launch that exceeds 45 minutes is stopped the same way as a cancellation
and recorded as failed. If Olympus stops during a verification check, recovery
returns the run to `awaiting_review` and records that check as interrupted.

## Containment and residual risk

The worktree is a directory, not a sandbox. The tool, settings and MCP limits
above constrain what Claude Code offers the model; they do not confine the
processes it runs. In particular:

- `npm run build`, `npm test`, `cargo test` and `cargo check` execute
  repository-controlled code (`package.json` scripts, `build.rs`, test code,
  Cargo config). The agent can edit that code with `Edit`/`Write` and then run
  it, which is arbitrary execution as the operator's Windows user, with network
  access and the user's filesystem permissions.
- The Claude process receives no API key or token. `allowed_environment` clears
  the environment and passes only system, profile and temp-directory variables
  (since 0.21.0), so Claude Code uses the operator's own login. Code the agent
  runs inherits that reduced environment and still runs as the operator's
  Windows user.
- The operator's **Run check** buttons run the same repository scripts again,
  outside Claude Code. The check runner clears its environment and passes only
  an allowlist (`PATH`, system and temp directories, the user profile and app
  data directories, `CARGO_HOME`, `RUSTUP_HOME`, plus a per-project
  `CARGO_TARGET_DIR`). No API key reaches it. The buttons are labelled as
  running agent-written code.
- The per-project `CARGO_TARGET_DIR` under Olympus app data is shared by that
  project's runs to avoid cold builds, so build output from one run can be
  reused by a later one.
- Checks that do not apply to a worktree are reported as not applicable, and
  missing `node_modules` is reported as such. Olympus does not install
  dependencies, because install scripts would run code from the agent's
  `package.json`.

Real containment would need an OS boundary such as Windows Sandbox or an
AppContainer with no network access. That is not implemented. Until it is,
delegate only to repositories whose content you trust, and review the diff
before running any check.

## Acceptance evidence

The first delegation path is not complete until it demonstrates:

1. an approved task tied to a tracked project;
2. clean worktree creation from a recorded base;
3. visible phase and milestone changes;
4. at least one pause/resume checkpoint;
5. a real edit and relevant verification;
6. an outcome summary that matches the diff;
7. preservation of the result without pushing or merging;
8. a tested cancellation and recovery path.

## 0.3.0 implementation

Vault next actions are context only. The operator edits a task and acceptance criteria,
reviews a backend proposal valid for ten minutes, and explicitly approves planning.
Implementation requires a separate review of the persisted plan and workspace.
Approval records are immutable and consumed once before launch. Restart requires fresh
review; cancellation preserves the workspace and revokes pending scope.

An agent result ends at `awaiting_review`. The review UI records fixed build/test checks
and per-criterion evidence against a workspace fingerprint. Completion requires an
explicit operator review; latest failed or stale checks block completion. Manual evidence
is recorded as manual evidence. The app does not infer that every project needs the
same checks. See `OPERATOR-APPROVAL-DESIGN.md` for limits and pilot acceptance work.

## Project-mode review surface — September 28, 2026

Design-review items U3 and U11. The launcher, approval records and backend checks
above are unchanged; `prepare_delegation_run` and `complete_delegation_review`
still revalidate everything the surface states.

**Before preparing.** Prepare is disabled, with the reason stated up front, when
Olympus would refuse: browser preview; no folder under the projects root; a plan
waiting, a result awaiting review, or a run in progress on the project (one run per
project; the reason points to it); a folder that is not a Git repository; uncommitted
changes in the primary checkout ("Commit or stash them first"); a repository with no
commits. The backend's dirty-checkout refusal now also says "Commit or stash it"
instead of naming a protect action that does not exist. The draft task starts from
the recorded next step only for active projects; watching and archived projects
start blank.

**Drafts.** The task and criteria are kept per project in session view state
(`projectDrafts`) and survive polls, refreshes and mode switches. Closing a changed
draft asks Keep editing / Discard. The draft is lost on app restart.

**Reading a waiting plan.** A `waiting` run has a **Read the plan** disclosure
("read-only · no approval, no timer"). It reads `fetch_delegation_review`, which
returns the recorded criteria and plan and writes nothing; a Rust test pins that
reading a waiting run's plan changes no approval, check, review or event row. Only
**Review approval scope** prepares a proposal and starts its expiry.

**Approval subject.** The proposal renders inside the run it belongs to (or the
draft, for planning) as a definition list: project, repository, base as
`branch @ short hash` (full hash on hover), stage, driver and model, permitted
actions in words, task, criteria, plan, workspace. Permitted actions come from the
display-only `permitted` field (see
[OPERATOR-APPROVAL-DESIGN.md](OPERATOR-APPROVAL-DESIGN.md#display-fields-and-review-surface--september-28-2026)),
for example "Read and search the repository only (Read, Glob, Grep); no edits and no
shell commands. Loads no settings files, hooks or MCP servers. Up to 40 turns and
45 minutes per launch, not per run, on your Claude subscription sign-in only." The exact scope string is behind a
disclosure; when the build does not recognise the scope, the raw string is shown
instead. A live countdown ("Expires in m:ss") runs to the proposal's expiry, after
which Approve is disabled and the review must be prepared again. There is one
primary action, **Approve planning** or **Approve implementation**, beside Cancel
review.

**Stopping.** **Stop run…** opens a confirmation stating that Olympus stops any
running agent or check process tree, revokes pending approval, preserves the branch,
worktree and diff, and that a stopped run cannot be resumed. Keep running is the
default.

**Review and completion.** Notes per criterion, check selections, the "I reviewed"
acknowledgement and the unresolved-issues text live in session view state
(`reviewNotes`, keyed by run) and survive checks, polls, refreshes and mode
switches; unresolved issues are still never stored in SQLite. On each read the form
is reconciled with the run: when the workspace fingerprint or the recorded approvals
change, only the check selections that no longer describe the workspace and the
acknowledgement are cleared, the form says why (with old and new fingerprint
prefixes), and every note is kept. A live checklist lists every condition
`complete_delegation_review` enforces — a note of 20 to 2,000 characters per
criterion, selected checks that match this workspace, no failed, unfinished or stale
check, the review acknowledgement, empty unresolved issues — and Complete is enabled
only when all are met. A running check reads "Running {check}…"; its result opens
itself when it finishes. A completed run shows when the operator review was recorded
(`reviewedAt`).

Verification: Rust tests for `permitted` and the read-only plan read; build;
`scripts/test-project-board.mjs` (prepare blockers, review-note persistence and
invalidation, completion checklist); mock checks. Not verified: `permitted` and
`baseBranch` text against real runs, and approve and stop against the real backend
in the desktop app.

## From chat or voice, with the checks run for him (0.86.0)

Kevin talks to Olympus only through the chat window and the microphone, and no
delegated run had ever been started from the Project tab. A run can now be
asked for and approved in his own words (`src/services/chatCoding.ts`):

1. "Have Hephaestus <task> in <project>" prepares the planning proposal and
   says what approving it starts. Acceptance criteria default to the task
   itself and "the project still builds and its existing tests pass".
2. "Approve" starts planning. When the plan is ready Olympus posts it and
   prepares the implementation proposal; "approve" again lets him build.
3. When the work stops, Olympus runs every check the project supports without
   being asked and says what passed and failed.
4. If a recorded check failed, Olympus offers one revision. "Approve" sends the
   end of that check's output back into the same agent session with an
   instruction to fix that failure and nothing wider.

Nothing about the boundary moved. Each stage is a prepared proposal consumed by
one approval; the worktree is isolated; nothing is committed, pushed or merged;
review and merge stay in the Project tab. "Approve" and "cancel" are matched
only as a whole short message while a proposal is waiting, and only Kevin's own
text reaches the matcher. A lapsed proposal is prepared again and asked again.

Chat offers are local to their saved conversation and bound to the immediately
preceding assistant message's ID and text. Intervening conversation brings the
offer back for another decision. An attachment cannot approve work. Switching
chats preserves each outstanding offer separately. Deleting a chat clears its
pending offer and suppresses late replies without stopping an approved run.
The Project tab remains the durable record. A restart drops chat offers.
The browser navigation test uses synthetic IPC for this path.

The revision is the loop's one retry (`revision_due` in `delegation.rs`): it
exists only for a run in `awaiting_review` whose newest result for some check
is a failure, and only until a `revision_requested` event is recorded, which
happens before the pass launches. The approval subject's scope names the check
and the cap. A second failure is reported, never retried.

Unproven: all of it against a real project. The first real run is the test.
