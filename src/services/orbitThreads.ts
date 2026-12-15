import { orbitGraph, selectOrbit, type OrbitGraph, type OrbitNode, type OrbitSection } from "./orbitGraph";

export const THREAD_THRESHOLD = 18;

export function threadSizes(graph: OrbitGraph) {
  const sizes = new Map<string, number>();
  for (const n of graph.nodes.values()) {
    for (const id of [n.section, ...(n.sharedWith ?? [])]) sizes.set(id, (sizes.get(id) ?? 0) + 1);
  }
  return sizes;
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const names = {
  project: "Project", decision: "Decisions", note: "Notes", file: "Files", folder: "Folders",
  skill: "Skills", tool: "Tools", agent: "Agents", Session: "Sessions", Research: "Research",
  Reconciliation: "Reconciliations", shared: "Shared", undated: "Undated", earlier: "Earlier"
};
type Key = keyof typeof names;
const byKind = (n: OrbitNode): Key => n.sharedWith?.length ? "shared" :
  n.category === "Research" || n.category === "Session" || n.category === "Reconciliation" ? n.category : n.kind;
const monthOf = (n: OrbitNode) => n.recordedAt?.match(/^\d{4}-(?:0[1-9]|1[0-2])-/)?.[0].slice(0, 7);
const newestFirst = (a: string, b: string) => a > b ? -1 : a < b ? 1 : 0;

/** A closer view rearranges the original stars. Groups have labels, never
 * invented nodes or edges. Opening a star restores its cross-project links. */
export function threadOrbit(graph: OrbitGraph, id: string): OrbitGraph | null {
  const members = selectOrbit(graph, { section: id });
  if (members.length < THREAD_THRESHOLD) return null;
  const sessions = members.filter(n => byKind(n) === "Session");
  const buckets = sessions.length > 30 ?
    [...new Set(sessions.map(monthOf).filter((s): s is string => !!s))].sort(newestFirst).slice(0, 6) : [];
  const order: Map<string, string> = new Map();
  for (const key of Object.keys(names) as Key[]) {
    if (key === "Session" && buckets.length) {
      for (const stamp of buckets) order.set(stamp, months[Number(stamp.slice(-2)) - 1] + " " + stamp.slice(0, 4));
    } else order.set(key, names[key]);
  }
  const groups = new Map<string, OrbitNode[]>();
  for (const n of members) {
    let key: string = byKind(n);
    if (key === "Session" && buckets.length) {
      const month = monthOf(n);
      key = !month ? "undated" : buckets.includes(month) ? month : "earlier";
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(n);
  }
  if (groups.size < 2) return null;
  const nodes: OrbitNode[] = [];
  const sections = [];
  for (const [key, title] of order) {
    const entries = groups.get(key);
    if (!entries) continue;
    const section = "thread/" + id + "/" + key;
    sections.push({ id: section, title, anchor: entries[0].id });
    for (const n of entries) nodes.push({ ...n, section, sharedWith: undefined });
  }
  return regroup(graph, nodes, sections);
}

export interface TitleTopic { label: string; ids: Set<string> }
const words = (s: string) => s.match(/[\p{L}\p{M}]+/gu) ?? [];
const common = "this that with from into through about than using when after before under next first these those where your have been some more session record project entry notes update status review handoff work development saved checkpoint result phase".split(" ");

/** A shortcut to a literal title search, not a claim about what a note means.
 * Keep a frequent pair over its component words when the hits mostly overlap. */
export function titleTopics(items: Iterable<OrbitNode>, project: string): TitleTopic[] {
  const documents = [...items].filter(n => n.kind === "note" || n.kind === "decision");
  if (documents.length < THREAD_THRESHOLD) return [];
  const skip = new Set([...common, ...words(project.toLowerCase())]);
  const options = new Map<string, TitleTopic>();
  for (const n of documents) {
    let previous = "";
    for (const word of words(n.title)) {
      if (word.length < 4 || word.length > 23 || skip.has(word.toLowerCase())) { previous = ""; continue }
      for (const label of previous ? [word, previous + " " + word] : [word]) {
        if (label.length > 28) continue;
        const key = label.toLowerCase();
        const option = options.get(key) ?? { label, ids: new Set<string>() };
        if (label < option.label) option.label = label;
        option.ids.add(n.id);
        options.set(key, option);
      }
      previous = word;
    }
  }
  const score = (t: TitleTopic) => t.ids.size * (t.label.includes(" ") ? 1.22 : 1);
  const candidates = [...options.values()]
    .filter(t => t.ids.size >= 3 && t.ids.size < documents.length * .6)
    .sort((a, b) => score(b) - score(a) || a.label.localeCompare(b.label, "en"));
  const result: TitleTopic[] = [];
  for (const item of candidates) {
    if (result.some(t => {
      let hits = 0;
      for (const id of item.ids) if (t.ids.has(id)) hits++;
      return hits >= .75 * Math.min(t.ids.size, item.ids.size);
    })) continue;
    result.push(item);
    if (result.length === 4) break;
  }
  return result;
}

/** Rebuild the search index and layout without losing additional labels
 * on a single line (a correction can also have a wiki reference). */
function regroup(source: OrbitGraph, nodes: OrbitNode[], sections: OrbitSection[]) {
  const next = orbitGraph(nodes, sections, source.links);
  for (const id of next.nodes.keys()) {
    next.byId.set(id, (source.byId.get(id) ?? []).filter(row => next.nodes.has(row.id)));
  }
  next.work = source.work.filter(step => next.nodes.has(step.target));
  return next;
}

/** Use named records as centers. Every member is one recorded link away
 * from its center. A shared member stays one star with several memberships.
 * A project directory, common folder, or matching title cannot form a group. */
export function linkedThreadOrbit(thread: OrbitGraph): OrbitGraph | null {
  const records = new Map<string, OrbitNode>();
  for (const n of thread.nodes.values()) {
    if (n.kind !== "note" && n.kind !== "decision") continue;
    if (thread.byId.get(n.id)?.some(row => row.label === "Documents")) continue;
    records.set(n.id, n);
  }
  const centers = [...records.values()].map(node => ({
    node,
    ids: [node.id, ...(thread.byId.get(node.id) ?? []).map(n => n.id).filter(id => records.has(id))]
  })).filter(group => group.ids.length >= 3 && !group.node.revised);
  // On a tie prefer a decision, then a recently recorded source. The
  // order only affects where a star sits, never which links it owns.
  centers.sort((a, b) =>
    Number(b.node.kind === "decision") - Number(a.node.kind === "decision") ||
    newestFirst(a.node.recordedAt ?? "", b.node.recordedAt ?? "") ||
    (a.node.id < b.node.id ? -1 : a.node.id > b.node.id ? 1 : 0)
  );
  const membership = new Map<string, string[]>();
  const sections: OrbitSection[] = [];
  while (sections.length < 8) {
    let best: typeof centers[number] | undefined;
    let added = 1;
    for (const candidate of centers) {
      const gain = candidate.ids.reduce((n, id) => n + Number(!membership.has(id)), 0);
      if (gain > added) {
        best = candidate;
        added = gain;
      }
    }
    if (!best) break;
    const anchor = best.node.id;
    const id = "links/" + anchor;
    sections.push({ id, title: best.node.title, anchor, linked: true });
    for (const member of best.ids) {
      const groups = membership.get(member) ?? [];
      if (member === anchor) groups.unshift(id);
      else groups.push(id);
      membership.set(member, groups);
    }
  }
  if (sections.length < 2) return null;
  const other = "links/unassigned";
  const nodes = [...thread.nodes.values()].map(n => {
    const [section, ...sharedWith] = membership.get(n.id) ?? [other];
    return { ...n, section, sharedWith: sharedWith.length ? sharedWith : undefined };
  });
  const rest = nodes.find(n => n.section === other);
  if (rest) sections.push({ id: other, title: "Other stars", anchor: rest.id });
  return regroup(thread, nodes, sections);
}
