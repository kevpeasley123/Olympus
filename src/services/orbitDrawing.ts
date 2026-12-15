import { atmosphere, background, createOmega, disk, lights, radial, rand, skyLights, stamp, stroke, tints } from "./orbitArt";
import { projectRadius } from "./orbitPalette";
import { pulseProgress, type OrbitWork, type OrbitGraph, type OrbitNode } from "./orbitGraph";
import { TAU, type Point, type Pose, applyPose, clamp, clearCore, layoutOrbit, orbitFlight, orbitMembers, perspective, visibleStars } from "./orbitLayout";

export type MapPick =
  | { type: "home"; resetOnly?: boolean }
  | { type: "star"; id: string };

type XY = { x: number; y: number; z: number; scale: number; distance: number };
type Mark = {
  id: string; point: Point; item: OrbitNode; leader: boolean; count: number;
  travel?: ReturnType<typeof orbitFlight>; screen: XY; radius: number; hit: boolean; selected: boolean;
};
export type OrbitView = { path?: string[]; scope?: string; focus?: string; section?: string; selected: Set<string> | null; panel: boolean };
const rgba = (color: string, a: number) => color + Math.round(255 * clamp(a, 0, 1)).toString(16).padStart(2, "0");
const xy = (): XY => ({ x: 0, y: 0, z: 0, scale: 0, distance: 0 });
const station = (id: string): MapPick => ({ type: "star", id });
const arc = (x: number, y: number, radius: number) => {
  const p = new Path2D(); p.arc(x, y, radius, 0, TAU); return p;
};

// The seeded shell in pantheonGalaxy, with y flipped for the canvas coordinate system.
// These 2,400 particles carry no ids, evidence, input targets or activity.
function dustField() {
  const next = rand(72431);
  return Array.from({ length: 2400 }, (_, i) => {
    const radius = i % 4 === 0 ? .92 + next() * .08 : Math.sqrt(next()), angle = next() * TAU;
    const y = next() * 2 - 1, b = radius * Math.sqrt(1 - y * y);
    return {
      point: { x: b * Math.cos(angle), y: -radius * y, z: b * Math.sin(angle) }, screen: xy(),
      light: .50 + next() * .68, size: (i * 197) % 2400 < 960 ? 1.35 + ((i * 73 + 19) % 101) / 100 * .75 : 1,
      gold: i % 7 === 0, index: i
    };
  });
}

