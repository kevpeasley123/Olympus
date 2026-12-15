import { PANTHEON_FIGURES } from "./pantheonFigureState";
import type { ArtifactMap, ArtifactStep } from "./artifactStars";
import type { CapabilitySnapshot } from "./capabilities";
import type { TrackedProject } from "../types";
import type { OrbitMetadata, VaultGraphEdge } from "./vaultGraph";

export const orbitTypes = {
  project: "Project", folder: "Folder", note: "Note", file: "File",
  agent: "Agent", skill: "Skill", tool: "Tool", decision: "Decision"
} as const;
export type OrbitKind = keyof typeof orbitTypes;
export type OrbitNode = {
  id: string;
  title: string;
  kind: OrbitKind;
  section: string;
  source?: string;
  // Extra membership is for navigation. There is still only one star.
  sharedWith?: string[];
  membership?: "declared" | "linked";
  // Count of distinct items in the loaded project, preserved in scoped views.
  projectSize?: number;
  status?: string;
  activity?: string;
  recordedAt?: string;
  category?: string;
  revised?: boolean;
  memory?: string;
  excerptRevision?: string;
  searchable?: string;
};
export type OrbitSection = { id: string; title: string; anchor?: string; linked?: boolean };
export type OrbitLink = { from: string; to: string; forward: string; reverse: string };
export type Neighbor = { id: string; label: string; evidence?: string[] };
export type OrbitWork = {
  actor: string; target: string; status: string; state: ArtifactStep["state"]; at: number; event: number;
};
// Travel conveys a confirmed event only. Do not replay a stale result on
// refresh, or show activity when a tool was only requested.
export function pulseProgress(work: OrbitWork, now: number) {
  if (work.state !== "read" && work.state !== "edited") return null;
  const elapsed = now - work.at;
  return elapsed >= 0 && elapsed < 1800 ? elapsed / 1800 : null;
}
export type OrbitGraph = {
  work: OrbitWork[];
  nodes: Map<string, OrbitNode>;
  sections: OrbitSection[];
  byId: Map<string, Neighbor[]>;
  links: OrbitLink[];
  omitted?: number;
};
const lexical = (a: string, b: string) => a < b ? -1 : a === b ? 0 : 1;
const order = <T extends { id: string }>(a: T, b: T) => lexical(a.id, b.id);
const weight: Record<OrbitKind, number> = {
  project: 0, decision: 1, note: 2, agent: 3, skill: 4, tool: 5, folder: 6, file: 7
};

/** Every visible edge has named evidence in both directions. The layout has no
 * authority to infer additional connections from position, title or activity. */
