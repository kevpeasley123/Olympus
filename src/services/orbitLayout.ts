import type { OrbitGraph, OrbitNode } from "./orbitGraph";

export interface Point { x: number; y: number; z: number }
export type Pose = readonly number[];
export const home: Pose = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const PERIOD = 44;
const FOCUS_PERIOD = 68;
export const perspective = (z: number) => 1 / (1 - .255 * z);
export const STAR_LIMIT = 620;
export const TAU = 2 * Math.PI;
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(x, b));
const length = (p: Point) => Math.hypot(p.x, p.y, p.z);
const times = (p: Point, k: number): Point => ({ x: p.x * k, y: p.y * k, z: p.z * k });
const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const cross = (a: Point, b: Point): Point => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const unit = (p: Point) => times(p, 1 / (length(p) || 1));
const up = { x: 0, y: 1, z: 0 };
const axis = unit({ x: .145, y: 1, z: -.17 });
export function applyPose(p: Point, m: Pose): Point {
  return {
    x: m[0] * p.x + m[1] * p.y + m[2] * p.z,
    y: m[3] * p.x + m[4] * p.y + m[5] * p.z,
    z: m[6] * p.x + m[7] * p.y + m[8] * p.z
  };
}

// Accumulate rigid rotations rather than rotating the 2D projection.
// During inspection the sightline through Ω and the selected star is the axis.
export function rotate(m: Pose, around: Point, radians: number): Pose {
  if (!radians || length(around) < 1e-10) return m;
  const { x, y, z } = unit(around), c = Math.cos(radians), s = Math.sin(radians), t = 1 - c;
  const rotation = [
    t * x * x + c, t * x * y - z * s, t * x * z + y * s,
    t * x * y + z * s, t * y * y + c, t * y * z - x * s,
    t * x * z - y * s, t * y * z + x * s, t * z * z + c
  ];
  return rotation.map((_, i) => {
    const a = i - i % 3, b = i % 3;
    return rotation[a] * m[b] + rotation[a + 1] * m[3 + b] + rotation[a + 2] * m[6 + b];
  });
}
export function orbitTurn(m: Pose, seconds: number, selected?: Point): Pose {
  return rotate(m, selected ? applyPose(selected, m) : axis, seconds * TAU / (selected ? FOCUS_PERIOD : PERIOD));
}
export function focusTurn(start: Pose, chosen: Point, amount: number, spin = 0): Pose {
  if (!amount) return start;
  const v = unit(applyPose(chosen, start));
  const dest = unit({ x: -.66, y: -.35, z: .68 });
  const normal = cross(v, dest);
  const angle = Math.atan2(length(normal), v.x * dest.x + v.y * dest.y + v.z * dest.z);
  const aligned = rotate(start, length(normal) < 1e-9 ? cross(v, up) : normal, amount * angle);
  return spin ? rotate(aligned, applyPose(chosen, aligned), amount * spin) : aligned;
}

// Carry a star along the shorter spherical arc into a new grouping. Linear
// interpolation across the sphere would send opposite stars through Ω.
export function orbitFlight(from: Point, to: Point) {
  const a = unit(from), b = unit(to), r0 = length(from), r1 = length(to);
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1);
  const perpendicular = plus(b, times(a, -dot));
  const angle = Math.atan2(length(perpendicular), dot);
  const tangent = length(perpendicular) > 1e-8 ? unit(perpendicular) :
    unit(cross(a, Math.abs(a.y) < .9 ? up : { x: 1, y: 0, z: 0 }));
  return (t: number) => {
    if (t <= 0) return from;
    if (t >= 1) return to;
    const r = r0 + t * (r1 - r0);
    return plus(times(a, Math.cos(angle * t) * r), times(tangent, Math.sin(angle * t) * r));
  };
}

