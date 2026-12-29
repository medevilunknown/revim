import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, mergeGeneratedDocument } from "../out/index.js";
import { GraphIndex, applyEdits, memoryStatus, setApprovalCheck } from "@revim/core";

const files = object => Object.entries(object).map(([path, content]) => ({ path, content }));
const base = { "src/pay/card.ts": "export const charge = 1; export const refund = 2;", "src/pay/shop.ts": 'import { charge } from "./card"; import "react";', "src/pay/other.ts": "export const other = 1;" };

function customised() {
  const first = analyzeSources("P", files(base));
  const card = first.nodes.find(node => node.id === "file:src/pay/card.ts");
  card.position = { x: 900, y: 700 };
  card.presentation = { title: "Card payments" };
  card.parentId = "money";
  first.nodes.push({ id: "money", kind: "feature", title: "Money", position: { x: 0, y: 0 }, tags: [], sources: [{ path: "src/pay/card.ts" }] });
  first.relationships.push({ id: "mine", source: "money", target: card.id, kind: "uses" });
  first.annotations.push({ id: "n", nodeId: card.id, text: "careful" });
  return first;
}

test("a renamed file keeps its place, name, group, notes and connections", () => {
  const { "src/pay/card.ts": card, ...rest } = base;
  const after = analyzeSources("P", files({ ...rest, "src/pay/payment-card.ts": card, "src/pay/shop.ts": 'import { charge } from "./payment-card"; import "react";', "src/pay/brand-new.ts": "export const z = 1;" }));
  const merged = mergeGeneratedDocument(after, customised());
  const moved = merged.nodes.find(node => node.id === "file:src/pay/payment-card.ts");
  assert.deepEqual(moved.position, { x: 900, y: 700 });
  assert.equal(moved.presentation.title, "Card payments");
  assert.equal(moved.title, "payment-card.ts");
  assert.equal(moved.parentId, "money");
  assert.equal(merged.annotations[0].nodeId, moved.id);
  assert.equal(merged.relationships.find(edge => edge.id === "mine").target, moved.id);
  assert.equal(merged.nodes.find(node => node.id === "money").sources[0].path, "src/pay/payment-card.ts");
  assert.equal(merged.nodes.some(node => node.id === "file:src/pay/card.ts"), false);
});

test("a named folder group follows a folder rename", () => {
  const first = analyzeSources("P", files(base));
  const group = first.nodes.find(node => node.id === "group:src/pay");
  group.presentation = { title: "Payments" }; group.position = { x: 444, y: 333 };
  const merged = mergeGeneratedDocument(analyzeSources("P", files(Object.fromEntries(Object.entries(base).map(([path, text]) => [path.replace("pay/", "billing/"), text])))), first);
  const renamed = merged.nodes.find(node => node.id === "group:src/billing");
  assert.equal(renamed.presentation.title, "Payments");
  assert.deepEqual(renamed.position, { x: 444, y: 333 });
});

test("an unrelated new file never inherits a deleted file's place", () => {
  const { "src/pay/card.ts": _gone, ...rest } = base;
  const merged = mergeGeneratedDocument(analyzeSources("P", files({ ...rest, "src/pay/login.ts": "export const signIn = 1; export const signOut = 2;" })), customised());
  assert.equal(merged.nodes.find(node => node.id === "file:src/pay/login.ts").presentation, undefined);
});

test("identical candidates are left alone instead of guessed", () => {
  const twins = analyzeSources("P", files({ "a/x.ts": "export const one = 1; export const two = 2;" }));
  twins.nodes.find(node => node.id === "file:a/x.ts").presentation = { title: "Mine" };
  const text = "export const one = 1; export const two = 2;";
  const merged = mergeGeneratedDocument(analyzeSources("P", files({ "b/p.ts": text, "c/q.ts": text })), twins);
  assert.equal(merged.nodes.some(node => node.presentation), false);
});

test("only changed files are read again, and a half-typed file keeps its last complete reading", () => {
  const cache = new Map();
  const first = analyzeSources("P", files(base), [], { cache });
  const facts = cache.get("src/pay/card.ts").facts;
  const problems = [];
  const broken = analyzeSources("P", files({ ...base, "src/pay/shop.ts": "import {" }), [], { cache, problems });
  assert.equal(cache.get("src/pay/card.ts").facts, facts);
  assert.deepEqual(broken.relationships, first.relationships);
  assert.deepEqual([problems[0].path, problems[0].usedEarlierVersion], ["src/pay/shop.ts", true]);
  const removed = analyzeSources("P", files({ "src/pay/card.ts": base["src/pay/card.ts"] }), [], { cache });
  assert.equal(removed.nodes.filter(node => node.id.startsWith("file:")).length, 1);
  assert.equal(cache.size, 1);
});

