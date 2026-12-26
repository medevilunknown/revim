import test from "node:test";
import assert from "node:assert/strict";
import { GraphIndex } from "@revim/core";
import { buildView, portalId } from "../out/view.js";

const node = (id, parentId) => ({ id, kind: "software:module", title: id, position: { x: 0, y: 0 }, ...(parentId ? { parentId } : {}) });
const edge = (id, source, target, certainty = "confirmed") => ({ id, source, target, kind: "imports", certainty });
const index = new GraphIndex({
  nodes: [node("A"), node("B"), node("a1", "A"), node("a2", "A"), node("b1", "B")],
  relationships: [edge("import:1", "a1", "a2"), edge("import:2", "a1", "b1"), edge("import:3", "a2", "b1"), { ...edge("group-dependency:A->B", "A", "B", "inferred"), kind: "depends-on" }]
});

test("the overview shows top-level parts and one summary wire", () => {
  const view = buildView(index, null);
  assert.deepEqual(view.nodes.map(item => item.id), ["A", "B"]);
  assert.deepEqual(view.edges.map(item => item.id), ["group-dependency:A->B"]);
  assert.equal(view.portals.length, 0);
});
test("opening a part shows its contents and a portal for each outside neighbour", () => {
  const view = buildView(index, "A");
  assert.deepEqual(view.nodes.map(item => item.id), ["a1", "a2"]);
  assert.deepEqual(view.portals.map(({ id, side, count }) => ({ id, side, count })), [{ id: portalId("B"), side: "out", count: 2 }]);
  assert.equal(view.edges.length, 3);
  assert.deepEqual(buildView(index, "B").portals.map(item => item.side), ["in"]);
});
