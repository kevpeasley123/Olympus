import { build } from 'esbuild';
import assert from 'node:assert/strict';
const output = await build({ entryPoints: ['src/services/orbitGraph.ts'], bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const { buildOrbitGraph, selectOrbit, pulseProgress, orbitGraph, traceOrbit } = await import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].contents).toString('base64'));
const assets = [
  { id: 'project:a', label: 'First', kind: 'project', projectId: 'a', noteId: 'note:A.md', location: 'First' },
  { id: 'project:b', label: 'Second', kind: 'project', projectId: 'b', noteId: 'note:B.md', location: 'Second' },
  { id: 'folder:a', kind: 'folder', projectId: 'a', location: 'src', label: 'src', parent: 'project:a' },
  { id: 'file:a', kind: 'file', projectId: 'a', location: 'src/Foo.ts', label: 'Foo.ts', parent: 'folder:a' },
  { id: 'file:b', kind: 'file', projectId: 'b', location: 'Foo.ts', label: 'Foo.ts', parent: 'project:b' },
  ...['A', 'B', 'Near', 'Shared', 'Unrelated', 'Also shared'].map(x => ({ id: 'note:' + x + '.md', label: x, location: x + '.md', kind: 'note' }))
];
const step = { asset: assets[3], event: { agent: 'research', id: 1 }, state: 'read' };
const fail = { asset: assets[4], event: { agent: 'research', id: 2 }, state: 'failed' };
const waiting = { asset: assets[3], event: { agent: 'research', id: 3 }, state: 'requested' };
const map = { assets, catalog: new Map(assets.map(a => [a.id, a])), history: new Map([['file:a', [waiting, step]], ['file:b', [fail]], ['project:a', [step]]]), active: new Map([['research', waiting]]) };
const caps = { agents: [{ id: 'research', skills: ['s', 'gone'], tools: [] }], skills: [{ id: 's', name: 'Guide', allowedTools: ['t', 'gone'], domain: 'writing', purpose: 'Do this' }], tools: [{ id: 't', name: 'Pencil', domain: 'writing', state: 'UNAVAILABLE' }] };
const edges = [['A', 'Near'], ['Shared', 'A'], ['Shared', 'B'], ['Shared', 'Also shared'], ['Missing', 'A'], ['A', 'Near'], ['A', 'A']].map(([from, to]) => ({ from: from + '.md', to: to + '.md' }));
const graph = buildOrbitGraph(map, edges, caps);
const at = id => graph.nodes.get(id);
const connected = (a, b) => graph.byId.get(a).filter(e => e.id === b);
assert.equal(at('note:Near.md').section, 'project:a');
assert.equal(at('note:Shared.md').section, 'shared');
assert.equal(at('note:Also shared.md').section, 'shared');
assert.equal(at('note:Unrelated.md').section, 'vault');
assert.equal(at('file:a').section, 'project:a');
assert.equal(at('file:b').section, 'project:b');
assert.equal(connected('note:A.md', 'note:Near.md').length, 1);
assert.equal(connected('note:A.md', 'note:A.md').length, 0);
assert.equal(connected('note:A.md', 'note:Missing.md').length, 0);
assert.equal(connected('file:a', 'file:b').length, 0);
assert.equal(connected('agent:research', 'project:a').length, 0);
assert.equal(connected('agent:research', 'file:a')[0].label, 'Read');
assert.equal(connected('agent:research', 'file:b').length, 0);
assert.equal(at('file:a').activity, 'Athena · Read requested');
assert.equal(connected('agent:research', 'skill:s')[0].label, 'Assigned skill');
assert.equal(connected('skill:s', 'tool:t')[0].label, 'Allowed tool');
assert.equal(connected('skill:s', 'tool:gone').length, 0);
assert.equal(at('tool:t').status, 'Unavailable');
assert.equal(at('skill:s').activity, undefined);
assert(!JSON.stringify([...graph.nodes.values()]).includes('Do this'));
const reverse = buildOrbitGraph({ ...map, assets: [...assets].reverse() }, [...edges].reverse(), caps);
assert.deepEqual([...graph.nodes].map(([id, v]) => [id, v.section]), [...reverse.nodes].map(([id, v]) => [id, v.section]));
for (const project of ['project:a', 'project:b']) assert(selectOrbit(graph, { section: project }).some(n => n.id === 'note:Shared.md'));
assert(!selectOrbit(graph, { section: 'project:a' }).some(n => n.id === 'file:b'));
assert.equal(selectOrbit(graph, { term: 'foo.ts' }).length, 2);
assert.equal(selectOrbit(graph, { term: 'First foo' }).length, 1);
assert.equal(selectOrbit(graph, { term: 'Athena' }).find(n => n.kind === 'agent').id, 'agent:research');
const bare = buildOrbitGraph({ assets: [], catalog: new Map(), history: new Map(), active: new Map() }, [], null);
assert.equal(bare.nodes.size, 0);
console.log('Orbit graph passed · project, vault, shared, activity, Armory, input order, search');
const metadata = {
  notes: [
    { id: 'Shared.md', title: 'Earlier idea', category: 'session', projectNotes: ['A.md'], recordedAt: '2026-11-02' },
    { id: 'Near.md', title: 'New choice', category: 'decision', projectNotes: ['B.md', 'A.md'], recordedAt: '2026-12-10' },
    { id: 'Unrelated.md', title: 'Study', category: 'research', projectNotes: ['Missing.md'] }
  ], links: [{ from: 'Near.md', to: 'Shared.md', kind: 'corrects' }, { from: 'Near.md', to: 'Missing.md', kind: 'supersedes' }], omitted: 5
};
const enriched = buildOrbitGraph(map, edges, caps, metadata);
assert.equal(enriched.nodes.get('note:Shared.md').section, 'project:a');
assert.equal(enriched.nodes.get('note:Near.md').kind, 'decision');
assert.equal(enriched.nodes.get('note:Near.md').section, 'shared');
assert.equal(enriched.nodes.get('note:Unrelated.md').section, 'vault');
assert.equal(enriched.byId.get('note:Shared.md').find(n => n.id === 'note:Near.md').label, 'Corrected by');
assert.equal(enriched.byId.get('note:Shared.md').find(n => n.id === 'project:a').label, 'Filed under');
assert.equal(enriched.byId.get('project:b').find(n => n.id === 'note:Near.md').label, 'Decision');
assert.equal(enriched.byId.get('note:Shared.md').find(n => n.id === 'note:B.md').label, 'Vault link');
assert(enriched.nodes.get('note:Shared.md').status.includes('Corrected'));
assert.equal(selectOrbit(enriched, { term: 'session 2026-11' })[0].title, 'Earlier idea');
assert.equal(enriched.omitted, 5);
console.log('Orbit · declared memberships, decisions, revision links and saved dates passed');
const dual = buildOrbitGraph(map, [...edges, { from: "Shared.md", to: "Near.md" }], caps, metadata);
assert.deepEqual(dual.byId.get("note:Near.md").find(n => n.id === "note:Shared.md").evidence, ["Corrects", "Vault link"]);
assert.deepEqual(dual.byId.get("note:Shared.md").find(n => n.id === "note:Near.md").evidence, ["Corrected by", "Vault link"]);
assert.equal(dual.links.length, enriched.links.length);
console.log("A second reason stays available without drawing a duplicate connection");
const extraNote = { id: "note:Draft.md", kind: "note", location: "Draft.md", label: "Draft" };
const withDraft = [...assets, extraNote];
const linked = buildOrbitGraph({ ...map, assets: withDraft, catalog: new Map(withDraft.map(n => [n.id, n])) }, [...edges, { from: "Draft.md", to: "Near.md" }], caps,
  { notes: [{ id: "Near.md", category: "session", title: "Filed in B", projectNotes: ["B.md"] }], links: [], omitted: 0 });