test("one broken file does not stop a scan and is marked as partly read", () => {
  const problems = [];
  const document = analyzeSources("P", files({ "a.ts": 'import "./b";\nconst x = {', "b.ts": "" }), [], { problems });
  assert.equal(problems.length, 1);
  assert.ok(document.relationships.some(edge => edge.id === "import:file:a.ts->file:b.ts"));
  assert.match(document.nodes.find(node => node.id === "file:a.ts").claims[0].text, /Only partly read/);
});

test("group connections stay small however many imports they stand for", () => {
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`src/one/f${i}.ts`, 'import "../two/t";']));
  const edge = analyzeSources("P", files({ ...many, "src/two/t.ts": "" })).relationships.find(item => item.id === "group-dependency:group:src/one->group:src/two");
  assert.equal(edge.evidenceRefs.length, 12);
  assert.match(edge.label, /^40 imports/);
});

test("a cost survives reading the source again and follows a renamed file", () => {
  const before = customised();
  const cost = { id: "c", title: "Card fees", kind: "price", amount: "0.25", currency: "EUR", per: "payment", source: "https://example.com/fees", checkedAt: "2026-12-01", approval: "approved", statedBy: "Ada", nodeIds: ["file:src/pay/card.ts"] };
  before.costs = [cost];
  assert.deepEqual(mergeGeneratedDocument(analyzeSources("P", files(base)), structuredClone(before)).costs, [cost]);
  const { "src/pay/card.ts": card, ...rest } = base;
  const after = analyzeSources("P", files({ ...rest, "src/pay/payment-card.ts": card, "src/pay/shop.ts": 'import { charge } from "./payment-card"; import "react";' }));
  assert.deepEqual(mergeGeneratedDocument(after, before).costs, [{ ...cost, nodeIds: ["file:src/pay/payment-card.ts"] }]);
});

test("a note about the code stops counting after a real change, also in a file that the code uses", t => {
  const remember = document => applyEdits(document, [{ op: "add_memory", id: "m", kind: "fact", text: "A charge is final", nodeIds: ["file:src/pay.ts"] }], { author: "Ada", reason: "", actor: "person" }).document;
  const read = files => analyzeSources("P", Object.entries(files).map(([path, content]) => ({ path, content })), [], {});
  const sources = { "src/pay.ts": 'import { fee } from "./fee";\nexport function charge(n: number) { return n + fee(); }\n', "src/fee.ts": "export function fee() { return 2; }\nexport function other() { return 1; }\n" };
  // The signature is accepted as it is. Whether the code changed is what counts here.
  setApprovalCheck(() => true); t.after(() => setApprovalCheck(() => false));
  const before = remember(read(sources)); before.memory[0].signature = { key: "k", at: "now", value: "v" };
  const state = changes => { const document = mergeGeneratedDocument(read({ ...sources, ...changes }), structuredClone(before)); return memoryStatus(new GraphIndex(document), document.memory[0]).state; };
  assert.equal(state({}), "current");
  assert.equal(state({ "src/pay.ts": `// Pays.\n${sources["src/pay.ts"].replace("return n", "return  n")}` }), "current", "a comment and spacing");
  assert.equal(state({ "src/fee.ts": sources["src/fee.ts"].replace("return 1", "return 9") }), "current", "a function that it does not use");
  assert.equal(state({ "src/fee.ts": sources["src/fee.ts"].replace("return 2", "return 3") }), "recheck");
  assert.equal(state({ "src/pay.ts": sources["src/pay.ts"].replace("n +", "n -") }), "recheck");
});

test("a note follows a renamed file", () => {
  const before = customised();
  before.memory = [{ id: "m", kind: "decision", text: "One provider", approval: "approved", statedBy: "Ada", statedAt: "2026-12-28T12:00:00.000Z", nodeIds: ["file:src/pay/card.ts"] }];
  const { "src/pay/card.ts": card, ...rest } = base;
  const after = analyzeSources("P", files({ ...rest, "src/pay/payment-card.ts": card, "src/pay/shop.ts": 'import { charge } from "./payment-card"; import "react";' }));
  assert.deepEqual(mergeGeneratedDocument(after, before).memory[0].nodeIds, ["file:src/pay/payment-card.ts"]);
});