export function orbitGraph(entries: OrbitNode[], areas: OrbitSection[], edges: OrbitLink[]): OrbitGraph {
  const nodes = new Map<string, OrbitNode>();
  const byId = new Map<string, Neighbor[]>();
  const areasById = new Map(areas.map(s => [s.id, s]));
  const needed = new Set<string>();
  for (const node of [...entries].sort((a, b) => weight[a.kind] - weight[b.kind] || order(a, b))) {
    if (nodes.has(node.id) || !areasById.has(node.section)) continue;
    needed.add(node.section);
    const names = [node.section, ...(node.sharedWith ?? [])].map(id => areasById.get(id)?.title);
    const searchable = [node.title, orbitTypes[node.kind], ...names, node.source, node.memory, node.status, node.category, node.recordedAt]
      .filter(Boolean).join(" ").toLowerCase();
    nodes.set(node.id, { ...node, searchable });
    byId.set(node.id, []);
  }
  const sections = areas.filter(s => needed.has(s.id));
  const links: OrbitLink[] = [];
  const seen = new Map<string, { from: string; out: Neighbor; back: Neighbor }>();
  function addEvidence(row: Neighbor, other: string) {
    if (row.label === other || row.evidence?.includes(other)) return;
    (row.evidence ??= [row.label]).push(other);
  }
  for (const link of edges) {
    const { from, to, forward, reverse } = link;
    if (from === to || !nodes.has(from) || !nodes.has(to)) continue;
    const key = JSON.stringify(from < to ? [from, to] : [to, from]);
    const prior = seen.get(key);
    if (prior) {
      addEvidence(prior.out, prior.from === from ? forward : reverse);
      addEvidence(prior.back, prior.from === from ? reverse : forward);
      continue;
    }
    const out = { id: to, label: forward }, back = { id: from, label: reverse };
    seen.set(key, { from, out, back });
    byId.get(from)!.push(out);
    byId.get(to)!.push(back);
    links.push(link);
  }
  for (const list of byId.values()) list.sort((a, b) => {
    const x = nodes.get(a.id)!, y = nodes.get(b.id)!;
    const priority = (n: OrbitNode, label: string) => {
      if (label === "Corrected by" || label === "Superseded by") return -3;
      if (label === "Corrects" || label === "Supersedes") return -2;
      if (label === "Project note" || label === "Based on" || label === "Earlier version") return -1;
      return n.revised ? 9 : weight[n.kind];
    };
    return priority(x, a.label) - priority(y, b.label) || lexical(y.recordedAt ?? "", x.recordedAt ?? "") || lexical(x.title, y.title) || order(x, y);
  });
  // Count a shared object once per home. Repeated links, grants and
  // activity are not new objects. Compute before the draw budget is applied.
  const totals = new Map<string, number>();
  for (const n of nodes.values()) {
    if (n.kind !== "note" && n.kind !== "decision" && n.kind !== "folder" && n.kind !== "file") continue;
    for (const home of new Set([n.section, ...(n.sharedWith ?? [])])) {
      totals.set(home, (totals.get(home) ?? 0) + 1);
    }
  }
  for (const n of nodes.values()) if (n.kind === "project") n.projectSize ??= totals.get(n.section) ?? 0;
  return { nodes, sections, links, byId, work: [] };
}

// Multi-source, breadth-first walk over explicit vault links. Finish an entire
// distance layer before propagating ties. A shared note never silently acquires
// the identity of whichever project happened to be visited first.
function nearestProjects(roots: Map<string, Set<string>>, adj: Map<string, Set<string>>) {
  let layer = [...roots.keys()];
  while (layer.length) {
    const next = new Map<string, Set<string>>();
    for (const id of layer) {
      for (const neighbor of adj.get(id) ?? []) {
        if (roots.has(neighbor)) continue;
        let set = next.get(neighbor);
        if (!set) { set = new Set(); next.set(neighbor, set) }
        for (const project of roots.get(id)!) set.add(project);
      }
    }
    for (const [id, owners] of next) roots.set(id, owners);
    layer = [...next.keys()];
  }
  return roots;
}

