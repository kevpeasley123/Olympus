import { build } from "esbuild";
import assert from "node:assert/strict";
const output = await build({ stdin: { contents: 'export * from "./src/services/orbitGraph";export * from "./src/services/orbitThreads";', resolveDir: process.cwd() }, platform: "node", bundle: true, format: "esm", write: false, logLevel: "silent" });
const { orbitGraph, threadOrbit, selectOrbit, threadSizes, titleTopics, linkedThreadOrbit } = await import("data:text/javascript;base64," + Buffer.from(output.outputFiles[0].contents).toString("base64"));
const make = (id, kind, section = "a") => ({ id, title: id, kind, section });
const nodes = [make("a", "project"), make("b", "project", "b"), { ...make("s", "note", "shared"), sharedWith: ["a", "b"] },
make("d", "decision"), { ...make("r", "note"), category: "Research" }, make("other", "file", "b")];
for (let i = 0; i < 180; i++)nodes.push({ ...make("Session " + i, "note"), category: "Session", recordedAt: "2026-" + (i % 3 + 10) + "-03" });
nodes.push({ ...make("Session unknown", "note"), category: "Session" });
const edges = nodes.slice(2).map(n => ({ from: n.id, to: "a", forward: "Filed under", reverse: "Session" }));
const source = orbitGraph(nodes, ["a", "b", "shared"].map(id => ({ id, title: id, anchor: id === "shared" ? undefined : id })), edges);
const lens = threadOrbit(source, "a");
assert.deepEqual([...threadSizes(source).values()].sort((a, b) => a - b), [1, 3, 185]);
assert.equal(lens.nodes.size, 185);
assert(!lens.nodes.has("other"));
assert(!lens.nodes.has("b"));
assert(lens.nodes.has("s"));
assert.equal(lens.links.length, source.links.length - 1);
assert.equal(lens.links.filter(e => !source.links.includes(e)).length, 0);
assert.equal(lens.byId.get("a").length, 184);
const section = name => lens.sections.find(s => s.title === name);
assert(section("Decisions") && section("Research") && section("Shared"));
assert.equal(selectOrbit(lens, { section: section("Dec 2026").id }).length, 60);
assert.equal(selectOrbit(lens, { section: section("Undated").id }).length, 1);
assert.equal(source.nodes.get("s").section, "shared");
assert.equal(source.nodes.get("Session 0").section, "a");
assert.equal(threadOrbit(source, "b"), null);
assert.equal(threadOrbit(source, "gone"), null);
const reversed = threadOrbit(orbitGraph([...nodes].reverse(), source.sections, [...edges].reverse()), "a");
assert.deepEqual(reversed.sections, lens.sections);
const old = Array.from({ length: 60 }, (_, i) => ({ ...make("entry" + i, "note"), category: "Session", recordedAt: String(2000 + i) + "-10-01" }));
const legacy = threadOrbit(orbitGraph([nodes[0], ...old], source.sections, []), "a");
assert(legacy.sections.length <= 10);
assert.equal(legacy.nodes.size, 61);
assert(legacy.sections.find(s => s.title === "Earlier"));
console.log("Orbit threads passed · scoped search, dated groups, shared membership, stable ordering, older records and real edges only");
const articles = Array.from({ length: 44 }, (_, i) => ({
  ...make("entry" + i, i > 34 ? "file" : i === 1 ? "decision" : "note"),
  title: "Atlas " + (i < 9 ? "Morning brief" : i < 13 ? "Gmail" : i === 13 ? "Gmailbox" : i < 20 ? "Voice sample" : i > 34 ? "Unrelated" : "Entry") + " " + i
}));
const topics = titleTopics(articles, "Atlas");
assert(topics.some(t => t.label === "Morning brief" && t.ids.size === 9));
assert(topics.some(t => t.label === "Gmail" && t.ids.size === 4));
assert(topics.some(t => t.label === "Voice sample" && t.ids.size === 6));
assert(!topics.some(t => /atlas|unrelated|^morning$|^brief$/i.test(t.label)));
assert.deepEqual(titleTopics([...articles].reverse(), "Atlas").map(x => x.label), topics.map(x => x.label));
assert.deepEqual(titleTopics(articles.slice(0, 3), "Atlas"), []);
console.log("Orbit title shortcuts · whole phrases, no partial words or duplicates, memory titles only");

// The project note is a directory. It should not swallow every subject.
const entries = [
  make("a", "project"), make("index", "note"),
  make("voice", "decision"), make("speed", "note"), make("source", "note"),
  make("delivery", "decision"), make("alarm", "note"), make("device", "note"),
  ...Array.from({ length: 18 }, (_, i) => ({ ...make("single" + i, "note"), title: "Same words" }))
];
const direct = (from, to, forward = "Vault link", reverse = "Vault link") => ({ from, to, forward, reverse });
const references = [
  direct("a", "index", "Project note", "Documents"),
  ...entries.slice(2).map(n => direct("index", n.id)),
  ...entries.slice(2).map(n => direct(n.id, "a", "Filed under", "Note")),
  direct("voice", "speed", "Corrects", "Corrected by"), direct("voice", "speed"),
  direct("voice", "source", "Based on", "Used by"),
  direct("delivery", "source"), direct("delivery", "alarm"), direct("delivery", "device")
];
const localGraph = (items, links) => threadOrbit(orbitGraph(items, source.sections, links), "a");
const chronological = localGraph(entries, references);
assert.deepEqual(chronological.byId.get("speed").find(n => n.id === "voice").evidence, ["Corrected by", "Vault link"]);
assert.equal(linkedThreadOrbit(lens), null);
const grouped = linkedThreadOrbit(chronological);
const hubs = grouped.sections.filter(s => s.linked);
assert.deepEqual(hubs.map(s => s.anchor), ["delivery", "voice"]);
assert.equal(grouped.nodes.size, entries.length);
assert.deepEqual(grouped.links, chronological.links);
assert.equal(grouped.nodes.get("source").sharedWith.length, 1);
assert.equal(chronological.nodes.get("source").sharedWith, undefined);
assert.deepEqual(grouped.byId.get("speed"), chronological.byId.get("speed"));
for (const { id, anchor } of hubs) {
  const hits = selectOrbit(grouped, { section: id }).map(x => x.id);
  assert(hits.includes(anchor) && hits.includes("source"));
  assert(!hits.includes("index") && !hits.includes("single0"));
  assert(hits.every(x => x === anchor || grouped.byId.get(anchor).some(t => t.id === x)));
}
assert.deepEqual(linkedThreadOrbit(localGraph([...entries].reverse(), [...references].reverse())).sections, grouped.sections);
const lots = Array.from({ length: 120 }, (_, i) => make("cluster" + i, "note"));
const fan = lots.filter((_, i) => i % 3).map(n => direct("cluster" + (Math.floor(+n.id.slice(7) / 3) * 3), n.id));
const packed = linkedThreadOrbit(localGraph([...entries, ...lots], [...references, ...fan]));
assert.equal(packed.sections.filter(s => s.linked).length, 8);
assert.equal(packed.nodes.size, entries.length + lots.length);
console.log("Orbit linked groups passed · direct evidence, alternate labels, overlaps, stable centers, budget and full access");
