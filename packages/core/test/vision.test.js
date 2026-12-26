import test from "node:test";
import assert from "node:assert/strict";
import { GraphIndex, applyEdits, applyPatch, createPatch, explainVision, requirementPrompt, requirementStatus, validateExplanation, visionReport } from "../out/index.js";

const node = (id, extra = {}) => ({ id, kind: "component", title: id, position: { x: 0, y: 0 }, ...extra });
const base = () => ({
  schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: "Sample" },
  nodes: [
    node("group:app", { tags: ["auto-generated"] }), node("file:posts.ts", { parentId: "group:app", tags: ["auto-generated"], sources: [{ path: "posts.ts", line: 1 }, { path: "posts.ts", line: 2, symbol: "create" }] }),
    node("file:posts.test.ts", { kind: "software:test", parentId: "group:app", tags: ["auto-generated"], sources: [{ path: "posts.test.ts", line: 1 }] }), node("idea", { verified: "proposed" })
  ], relationships: [], evidence: []
});
const person = { author: "Ada", reason: "", actor: "person", now: new Date("2026-01-01") };
const agent = { ...person, author: "Agent", actor: "agent" };
const edit = (document, options, ...edits) => { const result = applyEdits(document, edits, options); assert.deepEqual(result.errors, []); return result.document; };
const refused = (document, options, ...edits) => { const result = applyEdits(document, edits, options); assert.equal(result.document, undefined); return result.errors[0]; };
const state = document => requirementStatus(new GraphIndex(document), document.requirements[0]).state;
const add = { op: "add_requirement", id: "r", title: "Write posts", criteria: ["A post is saved", "An empty post is refused"] };

test("a requirement moves through its states only on evidence", () => {
  let document = edit(base(), person, add);
  assert.equal(state(document), "missing");
  assert.equal(state(edit(document, person, { op: "link_requirement", id: "r", nodeIds: ["idea"] })), "planned");
  document = edit(document, person, { op: "link_requirement", id: "r", nodeIds: ["file:posts.ts"] });
  assert.equal(state(document), "unverified");
  document = edit(document, person, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" });
  assert.equal(state(document), "unverified");
  assert.deepEqual(requirementStatus(new GraphIndex(document), document.requirements[0]).unmet, ["An empty post is refused"]);
  document = edit(document, person, { op: "check_criterion", id: "r", criterionId: "criterion-2", result: "passed" });
  assert.equal(state(document), "verified");

  const changed = structuredClone(document);
  changed.nodes[1].sources.push({ path: "posts.ts", line: 9, symbol: "remove" });
  assert.equal(state(changed), "recheck");
  const moved = structuredClone(document);
  moved.nodes[1].sources[1].line = 40; moved.nodes[1].position.x = 900;
  assert.equal(state(moved), "verified");
  const lost = { ...document, nodes: document.nodes.filter(item => item.id !== "file:posts.ts") };
  assert.equal(state(lost), "broken");
  assert.equal(state(edit(document, agent, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "failed" })), "failing");
});

test("an agent can suggest and link, but not approve, confirm, reword or remove", () => {
  const suggested = edit(base(), agent, add, { op: "set_vision", text: "A place to write" });
  assert.equal(state(suggested), "suggested");
  assert.equal(suggested.vision.approval, "suggested");
  assert.match(refused(suggested, agent, { op: "update_requirement", id: "r", approved: true }), /only a person/);
  const approved = edit(suggested, person, { op: "update_requirement", id: "r", approved: true }, { op: "set_vision", text: "A place to write" }, { op: "link_requirement", id: "r", nodeIds: ["file:posts.ts"] });
  assert.match(refused(approved, agent, { op: "set_vision", text: "Something else" }), /approved the current vision/);
  assert.match(refused(approved, agent, { op: "update_requirement", id: "r", criteria: ["Easier"] }), /cannot be reworded/);
  assert.match(refused(approved, agent, { op: "remove_requirement", id: "r" }), /cannot be reworded or removed/);
  assert.match(refused(approved, agent, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }), /only a person/);
  assert.match(refused(approved, { author: "x", reason: "" }, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }), /only a person/);
  assert.deepEqual(edit(approved, agent, { op: "update_requirement", id: "r", questions: ["How long may a post be?"] }).requirements[0].questions, ["How long may a post be?"]);
});

test("linking a test is not a result", () => {
  const document = edit(base(), person, { ...add, nodeIds: ["file:posts.ts"] });
  assert.match(refused(document, agent, { op: "check_criterion", id: "r", criterionId: "criterion-1", sources: [{ path: "posts.ts" }] }), /not a test file/);
  const linked = edit(document, agent, { op: "check_criterion", id: "r", criterionId: "criterion-1", sources: [{ path: "posts.test.ts", line: 3 }] });
  assert.equal(state(linked), "unverified");
  assert.equal(requirementStatus(new GraphIndex(linked), linked.requirements[0]).criteria[0].state, "test-linked");
  assert.match(linked.evidence[0].summary, /Revim has not run it/);
});

test("nothing can pass without code, and rewording a criterion discards its result", () => {
  let document = edit(base(), person, { ...add, nodeIds: ["idea"] });
  assert.match(refused(document, person, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }), /link the code/);
  document = edit(document, person, { op: "link_requirement", id: "r", nodeIds: ["file:posts.ts"] }, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" });
  const reworded = edit(document, person, { op: "update_requirement", id: "r", criteria: ["A post is saved within a second", "An empty post is refused"] }).requirements[0].criteria;
  assert.deepEqual(reworded.map(item => [item.id, item.result]), [["criterion-3", undefined], ["criterion-2", undefined]]);
});

test("reports gaps first, names unexplained parts and survives a dependency loop", () => {
  const document = edit(base(), person, { ...add, nodeIds: ["file:posts.ts"] }, { op: "add_requirement", id: "live", title: "Live video", priority: "must", dependsOn: ["r"] });
  document.requirements[0].dependsOn = ["live"];
  document.nodes.push(node("group:other", { tags: ["auto-generated"] }));
  const report = visionReport(document);
  assert.deepEqual(report.requirements.map(item => item.requirement.id), ["live", "r"]);
  assert.deepEqual(report.requirements[0].status.waitingOn, ["r"]);
  assert.deepEqual(report.counts, { missing: 1, unverified: 1 });
  assert.deepEqual(report.unexplained, ["group:other"]);
  const explanation = explainVision(document);
  assert.deepEqual(validateExplanation(explanation, document).errors, []);
  assert.match(explanation.steps[0].text, /may be missing: Live video/);
  assert.match(requirementPrompt(document, "live"), /Do not change code yet/);
  assert.deepEqual(validateExplanation(explainVision(base()), base()).errors, []);
});

test("undo restores requirements and the vision, and removing a planned part unlinks it", () => {
  const before = base();
  const after = edit(before, person, { ...add, nodeIds: ["idea"] }, { op: "set_vision", text: "Write", resources: ["A laptop"] });
  const undone = applyPatch(after, createPatch(before, after), "backward");
  assert.equal(undone.vision, undefined);
  assert.deepEqual(undone.requirements, []);
  assert.deepEqual(applyPatch(before, createPatch(before, after)).requirements, after.requirements);
  assert.equal(edit(after, agent, { op: "remove_node", id: "idea" }).requirements[0].nodeIds, undefined);
});