const categoryName = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function buildOrbitGraph(map: ArtifactMap, wiki: readonly VaultGraphEdge[], capabilities: CapabilitySnapshot | null,
  metadata?: OrbitMetadata, tracked: readonly Pick<TrackedProject, "id" | "nextStep" | "vision">[] = []): OrbitGraph {
  const nodes: OrbitNode[] = [], links: OrbitLink[] = [], sections: OrbitSection[] = [];
  const roots = new Map<string, Set<string>>(), adj = new Map<string, Set<string>>();
  const join = (from: string, to: string, forward: string, reverse: string) => links.push({ from, to, forward, reverse });
  const attach = (m: Map<string, Set<string>>, id: string, other: string) => {
    if (!m.has(id)) m.set(id, new Set());
    m.get(id)!.add(other);
  };
  const names = new Map(PANTHEON_FIGURES.map(f => [f.agent, f.name]));
  const projects = map.assets.filter(a => a.kind === "project").sort(order);
  for (const a of projects) {
    sections.push({ id: a.id, title: a.label, anchor: a.id });
    if (a.noteId && map.catalog.get(a.noteId)?.kind === "note") {
      attach(roots, a.noteId, a.id);
      join(a.id, a.noteId, "Project note", "Documents");
    }
  }
  const saved = new Map(metadata?.notes.map(n => ["note:" + n.id, n]));
  const details = new Map(tracked.map(p => ["project:" + p.id, p]));
  const filed = new Map<string, Set<string>>();
  for (const [id, note] of saved) {
    if (map.catalog.get(id)?.kind !== "note" || roots.has(id)) continue;
    for (const path of note.projectNotes) {
      const matches = roots.get("note:" + path);
      if (matches?.size !== 1) continue;
      for (const project of matches) {
        attach(filed, id, project);
        join(id, project, "Filed under", categoryName(note.category));
      }
    }
  }
  const revised = new Map<string, string>();
  const pairs = [...wiki];
  for (const edge of metadata?.links ?? []) {
    if (edge.kind === "wiki") { pairs.push(edge); continue }
    const a = "note:" + edge.from, b = "note:" + edge.to;
    if (a === b || map.catalog.get(a)?.kind !== "note" || map.catalog.get(b)?.kind !== "note") continue;
    if (edge.kind === "corrects") { join(a, b, "Corrects", "Corrected by"); revised.set(b, "Corrected") }
    if (edge.kind === "supersedes") { join(a, b, "Supersedes", "Superseded by"); revised.set(b, "Superseded") }
    if (edge.kind === "prior") join(a, b, "Earlier version", "Cited earlier");
    if (edge.kind === "derived") join(a, b, "Based on", "Used by");
  }
  for (const edge of pairs) {
    const a = "note:" + edge.from, b = "note:" + edge.to;
    if (a === b || map.catalog.get(a)?.kind !== "note" || map.catalog.get(b)?.kind !== "note") continue;
    attach(adj, a, b); attach(adj, b, a);
    // VaultGraphEdge is a pair, not necessarily the original link direction.
    join(a, b, "Vault link", "Vault link");
  }
  // A note that declares a project is itself an anchor. An unrelated wiki
  // reference cannot leak ownership through it into its own neighborhood.
  for (const [id, owners] of filed) roots.set(id, owners);
  const declared = new Set(roots.keys());
  nearestProjects(roots, adj);
  sections.push({ id: "shared", title: "Shared notes" }, { id: "vault", title: "Vault" },
    { id: "agents", title: "Agents" }, { id: "armory", title: "Armory" });
  const activity = new Map<string, string>();
  const work: OrbitWork[] = [];
  for (const { asset, event, state } of map.active.values()) {
    const who = names.get(event.agent) ?? event.agent;
    const label = state === "requested" ? (event.kind === "file_edit" ? "Edit requested" : "Read requested")
      : ({ read: "Read", edited: "Edited", unknown: "Unconfirmed", failed: "Failed" } as const)[state];
    activity.set(asset.id, map.conflicts?.has(asset.id) ? "Multiple edit requests" : who + " · " + label);
    activity.set("agent:" + event.agent, label + " · " + asset.label);
    if (map.catalog.has(asset.id)) {
      work.push({
        actor: "agent:" + event.agent, target: asset.id, status: activity.get(asset.id)!, state,
        event: event.id, at: Date.parse(event.createdAt)
      });
    }
  }
  for (const a of map.assets) {
    const nearest = [...(roots.get(a.id) ?? [])].sort(lexical);
    const project = a.projectId && map.catalog.get("project:" + a.projectId);
    const section = a.kind === "project" ? a.id : project ? project.id :
      nearest.length > 1 ? "shared" : (nearest[0] ?? "vault");
    const tree = a.worktree && map.catalog.get(a.worktree);
    const source = a.kind === "project" ? undefined :
      [project && project.label, tree && tree.label, a.location].filter(Boolean).join(" / ");
    const item = saved.get(a.id), info = details.get(a.id);
    const step = info?.nextStep?.trim(), vision = info?.vision?.trim();
    const memory = step ? "Next step · " + step : vision ? "Vision · " + vision : undefined;
    const category = item && categoryName(item.category);
    const status = [revised.get(a.id), category, item?.recordedAt].filter(Boolean).join(" · ");
    nodes.push({
      id: a.id, title: item?.title || a.label, kind: item?.category === "decision" ? "decision" : a.kind, section, source,
      excerptRevision: revised.has(a.id) ? undefined : item?.excerptRevision,
      category, status: status || undefined, recordedAt: item?.recordedAt ?? undefined, revised: revised.has(a.id),
      memory: memory && memory.length > 130 ? memory.slice(0, 127).trimEnd() + "…" : memory,
      membership: nearest.length ? (declared.has(a.id) ? "declared" : "linked") : undefined,
      sharedWith: nearest.length > 1 ? nearest : undefined, activity: activity.get(a.id)
    });
    if (a.parent) join(a.id, a.parent, "Inside", "Contains");
    // History is rolled up into ancestor rows. Attribute only the actual target.
    for (const step of map.history.get(a.id) ?? []) {
      if (step.asset.id !== a.id) continue;
      if (step.state === "read") join("agent:" + step.event.agent, a.id, "Read", "Read by");
      if (step.state === "edited") join("agent:" + step.event.agent, a.id, "Edited", "Edited by");
      if (step.state === "cited") join("agent:" + step.event.agent, a.id, "Cited", "Cited by");
    }
  }
  for (const agent of capabilities?.agents ?? []) {
    const id = "agent:" + agent.id;
    nodes.push({ id, title: names.get(agent.id) ?? agent.id, kind: "agent", section: "agents", activity: activity.get(id) });
    for (const skill of agent.skills) join(id, "skill:" + skill, "Assigned skill", "Assigned to");
    for (const tool of agent.tools) join(id, "tool:" + tool, "Assigned tool", "Assigned to");
  }
  for (const skill of capabilities?.skills ?? []) {
    const id = "skill:" + skill.id;
    nodes.push({
      id, title: skill.name, kind: "skill", section: "armory", source: skill.domain,
      status: skill.saved ? (skill.savedKind === "program" ? "Saved program reference" : "Saved guide") : undefined
    });
    for (const t of skill.allowedTools) join(id, "tool:" + t, "Allowed tool", "Allowed by");
  }
  for (const tool of capabilities?.tools ?? []) {
    nodes.push({
      id: "tool:" + tool.id, title: tool.name, kind: "tool", section: "armory", source: tool.domain,
      status: tool.state === "UNAVAILABLE" ? "Unavailable" : "Available"
    });
  }
  return { ...orbitGraph(nodes, sections, links), work: work.sort((a, b) => b.event - a.event), omitted: metadata?.omitted };
}

