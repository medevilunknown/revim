import test from "node:test";
import assert from "node:assert/strict";
import { createEmptyRevim, parseRevim, serializeRevim, validateRevim } from "../out/index.js";

test("creates and round-trips a valid empty document", () => {
  const document = createEmptyRevim("Social");
  assert.equal(validateRevim(document).valid, true);
  assert.deepEqual(parseRevim(serializeRevim(document)), document);
});

test("rejects unknown relationship endpoints", () => {
  const document = createEmptyRevim("Social");
  document.relationships = [{
    id: "edge-1",
    source: "missing",
    target: "missing",
    kind: "uses"
  }];
  assert.equal(validateRevim(document).valid, false);
});

test("additive evidence and nested domain types preserve version 1 round trips", () => {
  const document = createEmptyRevim("Portable");
  document.evidence = [{id:"ev",kind:"source",summary:"Declaration",source:{path:"src/main.ts",line:1}}];
  document.nodes = [
    {id:"root",kind:"feature",title:"Feature",position:{x:0,y:0}},
    {id:"cell",kind:"notebook:cell",title:"Cell",parentId:"root",position:{x:1,y:1},evidenceRefs:["ev"],claims:[{plane:"detected",certainty:"confirmed",text:"Present",evidenceRefs:["ev"]}]}
  ];
  assert.deepEqual(parseRevim(serializeRevim(document)),document);
});

test("rejects cyclic containment, dangling evidence, duplicate edges and non-finite positions", () => {
  const fixture = () => ({...createEmptyRevim("test"),nodes:[{id:"a",kind:"feature",title:"A",position:{x:0,y:0}},{id:"b",kind:"source",title:"B",position:{x:0,y:0}}]});
  const cyclic=fixture(); cyclic.nodes[0].parentId="b";cyclic.nodes[1].parentId="a";
  assert.equal(validateRevim(cyclic).valid,false);
  const dangling=fixture(); dangling.nodes[0].evidenceRefs=["unknown"];
  assert.equal(validateRevim(dangling).valid,false);
  const edges=fixture(); edges.relationships=Array(2).fill({id:"edge",source:"a",target:"b",kind:"uses"});
  assert.equal(validateRevim(edges).valid,false);
  const numeric=fixture(); numeric.nodes[0].position.x=Infinity;
  assert.equal(validateRevim(numeric).valid,false);
});

test("validates presentation and saved views, and keeps them through a round trip", () => {
  const fixture = () => ({ ...createEmptyRevim("Views"), nodes: [{ id: "a", kind: "feature", title: "A", position: { x: 0, y: 0 }, presentation: { title: "Alpha", tone: "teal", icon: "api" } }],
    views: [{ id: "v", name: "Start", zoom: 0.5, center: { x: 1, y: 2 }, scopeId: "a" }] });
  assert.equal(validateRevim(fixture()).valid, true, JSON.stringify(validateRevim(fixture())));
  assert.deepEqual(parseRevim(serializeRevim(fixture())), fixture());
  const tone = fixture(); tone.nodes[0].presentation.tone = "url(javascript:alert(1))";
  assert.equal(validateRevim(tone).valid, false);
  // Regrouping may remove the part a view was saved in; the editor then opens the overview.
  const regrouped = fixture(); regrouped.views[0].scopeId = "gone";
  assert.equal(validateRevim(regrouped).valid, true);
  const scope = fixture(); scope.views[0].scopeId = 7;
  assert.equal(validateRevim(scope).valid, false);
});

test("serialization is stable whatever the key order", () => {
  const document = createEmptyRevim("Stable");
  assert.equal(serializeRevim(document), serializeRevim(Object.fromEntries(Object.entries(document).reverse())));
});

test("written documents are compact, parse back unchanged and are stable", () => {
  const document = createEmptyRevim("Compact");
  document.nodes = [{ id: "a", kind: "component", title: "Line\nbreak \u2028 \"quoted\"", position: { x: 1.5, y: -2 }, sources: [{ path: "src/a.ts", line: 1 }], summary: "x".repeat(300), tags: undefined }];
  const text = serializeRevim(document);
  assert.deepEqual(parseRevim(text), JSON.parse(JSON.stringify(document)));
  assert.equal(serializeRevim(parseRevim(text)), text);
  assert.match(text, /"position": \{"x":1.5,"y":-2\}/);
});

test("validates the vision and requirements, and tolerates links to parts that are gone", () => {
  const criterion = { id: "c", text: "It works" };
  const requirement = { id: "r", title: "Post", approval: "approved", requestedBy: "Ada", criteria: [criterion], nodeIds: ["gone"] };
  const document = { ...createEmptyRevim("Sample"), vision: { statement: "Write", approval: "approved", statedBy: "Ada" }, requirements: [requirement] };
  assert.deepEqual(parseRevim(serializeRevim(document)).requirements, [requirement]);
  const errors = change => validateRevim({ ...document, ...change }).errors.join("\n");
  assert.match(errors({ vision: { statement: "" } }), /statement[^]*approval[^]*statedBy/);
  assert.match(errors({ requirements: [requirement, requirement] }), /unique/);
  assert.match(errors({ requirements: [{ ...requirement, dependsOn: ["other"] }] }), /dependsOn/);
  assert.match(errors({ requirements: [{ ...requirement, criteria: [{ ...criterion, result: "passed" }] }] }), /who checked it/);
  assert.match(errors({ requirements: [{ ...requirement, criteria: [{ ...criterion, evidenceRefs: ["none"] }] }] }), /known evidence/);
});

test("a cost with an amount but no source or date is not a valid document", () => {
  const cost = { id: "c", title: "Database", kind: "recorded", amount: "25.00", currency: "USD", per: "month", source: "Invoice 2026-12", checkedAt: "2026-12-01", approval: "approved", statedBy: "Ada", nodeIds: ["gone"] };
  const document = { ...createEmptyRevim("Sample"), costs: [cost] };
  assert.deepEqual(parseRevim(serializeRevim(document)).costs, [cost]);
  const errors = costs => validateRevim({ ...document, costs }).errors.join("\n");
  const { source: _source, ...unsourced } = cost, { checkedAt: _date, ...undated } = cost;
  assert.match(errors([unsourced]), /costs\[0\][^]*source/);
  assert.match(errors([undated]), /costs\[0\][^]*date/);
  assert.match(errors([cost, cost]), /unique/);
  assert.match(errors([{ ...cost, approval: "maybe" }]), /approval/);
  assert.match(errors({}), /array/);
});

test("a note without an author, a date or a known kind is not a valid document", () => {
  const note = { id: "m", kind: "decision", text: "One provider until launch", approval: "approved", statedBy: "Ada", statedAt: "2026-12-28T12:00:00.000Z", nodeIds: ["gone"], replaces: ["gone"] };
  const document = { ...createEmptyRevim("Sample"), memory: [note] };
  assert.deepEqual(parseRevim(serializeRevim(document)).memory, [note]);
  const errors = memory => validateRevim({ ...document, memory }).errors.join("\n");
  assert.match(errors([{ ...note, statedBy: undefined }]), /memory\[0\][^]*statedBy/);
  assert.match(errors([{ ...note, statedAt: undefined }]), /memory\[0\][^]*statedAt/);
  assert.match(errors([{ ...note, kind: "guess" }]), /kind/);
  assert.match(errors([note, note]), /unique/);
  assert.match(errors({}), /array/);
});
