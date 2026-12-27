import test from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS, explainNode, findContradictions, readAssistantReply } from "../out/index.js";

const node = (id, title, extra = {}) => ({ id, kind: "software:file", title, ...extra });
const edge = (source, target, extra = {}) => ({ id: `${source}>${target}`, source, target, kind: "imports", certainty: "confirmed", evidenceRefs: ["ev"], ...extra });
const map = () => ({ formatVersion: "1.0", project: { id: "p", name: "P" }, evidence: [{ id: "ev", kind: "source", summary: "seen" }], annotations: [],
  nodes: [node("shop", "Shop", { kind: "group" }), node("cart", "Cart", { parentId: "shop" }), node("pay", "pay.ts"), node("bank", "Bank client"), node("mail", "Mail"), node("later", "Refunds", { verified: "proposed" }), node("u1", "Utils"), node("u2", "Utils")],
  relationships: [edge("cart", "pay"), edge("pay", "bank"), edge("mail", "bank", { certainty: "inferred" }), edge("later", "pay", { certainty: "proposed" })] });
const check = (texts, options) => findContradictions(map(), [texts].flat().map(item => typeof item === "string" ? { text: item, certainty: "inferred" } : item), options).map(item => item.text);

test("statements in one answer that cannot both be true are found", () => {
  assert.match(check(["Mail uses pay.ts.", "Mail does not use pay.ts."])[0], /“Mail uses pay\.ts\.” and “Mail does not use pay\.ts\.” cannot both be true/);
  assert.match(check(["Nothing uses Mail.", "The Cart module imports Mail and pay.ts."])[0], /cannot both be true/);
  assert.match(check(["Mail has no dependencies.", "Bank client is used by Mail."])[0], /cannot both be true/);
  assert.match(check(["3 parts use pay.ts directly.", "5 files depend directly on pay.ts."])[0], /different numbers/);
  assert.match(check([{ text: "It is safe.", certainty: "confirmed" }, { text: "It is safe", certainty: "unknown" }])[0], /called confirmed and also unknown/);
});
test("statements that the map contradicts are found, also for a group", () => {
  assert.match(check("`pay.ts` does not import Bank client.")[0], /the map records that pay\.ts uses Bank client/);
  assert.match(check("Bank client depends on pay.ts.")[0], /opposite direction: pay\.ts uses Bank client/);
  assert.match(check("The Shop group never uses pay.ts.")[0], /Shop uses pay\.ts/);
  assert.match(check("pay.ts is not used by anything.")[0], /Cart uses pay\.ts/);
  assert.match(check("Nothing depends on Bank client.")[0], /pay\.ts uses Bank client/);
  const document = map(); document.relationships.push(edge("bank", "cart"), edge("mail", "shop"));
  assert.match(findContradictions(document, [{ text: "Nothing uses Shop." }])[0].text, /Mail uses Shop/, "the part itself is named before a file inside it");
  assert.match(check({ text: "Refunds work.", certainty: "confirmed", nodeIds: ["later"] })[0], /marks what it points at as planned/);
  assert.deepEqual(check("pay.ts does not import Bank client.", { againstMap: false }), []);
});
test("an answer that contradicts an earlier one is found, unless it says so", () => {
  const earlier = ["Mail uses pay.ts. That is all."];
  assert.match(check("Mail does not use pay.ts.", { earlier })[0], /an earlier answer said “Mail uses pay\.ts\.”/);
  assert.match(check("Nothing uses pay.ts.", { earlier, againstMap: false })[0], /earlier answer/);
  assert.deepEqual(check(["My earlier answer was wrong.", "Mail does not use pay.ts."], { earlier }), []);
});
test("suggested changes that conflict are found", () => {
  assert.match(check("ok", { edits: [{ op: "update_node", id: "pay", title: "A" }, { op: "update_node", id: "pay", title: "B" }] })[0], /title of pay twice/);
  assert.match(check("ok", { edits: [{ op: "remove_node", id: "x" }, { op: "connect", source: "x", target: "pay" }] })[0], /remove x and also/);
  assert.match(check("No changes are needed.", { edits: [{ op: "annotate", text: "n" }] })[0], /also suggests changes/);
});
test("what can be true together raises no alarm", () => {
  for (const texts of [
    ["Cart uses pay.ts.", "Bank client is used by pay.ts.", "Cart does not use Bank client directly.", "Cart depends indirectly on Bank client."],
    ["If Mail used pay.ts, it would break.", "Mail does not use pay.ts."], ["Mail should not use Bank client."], ["Bank client could use pay.ts."],
    ["Mail does not use Bank client."], // The map only infers this connection.
    ["Utils uses pay.ts.", "Utils does not use pay.ts."], // Two parts share this name.
    ["Nothing else uses pay.ts."], ["Mail uses pay.ts.x and my-pay.ts."], ["2 other parts use pay.ts.", "3 parts use pay.ts."],
    [{ text: "Bank client uses pay.ts.", certainty: "proposed" }], ["Shop uses Cart.", "Cart does not use Shop."], ["Does Cart not use pay.ts?"], [""]
  ]) assert.deepEqual(check(texts), [], JSON.stringify(texts));
});
test("Revim's own answers never contradict the map, and give one conclusion", () => {
  const document = map();
  for (const { id } of document.nodes) for (const question of Object.keys(QUESTIONS)) {
    const { steps } = explainNode(document, id, question);
    assert.deepEqual(findContradictions(document, steps), [], `${id} ${question}`);
    if (question !== "flow") assert.equal(steps.length, 1, `${id} ${question}`);
  }
});
test("a group without connections of its own answers with those of its parts", () => {
  assert.match(explainNode(map(), "shop", "how").steps[0].text, /needs 2 parts\..*\nIt uses 1 of them directly\. The other 1 is needed by those\.$/);
  assert.match(explainNode(map(), "shop", "explain").steps[0].text, /Relies directly on: pay\.ts\./);
  assert.match(explainNode(map(), "shop", "flow").steps[0].text, /reach 2 parts/);
});
test("a reply reports its contradictions and does not call them confirmed", () => {
  const reply = readAssistantReply(JSON.stringify({ title: "Pay", steps: [{ text: "pay.ts does not use Bank client.", certainty: "confirmed", evidenceRefs: ["ev"], nodeIds: ["pay"] }], edits: [] }), map(), "Model", "q");
  assert.deepEqual(reply.errors, []); assert.equal(reply.contradictions.length, 1); assert.equal(reply.explanation.steps[0].certainty, "inferred");
});
test("hostile names and long texts are read quickly", () => {
  const document = map(); document.nodes.push(node("x", "(a+)+$"), node("y", "[z"));
  const started = Date.now();
  findContradictions(document, [{ text: `${"Cart uses pay.ts, ".repeat(220)} (a+)+$ uses [z ` }, { text: `${"Cart ".repeat(800)}` }]);
  assert.ok(Date.now() - started < 1000, `${Date.now() - started} ms`);
});
