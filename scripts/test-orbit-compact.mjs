import { build } from 'esbuild';
import assert from 'node:assert/strict';
const result = await build({ entryPoints: ["src/services/starPositions.ts"], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
const { starPositions } = await import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
const regions = new Map();
for (let i = 0; i < 8; i++) {
  const head = 'project:' + i;
  regions.set(head, head);
  for (let j = 0; j < 14; j++)regions.set('note:' + i + '-' + j, head);
}
const ids = [...regions.keys()];
const map = starPositions(ids, undefined, regions);
const dir = s => Math.atan2(s.y, s.x);
let close = 0;
for (const [id, p] of map) {
  const angle = dir(p) - dir(map.get(regions.get(id)));
  if (Math.cos(angle) > .88) close++;
  const radius = Math.hypot(p.x, p.y);
  assert(radius > 108 && radius <= 182);
  for (const [other, q] of map) if (id !== other) assert(Math.hypot(q.x - p.x, q.y - p.y) > 17);
}
assert(close >= ids.length * .94, "Related stars should usually be within 28 degrees of their project");
const reversed = starPositions([...ids].reverse(), undefined, new Map([...regions].reverse()));
for (const id of ids) assert.deepEqual(map.get(id), reversed.get(id));
regions.set("file:fresh", "project:1");
const prior = starPositions([...regions.keys()], map, regions);
for (const id of ids) assert.deepEqual(prior.get(id), map.get(id));
assert(Math.cos(dir(prior.get("file:fresh")) - dir(map.get("project:1"))) > .88);
for (let i = 0; i < 650; i++)regions.set("file:extra" + i, "project:1");
const dense = starPositions([...regions.keys()], prior, regions);
assert.equal(new Set([...dense.values()].map(p => p.slot)).size, dense.size);
console.log("Compact orbit passed ·", close, "of", ids.length, "within a project sector · no movement on insert · unique dense slots");

const scene = await build({
  stdin: {
    contents: `
  import * as T from "three";
  import {buildPantheonGalaxy} from "./src/services/pantheonGalaxy";
  export const galaxy=buildPantheonGalaxy(new T.Scene());
`, resolveDir: process.cwd()
  }, bundle: true, platform: "browser", format: "esm", write: false, logLevel: "silent"
});
const { galaxy } = await import("data:text/javascript;base64," + Buffer.from(scene.outputFiles[0].contents).toString("base64"));
const items = [{ id: "project:x", label: "First", section: "project:x", neighbors: ["note:y", "absent", "agent:research"] },
{ id: "note:y", label: "Note", section: "project:x", neighbors: ["project:x"] },
{ id: "agent:research", label: "Athena", section: "agents" }];
galaxy.update(0, items, false, "project:x");
const lines = galaxy.group.getObjectByName("Selected connections");
assert(lines?.visible, "Selected recorded links should be drawn");
assert.equal(lines.geometry.drawRange.count, 2, "No relation to absent ids or misleading live-agent trails");
const before = galaxy.position("project:x").clone();
galaxy.update(1, items, false, "project:x");
assert(Math.abs(galaxy.group.rotation.y-Math.PI/32)<1e-6,"Dust turns in 64 seconds");
assert(galaxy.position("project:x").distanceTo(before) > 13, "Compact stars should move visibly in one second");
const keep = galaxy.position("project:x").clone();
galaxy.update(1.2, items, false, "project:x", true);
assert(galaxy.position("project:x").distanceTo(keep) < 1e-6);
galaxy.update(1.5, items, true);
assert(!lines.visible);
assert(galaxy.position("project:x").distanceTo(keep) < 1e-6);
galaxy.update(2, [items[0]], false, "project:x");
assert(!lines.visible, "No connector to a removed object");
console.log("Compact focus and motion passed");
galaxy.update(2.1, items, false, "project:x");
const depths = [];
for (let i = 0; i < 620; i++) {
  galaxy.update(2.2 + i * .1, items, false, "project:x");
  const p = galaxy.position("project:x").clone(), q = galaxy.position("note:y").clone();
  depths.push(p.z);
  assert(Math.hypot(q.x, q.y) > 91, "inner orbit should remain clear of the core");
  for (const [i, v] of [[0, p], [1, q]]) {
    const a = lines.geometry.getAttribute("position");
    assert(Math.hypot(a.getX(i) - v.x, a.getY(i) - v.y, a.getZ(i) - v.z) < .001, "a line must land on the moving star");
  }
}
assert(Math.max(...depths) > 70 && Math.min(...depths) < -70, "project orbs must orbit in depth");
console.log("Compact depth passed · both sides of the core and moving endpoints");
let index = 0;
const tight = { ray: { distanceToPoint: () => [.25, .35][index++ % 2] } };
assert.equal(galaxy.pick(tight).id, "project:x");
assert.equal(galaxy.pick(tight, "note:y").id, "note:y");
assert.equal(galaxy.pick(tight, "missing").id, "project:x");
assert.equal(galaxy.pick({ ray: { distanceToPoint: () => 80 } }, "note:y"), undefined);
console.log("A rounded click honors the nearby hovered star only");
const members = Array.from({length:190},(_,i)=>({id:"note:d"+i,label:"Memory "+i,section:"project:x",kind:"note"}));
const next = [...items,...members,{id:"project:z",section:"project:z",kind:"project",label:"Small",projectSize:15}];
const start=65;
galaxy.update(start,next,false);
const main=()=>galaxy.position("project:x").clone();
const origin=main();
const distances=members.map(n=>galaxy.position(n.id).distanceTo(origin));
assert(Math.max(...distances)<87, "A large project cannot spill into unrelated sectors");
for(let i=1;i<=60;i++){
  galaxy.update(start+i,next,false);
  const center=main();
  for(const [j,n] of members.entries())assert(Math.abs(galaxy.position(n.id).distanceTo(center)-distances[j])<1e-5,"Cluster is rigid throughout a revolution");
  if(i===30)assert(center.distanceTo(origin)>255);
}
assert(main().distanceTo(origin)<.0001,"A compact revolution takes 60 seconds");
const batch=galaxy.group.getObjectByName("Orbit objects").geometry;
assert(batch.getAttribute("size").getX(0)>batch.getAttribute("size").getX(next.length-2)*1.6,"Large projects must visibly outweigh small projects");
console.log("Large memory cluster, weighted projects and half-speed rotation passed");
