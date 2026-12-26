import test from "node:test";
import assert from "node:assert/strict";
import { History, describeDiff } from "../out/history.js";

const doc = (ids, extra = {}) => ({ nodes: ids.map(id => ({ id, kind: "feature", title: id, position: { x: 0, y: 0 }, sources: [{ path: `${id}.ts`, line: 1 }], ...extra })), relationships: [] });

test("records architectural changes and ignores movement and shifted lines", () => {
  const history = new History();
  assert.equal(history.record(doc(["a"]), "First opened"), true);
  assert.equal(history.record(doc(["a"], { position: { x: 50, y: 5 }, sources: [{ path: "a.ts", line: 40 }] }), "Moved"), false);
  assert.equal(history.record(doc(["a", "b"]), "Added"), true);
  assert.equal(describeDiff(history.change(1)), "1 added");
  assert.equal(history.change(0), undefined);
});
test("a checkpoint is kept even when nothing changed, and storage stays bounded", () => {
  const history = new History();
  history.record(doc(["a"]), "First opened");
  assert.equal(history.record(doc(["a"]), "Checkpoint", { force: true, revision: "abc" }), true);
  assert.equal(history.snapshots[1].revision, "abc");
  for (let i = 0; i < 60; i += 1) history.record(doc([`n${i}`]), "Change");
  assert.equal(history.snapshots.length, 30);
  assert.equal(new Set(history.snapshots.map(item => item.id)).size, 30);
});
test("snapshots hold no evidence text or claims", () => {
  const history = new History();
  history.record({ ...doc(["a"], { claims: [{ plane: "documented", certainty: "confirmed", text: "private", evidenceRefs: [] }] }), evidence: [{ id: "x", summary: "private" }] }, "First opened");
  assert.doesNotMatch(JSON.stringify(history.snapshots), /private/);
});
