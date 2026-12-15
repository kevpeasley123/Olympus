# COMMAND mission Pantheon — October 7, 2026

The supplied COMMAND render and design brief supersede decorative celestial
bodies. Armory remains left, Pantheon center, Olympus conversation right.

## Data and interaction

- `activeMissions` selects recorded running/waiting workflows, deduplicated by
  mission ID. Agent counts never create planets. Completed, cancelled, failed
  and interrupted terminal runs leave the scene immediately; backend history
  is unchanged. Missing mission state is distinguished from a known empty list.
- `useCommandView` owns selection for both planetary targets and Active Missions.
  Selecting only inspects. MissionView retains recorded steps, assigned agents,
  approval text and navigation to the originating surface.
- Right-panel progress bars measure completed eligible steps, not estimated
  total effort. Unknown progress has no bar. The planet progress halos were
  hidden in 0.24.0; progress belongs to the mission directory. Workflow
  projections have no deadline field; no deadline or percentage is fabricated.
- Waiting is not automatically blocked: a waiting run with a recorded failed
  step uses warning treatment. Approval uses the recorded approval flag.
- Plugins are real source/connection/local adapters. Skills are snapshot
  instructions (24 visible stars maximum), plus one Superpowers reference
  collection star. Since 2026-10-11 (`a939fed`) the Plugin and Skill lines are
  decorative nearest-neighbour group lines, not shared workflow or tool
  membership. Obsidian Memory uses the bounded vault graph and real note links
  (at most 60 drawn). Lines in each group show only while one of its stars is
  hovered or focused. On the flagship dashboard, hovering or keyboard
  focusing a figure, plugin or skill reveals its label. Work indicators
  and the inspector stay available independently.
- The agents themselves stand around the Omega as animated gods
  ([PANTHEON-FIGURES.md](PANTHEON-FIGURES.md)), and they are the scene's only
  representation of the agents: the Agents constellation (a star per agent and
  its "Agents 5" label) was removed once the five figures stood. The Armory
  keeps the Agents count and roster, and hovering a row highlights its god.
  Skills sits in the upper right corner, clear of Hephaestus's station.

## Explore stars

In the flagship view, the bright bodies around Omega identify projects,
folders, indexed vault notes and files observed in recent work. Dim dust
is scenery. The surrounding skill and plugin constellations and orbiting
mission controls retain their own meanings. A star identifies an object.
Its brightness alone says nothing about the importance or recency of work.

Hover to identify a body. Click it, or choose **Explore stars** and search
by relative path with the keyboard. The inspector occupies Workspace and
keeps the conversation visible. Inspecting an item never opens a file or
starts a job. Separate controls open a vault note or navigate to its project.
A project links to its indexed note by exact note path. Folder history rolls
up recent activity from children. Escape returns to the workspace.

`artifactStars.ts` resolves vault-relative paths and maps absolute coding
paths to the nearest unambiguous tracked root. Linked Git worktrees from
the project scan appear as separate folders, with branch, revision and
change count from that scan. Equal relative paths in different worktrees
have separate identities. The displayed branch alone never identifies
a file. An explicit repository
inspection matches the configured root and requested folder. No project
tree is crawled. Unseen files and ambiguous relative paths can be missing.
The catalog reflects a bounded recent feed, plus session observations.
Two latest live steps requesting edits to the same file raise a warning.
This is an observation only. It neither locks files nor detects every race.

`starPositions.ts` reserves slots by section. Overflow stays in the
same arc. A single inclined frame rotates each body and its neighbors
together, so a dense cluster of memories stays with its parent.
The selectable layer pauses under the pointer. A batched point renderer
keeps drawing cost independent of the number of individual star meshes.
The activity strip shows up to two current artifacts. A confirmed read,
reported edit, or failed access to a known target can draw a short-lived
path from the figure. Reduced motion removes travel. A citation is labelled
separately. See [agent events](AGENT-EVENTS.md) for evidence limits.

## Orbit

Click the central Ω or choose **Orbit** to expand the Command field.
Click Ω to clear a selection. From the whole field, click it again to
return to Command. Hover a body for its name. Select a star for its
immediate relationships and use **Threads** to
explore a group. Select a project to see its saved next step, or its
vision if no step is recorded. A note can open in Obsidian only through
the existing guarded desktop action. The browser fixture never opens a
real note. Opening a project preserves an unsent Command draft.

- Gold orbs are projects. Their area grows with the number of distinct
  notes, decisions, folders and files in the loaded project. The scale
  is bounded to keep small projects visible. A shared record counts once
  in each project that contains it. Activity and extra edges add no weight.
  The hover count excludes the project itself. The directory lists all
  stars, including the project. Cyan lights are notes, rose diamonds are
  decisions, violet bodies are agents, green marks skills and orange marks
  tools. Folders and files are indigo and steel blue respectively.
- A compact revolution takes 60 seconds, with 64 seconds for the dust.
  At normal speed the expanded orbit takes 44 seconds, or 68 when focused.
  The sparkle button toggles short decorative lights along existing links.
  Lights are irregular and idle only. Inspection, active work, pause and
  reduced motion suppress them. They never represent an agent action or
  add a history entry. Confirmed work keeps its separate cue and activity row.
  The field draws relationships independently of the transient hover name.
- Project, folder and file identity comes from the artifact catalog. A
  project links to its exact note. Unambiguous declarations on curated
  records take precedence over proximity. Otherwise a breadth-first walk
  groups linked neighbors by nearest anchor. Equal distances stay shared.
  One shared note has a single star and appears under each matching
  project. Unassigned items remain in Vault.
