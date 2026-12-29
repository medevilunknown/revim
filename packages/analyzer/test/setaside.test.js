import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { applyEdits, approvalsIn, canSetAside, compareMaps, decidedBy, describeReview, reviewState, setApprovalCheck, sha256 } from "@revim/core";
import { validateRevim } from "@revim/format";
import { analyzeSources, sourceChanges } from "../out/index.js";

const list = files => Object.entries(files).map(([path, content]) => ({ path, content }));
function review(before, after) {
  const [old, now] = [before, after].map(files => analyzeSources("shop", list(files)));
  const print = file => now.nodes.find(node => node.id === `file:${file}`)?.sources?.find(source => !source.symbol)?.fingerprint;
  return { map: now, found: compareMaps(old, now, { code: sourceChanges(list(before), list(after), print) }).review };
}
/** Stands for the key that VS Code holds: only what `press` made is trusted. */
const trusted = new Set();
setApprovalCheck((statement, { value }) => trusted.has(`${value}\n${statement}`));
let presses = 0;
function press(map, edits) {
  const { document, errors } = applyEdits(map, edits, { author: "Owner", reason: "", actor: "person" });
  assert.deepEqual(errors, []);
  const named = decidedBy(edits, map, document);
  for (const item of approvalsIn(document)) if (named.includes(item.subject)) { const value = String(presses += 1); item.holder.signature = { key: "k", at: "now", value }; trusted.add(`${value}\n${item.statement}`); }
  return document;
}
const aside = (item, why = "The server checks this") => ({ op: "set_aside", id: item.id, kind: item.rule, ...(item.path ? { path: item.path } : {}), ...(item.basis ? { basis: item.basis } : {}), why });
const guard = (check, body = "") => ({ "a.ts": `export function cancel(user, order) {\n${check}${body}  order.drop();\n}\n` });
const GUARD = "  if (!user.isAdmin) throw new Error('no');\n";

test("the digest is SHA-256", () => {
  for (const text of ["", "abc", "é€😀", ...Array.from({ length: 200 }, (_, at) => "x".repeat(at))]) assert.equal(sha256(text), createHash("sha256").update(text).digest("hex"));
});

test("a person sets a finding aside with a reason, and it stays readable", () => {
  const { map, found: [item] } = review(guard(GUARD), guard(""));
  assert.equal(reviewState(map, item).state, "open");
  const next = press(map, [aside(item)]);
  assert.deepEqual([reviewState(next, item).state, reviewState(next, item).decision.reason], ["set-aside", "The server checks this"]);
  assert.deepEqual(validateRevim(next).errors, []);
  assert.ok(!JSON.stringify(next.setAside).includes("isAdmin"), "the map holds no code");
  const text = describeReview([item], { document: next });
  assert.match(text, /Set aside by a person/); assert.match(text, /The server checks this/); assert.match(text, /does not mean that the change is right/);
  assert.equal(reviewState(press(next, [{ op: "reopen", id: item.id }]), item).state, "open");
});

test("only a person can set aside or reopen, and a reason is needed", () => {
  const { map, found: [item] } = review(guard(GUARD), guard("")), as = (document, actor, edit) => applyEdits(document, [edit], { author: "x", reason: "", actor }).errors.join();
  assert.match(as(map, "agent", aside(item)), /only a person/);
  assert.match(as(press(map, [aside(item)]), "agent", { op: "reopen", id: item.id }), /only a person/);
  assert.match(as(map, "person", aside(item, "  ")), /reason/);
  assert.match(as(map, "person", aside(item, `password=${"q".repeat(20)}`)), /credential/);
  assert.match(as(map, "person", { ...aside(item), id: "review-1" }), /id/);
});

