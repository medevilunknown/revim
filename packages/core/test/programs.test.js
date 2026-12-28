// The graphs in programs/ were written by `anvil graph` from the .mend files next to them, both under the name area.mend.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareMaps, currentFindings, describeChangeset, readProgram } from "../out/index.js";

const read = name => readFileSync(new URL(`programs/${name}`, import.meta.url), "utf8");
const load = name => readProgram(JSON.parse(read(`${name}.json`)), read(`${name}.mend`));
const { document: kept, findings: quiet } = load("kept"), { document: broken, findings } = load("broken");

test("functions, signatures and calls come from the compiler, with their places as evidence", () => {
  assert.deepEqual(kept.nodes.map(node => [node.id, node.kind, node.summary]), [
    ["function:area", "program:function", "(w: i64, h: i64) -> i64. Can use checked arithmetic. Promises: no io."],
    ["function:checked", "program:function", "(n: i64) -> i64. No effects."],
    ["function:main", "program:function", "(). Can print, use checked arithmetic."]]);
  assert.deepEqual(kept.relationships.map(edge => [edge.source, edge.target, edge.kind, edge.certainty]), [
    ["function:area", "function:checked", "calls", "confirmed"], ["function:main", "function:area", "calls", "confirmed"]]);
  const site = kept.evidence.find(item => item.id === kept.relationships[0].evidenceRefs[0]);
  assert.deepEqual([site.summary, site.source], ["area calls checked", { path: "area.mend", line: 3 }]);
  assert.deepEqual(quiet, []);
});
test("a broken contract marks the function that promised and the one that breaks it", () => {
  const [run] = findings, placed = currentFindings(broken, findings);
  assert.equal(run.tool, "Anvil");
  assert.deepEqual(placed.map(item => [item.nodeId, item.level, item.text, item.line, item.stale]), [
    ["function:area", "error", "area denies io but can reach it", 1, false],
    ["function:area", "warning", "area calls checked", 3, false],
    ["function:checked", "warning", "checked prints", 8, false]]);
  const claims = broken.nodes[0].claims.map(claim => claim.text);
  assert.ok(claims.includes("Promises no io, but can reach it: area calls checked, checked prints."), claims.join("\n"));
  assert.equal(broken.relationships.find(edge => edge.source === "function:area").label, "calls, leads to io");
});
test("the difference between two versions is told in effects and contracts", () => {
  const text = describeChangeset(compareMaps(kept, broken));
  assert.match(text, /^2 functions changed: contract, effects, logic\.\n/);
  assert.match(text, /The promise of no io is now broken/);
  assert.match(text, /checked.*Can now print/s);
  const back = describeChangeset(compareMaps(broken, kept));
  assert.match(back, /The promise of no io holds again/);
  assert.match(back, /Can no longer print/);
  assert.equal(compareMaps(kept, load("kept").document).areas.length, 0);
});
test("a new function, a new call and a dropped contract are named", () => {
  const graph = JSON.parse(read("kept.json")), main = graph.functions[2];
  graph.functions[0].denies = [];
  graph.functions.push({ ...graph.functions[1], name: "extra", calls: [], effects: [], denies: [] });
  main.calls.push({ callee: "extra", sites: main.calls[0].sites });
  const text = describeChangeset(compareMaps(kept, readProgram(graph, read("kept.mend")).document));
  assert.match(text, /No longer promises no io/);
  assert.match(text, /New function/);
  assert.match(text, /Now relies on extra/);
});
test("anything that is not a graph from Anvil is refused", () => {
  const graph = JSON.parse(read("broken.json"));
  for (const value of [null, [], {}, { ...graph, schema: "anvil-graph/9" }, { ...graph, functions: [{}] }, { ...graph, functions: [graph.functions[0]] },
    { ...graph, functions: [...graph.functions, graph.functions[0]] }, { ...graph, errors: "x" }]) assert.throws(() => readProgram(value), /Anvil|graph/);
});