assert.equal(linked.nodes.get("note:Near.md").section, "project:b");
assert.equal(linked.nodes.get("note:Draft.md").section, "project:b");
assert.equal(linked.byId.get("note:Draft.md").length, 1);
assert.equal(linked.nodes.get("note:Draft.md").membership, "linked");
assert.equal(linked.nodes.get("note:Near.md").membership, "declared");
console.log("An explicit filing takes precedence at a project boundary and creates no shortcut edge");
const stale = buildOrbitGraph(map, [], caps, { ...metadata, links: [{ from: "Near.md", to: "Shared.md", kind: "prior" }] });
assert.equal(stale.byId.get("note:Near.md").find(n => n.id === "note:Shared.md").label, "Earlier version");
assert(!stale.nodes.get("note:Shared.md").revised);
console.log("A changed source is identified separately from an explicit correction");
const now = Date.parse("2026-12-14T19:00:00Z");
const current = { ...step, event: { ...step.event, createdAt: new Date(now).toISOString() } };
const working = buildOrbitGraph({ ...map, active: new Map([["research", current]]) }, edges, caps);
assert.equal(graph.work[0].status, "Athena · Read requested");
assert.equal(pulseProgress(graph.work[0], now), null);
assert.equal(pulseProgress(working.work[0], now + 900), .5);
assert.equal(pulseProgress(working.work[0], now + 1900), null);
assert.equal(pulseProgress(working.work[0], now - 100), null);
assert.equal(pulseProgress({ ...working.work[0], state: "failed" }, now + 500), null);
assert.equal(pulseProgress({ ...working.work[0], at: NaN }, now + 500), null);
assert.equal(working.work[0].actor, "agent:research");
assert.equal(working.work[0].target, "file:a");
assert.equal(bare.work.length, 0);
const noTarget = buildOrbitGraph({ ...map, active: new Map([["research", { ...waiting, asset: { id: "unknown" } }]]) }, [], caps);
assert.equal(noTarget.work.length, 0);
console.log("Orbit work passed · current target, fresh confirmed pulse only, time bounds and missing targets");
const named = (id, kind = "note") => ({ id, title: id, kind, section: "field" });
const items = [named("Start"), named("A", "folder"), named("B"), named("End"), named("Three"), named("Four"), named("Five"), named("Equal title")];
const paths = [["Start", "A"], ["A", "End"], ["Start", "B"], ["End", "B"], ["End", "Three"], ["Three", "Four"], ["Four", "Five"]].map(([from, to]) => ({ from, to, forward: "Uses", reverse: "Used by" }));
const g = orbitGraph(items, [{ id: "field", title: "Items" }], paths);
const routes = traceOrbit(g, "Start");
assert.deepEqual(routes.get("End"), ["Start", "B", "End"]);
assert.deepEqual(routes.get("Four"), ["Start", "B", "End", "Three", "Four"]);
assert(!routes.has("Start") && !routes.has("Five") && !routes.has("Equal title"));
assert.deepEqual(traceOrbit(g, "Four").get("Start"), ["Four", "Three", "End", "B", "Start"]);
assert.equal(traceOrbit(g, "gone").size, 0);
assert.deepEqual(traceOrbit(orbitGraph(items, g.sections, [...paths].reverse()), "Start").get("End"), routes.get("End"));
assert.equal(g.byId.get("B").find(n => n.id === "End").label, "Used by");
console.log("Trace · shortest path, tie preference, reverse label, four-link bound, disjoint components and no self-routes");
const pair = [{id:"a",title:"Ten"},{id:"b",title:"Two"}];
const scoped=orbitGraph([
 {id:"a",kind:"project",section:"a",title:"A"},
 {id:"b",kind:"project",section:"b",title:"Olympus"},
 {id:"co",kind:"note",section:"a",title:"Shared",sharedWith:["b"]},
 {id:"f",kind:"file",section:"a",title:"One"},
 {id:"f",kind:"file",section:"a",title:"Duplicate"},
 {id:"d",kind:"decision",section:"a",title:"Decision"},
 {id:"s",kind:"skill",section:"a",title:"Tool"}
],pair,[]);
assert.equal(scoped.nodes.get("a").projectSize,3);
assert.equal(scoped.nodes.get("b").projectSize,1);
console.log("Project mass comes from unique linked workspace objects, including shared records");