export interface OrbitFilter { term?: string; section?: string; kind?: OrbitKind }
export function selectOrbit(graph: OrbitGraph, { term, section, kind }: OrbitFilter) {
  const words = term?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const matches = [...graph.nodes.values()].filter(n =>
    (!section || n.section === section || n.sharedWith?.includes(section)) && (!kind || kind === n.kind)
    && words.every(w => n.searchable?.includes(w)));
  // A saved date is a browsing hint only. A corrected source stays reachable.
  matches.sort((a, b) => Number(!!a.revised) - Number(!!b.revised) ||
    weight[a.kind] - weight[b.kind] || lexical(b.recordedAt ?? "", a.recordedAt ?? ""));
  if (words.length) {
    const score = (n: OrbitNode) => n.title.toLowerCase() === words.join(" ") ? 0 :
      words.every(w => n.title.toLowerCase().includes(w)) ? 1 : 2;
    matches.sort((a, b) => score(a) - score(b));
  }
  return matches;
}
export const TRACE_LIMIT = 4;
const bridgeCost: Record<OrbitKind, number> = {
  decision: 0, note: 0, file: 0, skill: 1, agent: 2, tool: 2, project: 3, folder: 4
};

// Only traverse named relationships, never section or title similarity.
// Complete each distance level so ties can prefer a specific source over
// a common folder. The result is a navigable route, not a causal assertion.
export function traceOrbit(graph: OrbitGraph, from: string) {
  const paths = new Map<string, string[]>();
  if (!graph.nodes.has(from)) return paths;
  let layer = new Map([[from, { route: [from], cost: 0 }]]);
  for (let i = 0; i < TRACE_LIMIT && layer.size; i++) {
    const next = new Map<string, { route: string[]; cost: number }>();
    for (const [id, step] of layer) {
      const cost = step.cost + bridgeCost[graph.nodes.get(id)!.kind];
      for (const edge of graph.byId.get(id) ?? []) {
        if (edge.id === from || paths.has(edge.id)) continue;
        const best = next.get(edge.id);
        if (best && best.cost <= cost) continue;
        next.set(edge.id, { route: [...step.route, edge.id], cost });
      }
    }
    for (const [id, step] of next) paths.set(id, step.route);
    layer = next;
  }
  return paths;
}