// Static textures can be reused across visits. Keep no graph or vault data.
let metal: HTMLCanvasElement | undefined, halo: HTMLCanvasElement | undefined;
export function orbitDrawing(canvas: HTMLCanvasElement, altar: HTMLImageElement) {
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("No canvas context");
  const c = context;
  const omega = metal ??= createOmega(), aura = halo ??= atmosphere(), dust = dustField();
  let backdrop: HTMLCanvasElement;
  let pixelRatio = 0, width = 0, height = 0, cx = 0, cy = 0, R = 0, scale = 1;
  let graph: OrbitGraph, view: OrbitView;
  let browseLinks = false;
  let positions: Map<string, Point>, members: ReturnType<typeof orbitMembers>;
  let stars: Mark[] = [];
  let edges: { a: Mark; b: Mark; work?: OrbitWork }[] = [];
  let hover: MapPick | null = null;
  let now = 0, matrix: Pose;
  function resize(w: number, h: number, ratio: number) {
    const dpr = clamp(ratio, 1, 2);
    if (w === width && h === height && dpr === pixelRatio) return false;
    pixelRatio = dpr;
    width = Math.max(1, w); height = Math.max(1, h);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    backdrop = background(altar, width, height, dpr);
    return true;
  }
  function update(next: OrbitGraph, active: OrbitView, animate = false) {
    const previous = animate ? new Map(stars.map(m => [m.id, m.point])) : undefined;
    if (graph !== next) {
      graph = next; positions = layoutOrbit(graph); members = orbitMembers(graph);
    }
    view = active;
    const shown = visibleStars(graph, view.selected, view.focus);
    const byId = new Map<string, Mark>();
    for (const id of shown) {
      const item = graph.nodes.get(id)!;
      const group = members.get(item.section)!;
      const origin = previous?.get(id), target = positions.get(id)!;
      const mark = {
        id, point: target, item, travel: origin ? orbitFlight(origin, target) : undefined,
        leader: group[0]?.id === id, count: group.length,
        screen: xy(), radius: 0, hit: true, selected: !view.selected || view.selected.has(id)
      };
      byId.set(id, mark);
    }
    stars = [...byId.values()];
    const chosen: typeof edges = [], others: typeof edges = [];
    // In the linked view only draw the links being browsed. Filing lines
    // from every record to the project would obscure the source groups.
    const linkedCenters = new Set(graph.sections.filter(s => s.linked).map(s => s.anchor));
    const center = graph.sections.find(s => s.id === view.section && s.linked)?.anchor;
    browseLinks = !!linkedCenters.size && !view.selected;
    for (const { from, to } of graph.links) {
      const a = byId.get(from), b = byId.get(to);
      if (!a || !b || !a.selected || !b.selected) continue;
      if (!view.focus && linkedCenters.size) {
        if (center && from !== center && to !== center) continue;
        const member = (n: OrbitNode, id: string) => n.section === id || n.sharedWith?.includes(id);
        if (!(linkedCenters.has(from) && member(b.item, a.item.section)) &&
          !(linkedCenters.has(to) && member(a.item, b.item.section))) continue;
      }
      if (view.path && Math.abs(view.path.indexOf(from) - view.path.indexOf(to)) !== 1) continue;
      const work = graph.work.find(e => e.actor === from && e.target === to);
      if (work || view.focus === from || view.focus === to) chosen.push({ a, b, work });
      else if (others.length < 1050) others.push({ a, b });
    }
    edges = chosen.concat(others);
    reflection = undefined;
  }

  function project(point: Point, out: XY) {
    const rotated = applyPose(point, matrix);
    const s = perspective(rotated.z);
    out.x = cx + rotated.x * s * R; out.y = cy + rotated.y * s * R;
    out.z = rotated.z; out.scale = s;
    out.distance = Math.hypot(rotated.x, rotated.y) * s;
  }
  function loop(lon: number, lat: number, radius: number, opacity: number, front: boolean, color: string) {
    const sin = Math.sin(lon), cos = Math.cos(lon), sn = Math.sin(lat), cs = Math.cos(lat);
    const p = new Path2D(), q = xy(); let segment = false;
    for (let j = 0; j <= 150; j++) {
      const theta = TAU * j / 150, u = radius * Math.cos(theta), v = radius * Math.sin(theta);
      project({ x: u * cos - v * sn * sin, y: u * sin + v * sn * cos, z: v * cs }, q);
      if ((q.z >= 0) !== front) { segment = false; continue }
      if (segment) p.lineTo(q.x, q.y); else p.moveTo(q.x, q.y);
      segment = true;
    }
    stroke(c, p, .78, rgba(color, opacity));
  }
  function drawDepth(front: boolean) {
    const ctx = c;
    loop(-.32, .39, 1.12, front ? .46 : .17, front, "#70ade5");
    loop(.53, .28, 1.062, front ? .41 : .21, front, "#e7b476");
    loop(-1.07, .55, 1.034, front ? .24 : .1, front, "#859dc9");
    ctx.globalCompositeOperation = "lighter";
    for (const { screen: p, light, size, gold, index } of dust) {
      if ((p.z >= 0) !== front) continue;
      const k = size * p.scale * scale;
      const a = (.42 + .21 * p.z) * light * clamp((p.distance - .19) * 4.8, .05, 1);
      ctx.globalAlpha = clamp(a * (.94 + .06 * Math.sin(now * .89 + index * 24.21)) * (view.selected ? .59 : 1), 0, 1);
      if (size > 1) stamp(ctx, skyLights[gold ? 1 : index % 5 === 0 ? 2 : 0], p.x, p.y, k * (index % 19 === 1 ? 14 : 7.35));
      else { ctx.fillStyle = gold ? "#ffcf83" : "#abdeff"; ctx.fillRect(p.x - .5 * k, p.y - .5 * k, 1.24 * k, 1.24 * k) }
    }
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
  }
  function highlighted(m: Mark) {
    return view.focus === m.id || hover?.type === "star" && hover.id === m.id;
  }
  // A decorative reflection along a displayed relationship. The renderer never
  // synthesizes an event. Follow live screen coordinates as the sphere turns.
  type Reflection = { a: Mark; b: Mark; start: number; period: number; reverse: boolean };
  let reflection: Reflection | undefined;
  let nextLight = .74;
  let lastLink = "";
  function chooseLight(enabled: boolean) {
    if (!enabled || view.panel || hover || graph.work.length || canvas.dataset.lights !== 'on') {
      reflection = undefined;
      nextLight = now + .7;
      return;
    }
    if (reflection && now >= reflection.start + reflection.period) reflection = undefined;
    if (reflection || now < nextLight || !edges.length) return;
    nextLight = now + .4;
    // Reservoir selection avoids allocating a new list every frame. Reject
    // foreshortened arcs and chords through the central glyph.
    let count = 0, chosen: Reflection | undefined;
    for (const { a,b,work } of edges) {
      if (work || a.travel || b.travel || a.item.activity || b.item.activity) continue;
      if (a.item.kind==='agent'||b.item.kind==='agent') continue;
      const A=a.screen, B=b.screen;
      const dx=B.x-A.x, dy=B.y-A.y, length=Math.hypot(dx,dy);
      if (length < R*.27 || length > R*1.38 || A.z+B.z < -.48 || Math.min(A.distance,B.distance)<.46) continue;
      const u = clamp(((cx-A.x)*dx+(cy-A.y)*dy)/(length*length),0,1);
      if (Math.hypot(A.x+dx*u-cx,A.y+dy*u-cy)<.44*R) continue;
      if (Math.min(A.x,B.x,A.y,B.y)<24 || Math.max(A.x,B.x)>width-24 || Math.max(A.y,B.y)>height-24) continue;
      if (lastLink === a.id+'\0'+b.id && edges.length > 1) continue;
      count++;
      if (Math.random() * count >= 1) continue;
      chosen = { a,b,start:now,period:clamp(.32+.39*length/R,.43,.82),reverse:Math.random()<.5 };
    }
    if (!chosen) return;
    lastLink = chosen.a.id+'\0'+chosen.b.id;
    reflection=chosen;
    nextLight=now+chosen.period+.78+Math.random()*1.66;
  }
  function glint(a:Mark,b:Mark,mid:XY) {
    const light=reflection;
    if (!light || light.a!==a || light.b!==b) return;
    const t=(now-light.start)/light.period;
    if(t<0 || t>1) return;
    const A=light.reverse?b.screen:a.screen, B=light.reverse?a.screen:b.screen;
    const pos=(v:number) => {
      const u=1-v;
      return [u*u*A.x+2*u*v*mid.x+v*v*B.x,u*u*A.y+2*u*v*mid.y+v*v*B.y] as const;
    };
    const tail=clamp(60*scale/Math.max(1,Math.hypot(A.x-B.x,A.y-B.y)),.115,.46);
    const head=t*(1+tail*.42);
    const [x,y]=pos(Math.min(1,head));
    const envelope=Math.min(1,t*7,(1-t)*6);
    const lightScale=clamp(scale,.8,1.38);
    c.save();
    c.globalCompositeOperation="lighter";
    c.lineCap="round";
    for (let i=0;i<14;i++) {
      const v=head-tail*i/14, w=Math.max(0,v-tail/14);
      if(v<=0||w>=1)continue;
      const path=new Path2D();
      path.moveTo(...pos(w));path.lineTo(...pos(Math.min(v,1)));
      const f=(1-i/14);
      c.globalAlpha=envelope*f*f;
      stroke(c,path,7*lightScale*f,"#5361ce80");
      stroke(c,path,(.7+1.75*f)*lightScale,"#aecbff");
    }
    c.globalAlpha=envelope;
    stamp(c,skyLights[0],x,y,45*lightScale);
    stamp(c,skyLights[2],x,y,21*lightScale);
    disk(c,x,y,1.85*lightScale,"#ffffff");
    c.restore();
  }

  function drawLinks(front: boolean, pulse: boolean) {
    const ctx = c;
    const at = pulse ? Date.now() : 0;
    for (const { a, b, work } of edges) {
      const A = a.screen, B = b.screen, z = (A.z + B.z) * .5;
      if ((z >= 0) !== front) continue;
      const traced = hover?.type === "star" && (hover.id === a.id || hover.id === b.id);
      const mute = hover?.type === "star" && !traced && hover.id !== view.focus;
      const strong = traced || (!mute && (!!view.path || highlighted(a) || highlighted(b)));
      const d = Math.hypot(A.x - B.x, A.y - B.y) / R;
      const cross = a.item.section !== b.item.section;
      const degree = Math.max(graph.byId.get(a.id)?.length ?? 0, graph.byId.get(b.id)?.length ?? 0);
      const density = Math.min(1, Math.sqrt(15 / Math.max(1, degree)));
      let alpha = (strong ? .87 : (cross ? .16 : .38) * (.91 + .65 * z)) * density;
      if (view.path && !mute) alpha = .92;
      if (traced) alpha = .98 * density;
      if (mute) alpha *= .36;
      if (!strong && d > 1.4) alpha *= .48;
      if (!strong && !view.selected && cross) alpha *= .47;
      if (!strong && Math.min(A.distance, B.distance) < .3) alpha *= .12;
      const color = tints[(highlighted(b) ? b : a).item.kind];
      const ratio = .5 + .155 * d * d;
      const mid = xy();
      project({ x: (a.point.x + b.point.x) * ratio, y: (a.point.y + b.point.y) * ratio, z: (a.point.z + b.point.z) * ratio }, mid);
      if (strong) {
        const bend = clearCore(A.x - cx, A.y - cy, B.x - cx, B.y - cy, R * .365);
        if (bend) { mid.x = cx + bend.x; mid.y = cy + bend.y }
      }
      const path = new Path2D(); path.moveTo(A.x, A.y); path.quadraticCurveTo(mid.x, mid.y, B.x, B.y);
      if (traced && density > .55) stroke(ctx, path, 5, rgba("#ffca6a", .2));
      else if (strong && density > .6) stroke(ctx, path, 4, rgba(color, .13));
      stroke(ctx, path, traced ? 2.1 : strong ? 1.35 : .8, rgba(traced ? "#ffd480" : strong ? "#fff1ce" : color, alpha));
      if (reflection) glint(a,b,mid);
      if (work && pulse) {
        const t = pulseProgress(work, at);
        if (t === null) continue;
        const u = 1 - t;
        const x = u * u * A.x + 2 * u * t * mid.x + t * t * B.x, y = u * u * A.y + 2 * u * t * mid.y + t * t * B.y;
        const read = work.state === "read";
        ctx.globalAlpha = Math.min(1, 6 * u);
        stroke(ctx, path, 1.65, read ? "#ffe5a3" : "#84eaff");
        stamp(ctx, skyLights[read ? 1 : 2], x, y, 64);
        disk(ctx, x, y, 2.7, "#fffbe9");
        ctx.globalAlpha = 1;
      }
    }
  }
  function drawMark(m: Mark) {
    const ctx = c, p = m.screen;
    const active = highlighted(m), tint = tints[m.item.kind], light = lights.get(tint)!;
    const kind = m.item.kind;
    const family = kind === "project", busy = !!m.item.activity;
    const crowded = m.count > 44;
    const base = family ? projectRadius(m.item.projectSize ?? 0) :
      kind === "agent" ? 8 : kind === "decision" ? 5.6 : kind === "skill" ? 4.7 :
      kind === "tool" ? 4.2 : kind === "folder" ? 4 : kind === "file" ? 2 :
      m.leader && view.scope ? 6.5 : crowded ? 2.1 : 3.1;
    // The size scale is independent of activity. A fine ring indicates
    // selection so that a chosen small project never looks like a large one.
    const detail = !!view.selected && m.selected && !crowded;
    const size = Math.max(base, active || busy ? 5 : detail ? 3 : 0)
      * (family ? 1 + .048 * p.z : p.scale) * scale;
    const fog = clamp((p.distance - .315) * 8, 0, 1);
    const far = clamp(.81 + .44 * p.z, .38, 1);
    m.radius = size;
    m.hit = m.selected && fog > .3;
    const peripheral = browseLinks && m.item.section === "links/unassigned";
    ctx.globalAlpha = clamp((active ? 1 : m.selected ? far * (peripheral ? .32 : 1) : .11) * fog, 0, 1);
    if (kind === "decision") {
      stamp(ctx, light.spark, p.x, p.y, size * 8);
      const diamond = new Path2D();
      diamond.moveTo(p.x, p.y - size * 1.24); diamond.lineTo(p.x + size, p.y);
      diamond.lineTo(p.x, p.y + size * 1.24); diamond.lineTo(p.x - size, p.y); diamond.closePath();
      ctx.fillStyle = tint; ctx.fill(diamond); stroke(ctx, diamond, .8, "#ffdee7");
      disk(ctx, p.x, p.y, size * .32, "#fff1f2");
    } else if (size < 4.3 * scale && !family) {
      stamp(ctx, light.spark, p.x, p.y, size * 7.5);
      disk(ctx, p.x, p.y, size * .9, tint);
      disk(ctx, p.x, p.y, size * .44, "#e3faff");
    } else {
      stamp(ctx, light.spark, p.x, p.y, size * (family ? 6.8 : 7.7));
      stamp(ctx, light.orb, p.x, p.y, size * 5);
      if (family || kind === "agent" || m.leader && view.scope) {
        stroke(ctx, arc(p.x, p.y, size * 1.28), .95, tint + "be");
        stamp(ctx, skyLights[2], p.x - size * .52, p.y - size * .63, size * 2.15);
      }
    }
    if (active) stroke(ctx, arc(p.x, p.y, Math.max(12, size * 1.55)), 1.25, "#fff2c4");
    if (busy) {
      const r = Math.max(16, size * 1.77) + 1.6 * Math.sin(now * 2);
      stroke(ctx, arc(p.x, p.y, r), 1.5, "#ffcd7b");
    }
    ctx.globalAlpha = 1;
  }

  function fly(progress: number) {
    for (const star of stars) {
      if (!star.travel) continue;
      star.point = star.travel(progress);
      if (progress >= 1) star.travel = undefined;
    }
  }
  function paint(pose: Pose, zoom: number, clock: number, current: MapPick | null, pulse = false) {
    matrix = pose; hover = current; now = clock;
    const stacked = view.panel && width <= 680;
    const rail = !view.panel || stacked ? 0 : (width >= 890 ? Math.min(355, width * .278) : Math.min(330, width * .406)) + width * .03 + 14;
    const right = width - rail;
    R = Math.min(height * (stacked ? .174 : .327), width * (width > 890 ? .257 : .405), right * .39) * zoom;
    cx = rail ? Math.min(width * .5, Math.max(right * .5, right - R * .99)) : width * .5;
    cy = height * (stacked ? .268 : .441); scale = clamp(R / 298, .64, 1.48);
    c.drawImage(backdrop, 0, 0, width, height);
    stamp(c, aura, cx, cy, R * 2.64);
    for (const p of dust) project(p.point, p.screen);
    for (const m of stars) project(m.point, m.screen);
    stars.sort((a, b) => a.screen.z - b.screen.z);
    for (const m of stars) {
      if (!m.leader || !m.selected) continue;
      const p = m.screen, t = tints[m.item.kind];
      radial(c, p.x, p.y, R * .41 * p.scale, [[0, rgba(t, .12 + .075 * p.z)], [1, t + "00"]]);
    }
    chooseLight(pulse);
    drawDepth(false); drawLinks(false, pulse);
    for (const m of stars) if (m.screen.z < 0) drawMark(m);
    radial(c, cx, cy, R * .46, [[0, "#060916"], [.45, "#060917ee"], [1, "#02081700"]]);
    drawLinks(true, pulse); drawDepth(true);
    radial(c, cx, cy, R * .295, [[0, "#080718f2"], [.78, "#0b0a16dd"], [1, "#07102000"]]);
    stamp(c, omega, cx, cy, R * 1.425);
    for (const m of stars) if (m.screen.z >= 0) drawMark(m);
  }

  function pick(x: number, y: number): MapPick | null {
    if (Math.hypot(x - cx, y - cy) < R * .26) return { type: "home" };
    let best = 1, hit: MapPick | null = null;
    for (let i = stars.length - 1; i >= 0; i--) {
      const m = stars[i];
      if (!m.hit) continue;
      const d = Math.hypot(x - m.screen.x, y - m.screen.y) / Math.max(6, m.radius * 1.16);
      if (d < best) { hit = station(m.id); best = d }
    }
    return hit;
  }
  return { update, resize, paint, pick, fly, point: (id: string) => positions.get(id), radius: () => R };
}