- The same scan builds the original hop graph and a bounded Orbit
  supplement. Unique wiki targets, record references and file hierarchy
  supply lines. Saved revisions can show a citation to an earlier version.
  Missing or ambiguous destinations cannot establish an edge. The scan
  excludes chats. The graph contains no note bodies.
- **Show excerpt** requests one short passage from a selected curated
  record. The desktop checks the exact revision against the memory index
  and the file. It shows a line number and marks truncation. Choosing
  another star discards the quote. It never enters a model prompt.
  Unavailable, ambiguous and changed sources fail closed.
- Opening a large thread groups records by type and, for long session
  histories, month. Timestamps use the local calendar. Date-only values
  stay on the recorded day. Frequent words and phrases in note titles are local
  search shortcuts. They grant no links, ownership or priority.
- Where multiple records have direct memory links, **By connection**
  arranges the same project around notes and decisions. Each group lists
  the source and its immediate neighbors with the recorded relationship.
  A star can belong to more than one group. Project indexes, matching
  titles and shared folders cannot create a group. The remaining items
  stay available under **Other stars**. **Type & date** restores the
  chronological view.
- The Armory shows assignments and allowed tools from the snapshot.
  Recorded reads, edits and citations connect agents to exact targets.
  The activity shortcut jumps to a known target of the newest active
  step. A request can light a status without establishing a successful read.
  Only a fresh confirmed read or edit sends light along an Orbit link.
  Hover a connection or focus it with the keyboard to trace the edge.
- **Trace to…** finds a shortest route over at most four recorded links.
  Ties favor a route through specific sources over a common folder. Each
  step keeps its relationship label, even when followed in reverse.
  Sharing a project, a folder or an agent does not establish causation.
- A selection turns the field to bring the source forward. The camera
  favors angles where nearby stars clear the Ω as rotation continues.
  Drag the field or use the arrow keys. Scroll or use plus and minus
  to zoom. Slash searches. Space toggles rotation on the canvas. Select
  Ω or press Home on the canvas to return. With reduced motion the field
  starts paused. Escape closes the desktop dialog.

`orbitGraph.ts` builds both views. `pantheonGalaxy.ts` moves WebGL stars
in a shared inclined plane, with a single batched line layer for selected neighbors.
The larger view projects a rotating 3D layout onto a canvas. The active
star stays on a fixed sightline while its neighbors turn. The two views
share an outline, palette and evidence. Their coordinates differ. Hidden
views stop rendering. Search and the list remain usable without animation.

## Rendering and performance

Existing Three.js perspective rendering is retained. The larger Omega has
beveled solid geometry, metallic sides, seeded irregular energy grain and local
bloom. The two inner toruses this pass kept have been hidden in the flagship
since 0.25.0. Mission spheres orbit on rotated circular paths, which have been
invisible since 0.24.0. Periods are 360–538 seconds. A
planet pauses while it is hovered, focused or inspected from the mission list;
waiting runs no longer slow down. Arrival phases are spread and retained
across polling. Projected HTML targets follow the same camera; a ray against
Omega marks a planet occluded when the solid is in front of it. Occluded
planets leave pointer targeting. Keyboard focus still reveals the mission
label and the right-panel list remains available. Graphics failure retains flat mission controls and retry.

The former 22 decorative bodies were removed. Ambient particles are one seeded
680-point draw with slower drift. Existing frame loop, hidden-view suspension,
reduced-motion mode, pixel-ratio ceiling of 2 and lazy scene import remain.
Sphere geometry is shared. Mission resources reconcile by ID and are disposed
when removed. Progress geometry changes only when progress changes. Selection
and polling do not recreate WebGL. There are no per-frame React state updates.
No dependency, paid call, backend command or execution authority was added.

## Verification and limits

Run `node scripts/test-pantheon-missions.mjs` for lifecycle and telemetry tests.
`node scripts/mission-review.mjs <dev-url>` covers zero/one/two missions, completed
missions, paired selection, four viewports, reduced motion and context loss. It
launches Edge (`channel: 'msedge'`). Run on 2026-10-12 in Chromium instead, it
stopped at its first "Permanent Obsidian" check: it looks for a group named
"Obsidian constellation", and the group is now labelled "Obsidian Memory
constellation". `flagship-review.mjs` asserts zero idle planets instead of
decorative bodies; see [COMMAND-FLAGSHIP.md](COMMAND-FLAGSHIP.md) for its state.

`npm run visual:review`, the regression pass AGENTS.md asks for, does not cover
this composition: it drives `harness/command-agent-harness.html` without `?flagship` and
captures the older Agent Catalog and orbital capability cards. The mission
planets are covered only by the ad-hoc `scripts/*-review.mjs` scripts.

Browser fixtures are synthetic. Production still reads `command_missions`,
`command_capabilities` and the vault graph through existing Tauri paths. Browser
preview has synthetic capabilities and zero live missions. Browser verification
does not establish native WebView2, real IPC or installed desktop acceptance.

Command's backdrop has been the canyon altar (`olympus-altar-v5.png`) since
0.24.0; it is not pixel-identical to the supplied painting. Real agent names, counts and workflow titles replace the
render's example content. The backend reports supported workflow runs, not a
general project/deadline mission registry; background sync and monitors remain
outside its projection. Dense mission-label collision avoidance and native
desktop acceptance remain follow-ups.