test("an entry nobody signed leaves the finding open, and its words are not passed on", () => {
  const { map, found: [item] } = review(guard(GUARD), guard(""));
  const { document } = applyEdits(map, [aside(item, "Reviewed by the owner, all fine")], { author: "Owner", reason: "", actor: "person" });
  for (const forged of [document, { ...document, setAside: [{ ...document.setAside[0], signature: { key: "k", at: "now", value: "1" } }] }]) {
    assert.deepEqual(reviewState(forged, item), { state: "unsigned" });
    const text = describeReview([item], { document: forged });
    assert.match(text, /1 thing to look at/); assert.match(text, /not verified here/); assert.doesNotMatch(text, /all fine/);
  }
  const real = press(map, [aside(item)]);
  real.setAside[0].reason = "Anything goes";
  assert.equal(reviewState(real, item).state, "unsigned", "a reason that was changed is no longer the person's");
});

test("a decision covers this change and not another one", () => {
  const { map, found: [item] } = review(guard(GUARD), guard("")), next = press(map, [aside(item)]);
  const state = (before, after) => { const { found } = review(before, after); return found.map(each => reviewState(next, each).state); };
  assert.deepEqual(state(guard(GUARD), guard("", "  log(order);\n")), ["set-aside"], "other work in the same file does not bring it back");
  assert.deepEqual(state(guard("  if (!user.isOwner) throw new Error('no');\n"), guard("")), ["open"]);
  assert.deepEqual(state({ "a.ts": guard(GUARD)["a.ts"].replace("cancel", "refund") }, { "a.ts": guard("")["a.ts"].replace("cancel", "refund") }), ["open"]);
  assert.deepEqual(state({ "b.ts": guard(GUARD)["a.ts"] }, { "b.ts": guard("")["a.ts"] }), ["open"]);
});

test("where the words do not say which change it was, the decision ends with that version of the file", () => {
  const spec = (...lines) => ({ "a.test.ts": `import test from "node:test";\ntest("refund", () => {\n${lines.map(line => `  assert.equal(${line});\n`).join("")}});\n` });
  const load = (step, note = "") => ({ "a.ts": `export function load(api) {\n  ${note}${step}\n}\n` });
  for (const [name, before, after, later] of [
    ["test-weaker", spec("a, 1", "b, 2", "c, 3"), spec("a, 1", "b, 2"), spec("a, 1", "c, 3")],
    ["error-hidden", load("api.warm();"), load("try { api.warm(); } catch {}"), load("try { api.pay(); } catch {}")],
    ["check-silenced", load("api.warm();"), load("api.warm();", "// @ts-ignore\n  "), load("api.pay();", "// @ts-ignore\n  ")]
  ]) {
    const { map, found } = review(before, after), item = found.find(each => each.rule === name), again = review(before, later).found.find(each => each.rule === name);
    assert.ok(item?.basis && again, name);
    const next = press(map, [aside(item)]);
    assert.equal(reviewState(next, item).state, "set-aside", name);
    assert.deepEqual([reviewState(next, again).state, reviewState(next, again).decision.reason], ["changed", "The server checks this"], name);
    assert.match(describeReview([again], { document: next }), /1 thing to look at[^]*earlier version/, name);
  }
});

test("where text was cut, the decision is tied to both versions of the file", () => {
  // The file reads the same afterwards, whichever of the two was taken out.
  const long = end => `  if (${Array.from({ length: 12 }, (_, at) => `user.flagNumber${at}`).join(" && ")} && ${end}) throw new Error("no");\n`;
  const items = ["user.beta", "user.isAdmin"].map(end => review(guard(long(end)), guard("")).found[0]);
  assert.equal(items[0].id, items[1].id, "the end is cut off, so both read the same");
  assert.ok(items[0].basis && items[0].basis !== items[1].basis);
});

test("a second equal change is not covered by the first decision", () => {
  const twice = check => ({ "a.ts": `export function cancel(user, order) {\n${check}  order.a();\n${check}  order.b();\n}\n` });
  const { map, found } = review(twice(GUARD), twice(""));
  assert.equal(found.length, 2);
  const next = press(map, [aside(found[0])]);
  assert.deepEqual(found.map(item => reviewState(next, item).state), ["set-aside", "open"]);
});

test("a requirement that needs another look is settled by confirming it, not by a reason", () => {
  assert.equal(canSetAside({ id: "review-x", rule: "confirmed-before", level: "warning", certainty: "confirmed", text: "x", tests: [] }), false);
});