const seats = [
  [-.65, -.58, .49], [.68, -.54, .49], [-.74, .48, .47], [.65, .6, .48],
  [-.96, -.08, -.26], [.94, .04, -.31], [-.1, -.88, -.46], [.11, .87, -.49],
  [-.55, .26, -.79], [.42, -.52, -.75], [.25, -.64, .73], [-.19, .66, .72]
];
const golden = Math.PI * (3 - Math.sqrt(5));
function seat(index: number) {
  const xyz = seats[index];
  if (xyz) return unit({ x: xyz[0], y: xyz[1], z: xyz[2] });
  const y = ((index * .754877666) % 1) * 1.86 - .93, b = Math.sqrt(1 - y * y);
  return { x: b * Math.cos(index * golden), y, z: b * Math.sin(index * golden) };
}
function hash(id: string) {
  let value = 2166136261;
  for (let i = 0; i < id.length; i++)value = Math.imul(value ^ id.charCodeAt(i), 16777619);
  return (value >>> 0) / 4294967296;
}
export function orbitMembers(graph: OrbitGraph) {
  const sets = new Map<string, OrbitNode[]>(graph.sections.map(s => [s.id, []]));
  for (const n of graph.nodes.values()) sets.get(n.section)?.push(n);
  for (const section of graph.sections) sets.get(section.id)!.sort((a, b) => {
    const rank = (n: OrbitNode) => n.id === section.anchor ? 0 : n.kind === "file" || n.kind === "folder" ? 3 : 2;
    return rank(a) - rank(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
  return sets;
}

// Stable local coordinate frames separate the threads. Only explicit neighbors
// bias a star toward another region, never its label or arrival time.
export function layoutOrbit(graph: OrbitGraph): Map<string, Point> {
  const points = new Map<string, Point>();
  const sets = orbitMembers(graph);
  const groups = [...graph.sections];
  // Balance date buckets across both sides without moving project seats.
  if (groups[0]?.id.startsWith("thread/")) groups.sort((a, b) => sets.get(b.id)!.length - sets.get(a.id)!.length);
  for (const [i, section] of groups.entries()) {
    const center = seat(i), east = unit(cross(up, center)), north = unit(cross(center, east));
    const members = sets.get(section.id)!;
    const spread = clamp(.71 * Math.sqrt(8 / Math.max(8, graph.sections.length)), .28, .71);
    const project = members[0]?.kind === "project";
    members.forEach(({ id, kind }, j) => {
      if (j === 0) { points.set(id, times(center, .84)); return }
      const t = (hash(id + " phase") + hash(section.id)) * TAU, f = hash(id + " depth");
      // The local tangent plane stays fixed as the camera moves. Memories
      // form a compact cloud with room for the parent orb. Files sit farther out.
      const memory = kind === "note" || kind === "decision";
      const spacing = Math.sqrt(hash(id + " spacing"));
      const ring = project && memory ? .15 + .24 * spacing :
        project ? .41 + .16 * spacing : spread * (.26 + .69 * spacing);
      const p = plus(center, plus(times(east, ring * Math.cos(t)), times(north, ring * Math.sin(t))));
      points.set(id, times(unit(p), project && memory ? .78 + .12 * f : .67 + .32 * f));
    });
  }
  const result = new Map<string, Point>();
  for (const [id, p] of points) {
    const n = graph.nodes.get(id)!;
    const anchor = sets.get(n.section)?.[0]?.id;
    const targets = graph.byId.get(id) ?? [];
    if (anchor === id || !targets.length || n.kind === "note" || n.kind === "decision") { result.set(id, p); continue }
    let k = 0, mean = { x: 0, y: 0, z: 0 };
    for (const { id: other } of targets) {
      const b = points.get(other);
      if (!b) continue;
      const w = n.section === graph.nodes.get(other)?.section ? 1 : 1.6;
      mean = plus(mean, times(b, w)); k += w;
    }
    const alpha = k > 0 ? .13 : 0;
    result.set(id, plus(times(p, 1 - alpha), times(mean, alpha / (k || 1))));
  }
  return result;
}

// All items stay searchable. Preserve section anchors, active work, direct
// relationships and an explicit selection before sampling a crowded map.
export function visibleStars(graph: OrbitGraph, selected: ReadonlySet<string> | null, focus?: string) {
  const keep = new Set<string>();
  const add = (id?: string) => { if (id && keep.size < STAR_LIMIT && graph.nodes.has(id)) keep.add(id) };
  add(focus);
  for (const s of graph.sections) add(s.anchor);
  for (const n of graph.nodes.values()) if (n.activity) add(n.id);
  if (selected) for (const id of selected) add(id);
  if (graph.nodes.size <= STAR_LIMIT) { for (const id of graph.nodes.keys()) add(id); return keep }
  const lists = [...orbitMembers(graph).values()];
  for (let i = 0; keep.size < STAR_LIMIT; i++) {
    let found = false;
    for (const list of lists) if (i < list.length) { found = true; add(list[i].id) }
    if (!found) break;
  }
  return keep;
}
// For a selected chord that would cross Ω, choose the smallest outward
// quadratic bend that clears the disk. Coordinates are relative to Ω.
export function clearCore(ax: number, ay: number, bx: number, by: number, r: number) {
  const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy);
  if (d < 1e-6) return;
  const nx = -dy / d, ny = dx / d;
  const signed = nx * ax + ny * ay, offset = Math.abs(signed);
  const start = -(ax * dx + ay * dy) / d;
  if (offset >= r || start <= 0 || start >= d) return;
  let rise = 0;
  for (let i = 1; i < 32; i++) {
    const t = i / 32, x = d * t - start, yy = r * r - x * x;
    if (yy > 0) rise = Math.max(rise, (Math.sqrt(yy) - offset) / (2 * t * (1 - t)));
  }
  const lift = Math.min(r * 3.2, rise * 1.045) * (signed < 0 ? -1 : 1);
  return { x: (ax + bx) * .5 + lift * nx, y: (ay + by) * .5 + lift * ny };
}

// Choose a camera approach around a pinned star. Favor a clear look at the
// links both on arrival and two seconds into rotation. No object is moved
// independently. Bound work on hub notes and never run this per frame.
export function focusAngle(start: Pose, chosen: Point, others: readonly Point[]) {
  if (!others.length) return 0;
  const neighbors = [chosen, ...others.slice(0, 24)];
  const base = focusTurn(start, chosen, 1);
  const axis = applyPose(chosen, base);
  function clarity(spin: number) {
    const pose = rotate(base, axis, spin);
    const screen = neighbors.map(p => {
      const v = applyPose(p, pose);
      const scale = perspective(v.z);
      return { x: v.x * scale, y: v.y * scale, z: v.z };
    });
    let score = 0;
    for (let i = 1; i < screen.length; i++) {
      const p = screen[i];
      const radius = Math.hypot(p.x, p.y);
      if (radius <= .35) continue;
      let space = .19;
      for (let j = 0; j < screen.length; j++) {
        if (j === i) continue;
        space = Math.min(space, Math.hypot(p.x - screen[j].x, p.y - screen[j].y));
      }
      const clear = clamp((radius - .35) / .10, 0, 1);
      score += clear * (.46 + .54 * space / .19 + .14 * p.z);
    }
    return score;
  }
  let angle = 0, best = -Infinity;
  for (let i = -15; i <= 15; i++) {
    const spin = i * TAU / 36;
    const score = clarity(spin) + .6 * clarity(spin + 2 * TAU / FOCUS_PERIOD)
      - Math.abs(spin) * .045 * neighbors.length;
    if (score > best) {
      angle = spin;
      best = score;
    }
  }
  return angle;
}
