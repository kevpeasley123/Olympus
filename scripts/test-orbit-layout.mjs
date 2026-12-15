import { build } from 'esbuild';
import assert from 'node:assert/strict';
const output = await build({ entryPoints: ['src/services/orbitLayout.ts'], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const { home, rotate, orbitFlight, clearCore, applyPose, orbitTurn, focusTurn, focusAngle, layoutOrbit, visibleStars, PERIOD, STAR_LIMIT } = await import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].contents).toString('base64'));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const origin = { x: 0, y: 0, z: 0 }, v = { x: .4, y: .45, z: .7 }, q = { x: -.36, y: -.63, z: .2 };
assert.equal(PERIOD, 44, "The overview rotates at half of its former speed");
assert(dist(applyPose(q,orbitTurn(home,68,v)),q)<1e-6, "A focused turn takes 68 seconds");
const halfway = orbitTurn(home, PERIOD / 2);
assert(dist(applyPose(v, halfway), v) > 1.35);
assert(dist(applyPose(v, orbitTurn(halfway, PERIOD / 2)), v) < .000001);
let pose = home;
for (let i = 0; i < 3600; i++)pose = orbitTurn(pose, 1 / 240, v);
assert(dist(v, applyPose(v, pose)) < .00001);
assert(dist(q, applyPose(q, pose)) > .3);
assert(Math.abs(dist(origin, q) - dist(origin, applyPose(q, pose))) < .000001);
for (const p of [v, q, { x: 0, y: 0, z: -1 }, { x: 1, y: 0, z: 0 }]) {
  const dst = applyPose(p, focusTurn(home, p, 1));
  assert(dst.z > 0 && Math.hypot(dst.x, dst.y) > .3);
  assert.deepEqual(applyPose(p, focusTurn(home, p, 0)), p);
}
const sections = Array.from({ length: 12 }, (_, i) => ({ id: 's' + i, title: 'Area ' + i, anchor: 'n' + i }));
const nodes = new Map(Array.from({ length: 2600 }, (_, i) => ['n' + i, { id: 'n' + i, kind: i < 12 ? 'project' : 'note', title: 'Note ' + i, section: 's' + (i % 12) }]));
const byId = new Map([...nodes.keys()].map(k => [k, []]));
const graph = { nodes, sections, links: [], byId };
const first = layoutOrbit(graph), second = layoutOrbit({ ...graph, nodes: new Map([...nodes.entries()].reverse()) });
assert.equal(first.size, 2600);
const seen = new Set();
for (const [id, p] of first) {
  assert.deepEqual(p, second.get(id)); assert(dist(origin, p) > .38 && dist(origin, p) <= 1.001);
  assert(dist(p, first.get('n' + (parseInt(id.slice(1)) % 12))) < .37, "Memory should stay close to its project");
  seen.add([p.x, p.y, p.z].join(','));
}
assert.equal(seen.size, 2600);
const keep = visibleStars(graph, new Set(['n2598']), 'n2599');
assert.equal(keep.size, STAR_LIMIT);
assert(keep.has('n2599') && keep.has('n2598'));
assert(sections.every(s => keep.has(s.anchor)));
assert.deepEqual(applyPose(v, rotate(home, { x: 0, y: 1, z: 0 }, 0)), v);
console.log('Orbit layout passed · fixed center, 360° turn, selection stays pinned, distinct stable coordinates, dense map priority');
const changing = new Map(nodes);
changing.set("n2460", { ...nodes.get("n2460"), activity: "Read requested" });
const active = layoutOrbit({ ...graph, nodes: changing });
assert.deepEqual(active.get("n2460"), first.get("n2460"), "a request must not move its target");
changing.set("additional", { id: "additional", kind: "note", section: "s0", title: "Earlier" });
const inserted = layoutOrbit({ ...graph, nodes: changing });
assert.deepEqual(inserted.get("n120"), first.get("n120"), "adding a new note must not move unrelated targets");
console.log("Orbit positions stay stable through activity and insertions");
for (const next of [v, { x: v.x * -.8, y: v.y * -.8, z: v.z * -.8 }, q]) {
  const path = orbitFlight(v, next);
  assert.deepEqual(path(0), v);
  assert.deepEqual(path(1), next);
  for (let i = 1; i < 20; i++) {
    const pos = path(i / 20);
    assert(Math.abs(dist(origin, pos) - (dist(origin, v) * (1 - i / 20) + dist(origin, next) * i / 20)) < .000001);
  }
}
console.log("Changing groups keeps stars on the sphere, including opposite destinations");
for (const [a, b] of [[[-110, 0], [105, 0]], [[-57, 14], [180, -55]], [[42, 71], [-55, -64]], [[0, -67], [0, 120]]]) {
  const mid = clearCore(a[0], a[1], b[0], b[1], 36);
  assert(mid);
  for (let i = 0; i <= 120; i++) {
    const t = i / 120, u = 1 - t;
    const x = u * u * a[0] + 2 * u * t * mid.x + t * t * b[0], y = u * u * a[1] + 2 * u * t * mid.y + t * t * b[1];
    assert(Math.hypot(x, y) > 35);
  }
}
assert.equal(clearCore(-105, 80, 90, 95, 36), undefined);
console.log("Paths bend around the central Omega on crossing chords");

// Screen the approach angle, not just the location of the first star.
const chosen = { x: -.66, y: -.35, z: .68 };
const hidden = [{ x: 0, y: 0, z: -.88 }, { x: 0, y: 0, z: .82 }];
const turn = focusAngle(home, chosen, hidden);
assert(Math.abs(turn) > 0 && Math.abs(turn) <= Math.PI);
assert.equal(focusAngle(home, chosen, []), 0);
const landing = focusTurn(home, chosen, 1, turn);
assert(dist(applyPose(chosen, landing), chosen) < .00001);
assert.deepEqual(focusTurn(home, chosen, 0, turn), home);
for (const next of hidden) {
  for (const seconds of [0, 1, 2]) {
    const at = applyPose(next, orbitTurn(landing, seconds, chosen));
    assert(Math.hypot(at.x, at.y) / (1 - .255 * at.z) > .37, "the source should clear Omega");
    assert(Math.abs(dist(origin, next) - dist(origin, at)) < .000001);
  }
}
assert.equal(focusAngle(home, chosen, [...hidden].reverse()), turn);
console.log("Inspection angle exposes links behind Omega and preserves true positions");
const remote = {...graph, byId: new Map([["n120",[{id:"n1"}]]])};
const linked = layoutOrbit(remote);
assert.deepEqual(linked.get("n120"), first.get("n120"), "Cross-project references must not pull a memory out of its cluster");
