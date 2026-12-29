import test from "node:test";
import assert from "node:assert/strict";
import { applyEdits, applyPatch, compareScenarios, compileContext, createPatch, readUnit, scenarioLines, scenarioProblems, setApprovalCheck } from "../out/index.js";

const now = new Date("2026-12-28T12:00:00Z");
// These tests are about amounts, so every signature that is there is accepted.
setApprovalCheck(() => true);
const cost = (id, more) => ({ signature: { key: "ada", at: "2026-12-01", value: "x" }, id, title: id, kind: "price", amount: "2.00", currency: "USD", per: "1,000 minutes", source: "https://example.com/p", checkedAt: "2026-12-01", approval: "approved", statedBy: "You", ...more });
const plan = (more) => ({ signature: { key: "ada", at: "2026-12-01", value: "x" }, id: "s", title: "Launch", uses: [], approval: "approved", statedBy: "You", ...more });
const run = (costs, ...scenarios) => compareScenarios({ project: { name: "Sample" }, costs, scenarios }, now);
const one = (costs, scenario) => run(costs, plan(scenario)).results[0];
const month = result => result.totals.map(({ currency, month, monthHigh, once }) => ({ currency, month, ...(monthHigh ? { monthHigh } : {}), ...(once ? { once } : {}) }));

test("what a price is for is read only when it is clear", () => {
  assert.deepEqual(readUnit("1,000 minutes"), { size: "1000", unit: "minute", every: "month" });
  assert.deepEqual(readUnit("1 million tokens"), { size: "1000000", unit: "token", every: "month" });
  assert.deepEqual(readUnit("GB"), { size: "1", unit: "gb", every: "month" });
  assert.deepEqual(readUnit("user per year"), { size: "1", unit: "user", every: "year" });
  assert.deepEqual(readUnit("month"), { size: "1", unit: "month", every: "month" });
  assert.deepEqual(readUnit("5 GB/month"), { size: "5", unit: "gb", every: "month" });
  assert.deepEqual(readUnit("year"), { size: "1", unit: "year", every: "year" });
  assert.deepEqual(readUnit("once"), { size: "1", unit: "once", every: "once" });
  for (const unclear of ["1.000 minutes", "GB an hour", "GB/day", "1,5 GB", "GB per hour", "0 minutes", "", "1,000"]) assert.equal(readUnit(unclear), undefined, unclear);
});
test("a scenario multiplies recorded prices by its quantities, exactly", () => {
  assert.deepEqual(month(one([cost("video")], { uses: [{ costId: "video", units: "40000" }] })), [{ currency: "USD", month: "80.00" }]);
  assert.deepEqual(month(one([cost("video", { amount: "0.1" }), cost("mail", { amount: "0.2" })], { uses: [{ costId: "video", units: "1000" }, { costId: "mail", units: "1000" }] })), [{ currency: "USD", month: "0.30" }]);
  assert.deepEqual(month(one([cost("video")], { people: "500", uses: [{ costId: "video", units: "30", each: true }] })), [{ currency: "USD", month: "30.00" }]);
  assert.deepEqual(month(one([cost("video")], { uses: [{ costId: "video", units: "1000", upTo: "5000" }] })), [{ currency: "USD", month: "2.00", monthHigh: "10.00" }]);
});
test("recorded bills are part of every scenario unless it leaves them out", () => {
  const costs = [cost("host", { kind: "recorded", amount: "10", per: "month" }), cost("domain", { kind: "recorded", amount: "24", per: "year" }), cost("logo", { kind: "recorded", amount: "99", per: "once" }), cost("euro", { kind: "recorded", amount: "5", per: "month", currency: "EUR" })];
  assert.deepEqual(month(one(costs, {})), [{ currency: "EUR", month: "5.00" }, { currency: "USD", month: "12.00", once: "99.00" }]);
  assert.deepEqual(month(one(costs, { without: ["host", "euro", "logo"] })), [{ currency: "USD", month: "2.00" }]);
});
test("a free allowance and a minimum count only when they can be read", () => {
  const uses = [{ costId: "video", units: "12000" }];
  assert.deepEqual(month(one([cost("video", { allowance: "10,000 minutes per month" })], { uses })), [{ currency: "USD", month: "4.00" }]);
  assert.deepEqual(month(one([cost("video", { allowance: "20,000 minutes" })], { uses })), [{ currency: "USD", month: "0.00" }]);
  assert.deepEqual(month(one([cost("video", { minimum: "USD 50.00" })], { uses })), [{ currency: "USD", month: "50.00" }]);
  const vague = one([cost("video", { allowance: "some minutes for new accounts", minimum: "EUR 5" })], { uses });
  assert.deepEqual(month(vague), [{ currency: "USD", month: "24.00" }]);
  assert.match(vague.notes.join(" "), /some minutes for new accounts.*not taken off/); assert.match(vague.notes.join(" "), /EUR 5.*not counted/);
});
test("what cannot be worked out is named and never counted as zero", () => {
  const result = one([cost("idea", { approval: "suggested" }), cost("odd", { per: "1.000 minutes" }), cost("video"), { id: "mail", title: "mail", kind: "unknown", approval: "approved", statedBy: "You" }, cost("each")],
    { uses: [{ costId: "idea", units: "1" }, { costId: "odd", units: "1" }, { costId: "gone", units: "1" }, { costId: "each", units: "1", each: true }] });
  assert.deepEqual(result.totals, []);
  assert.deepEqual(result.leftOut.map(item => item.id).sort(), ["each", "gone", "idea", "mail", "odd", "video"]);
  assert.match(result.leftOut.find(item => item.id === "video").why, /no quantity/); assert.match(result.leftOut.find(item => item.id === "each").why, /how many people/);
});
test("it says which quantity matters most", () => {
  const { matters } = one([cost("video", { allowance: "1,000 minutes" }), cost("ai", { amount: "1", per: "request" })], { people: "10", uses: [{ costId: "video", units: "1000" }, { costId: "ai", units: "3", each: true }] });
  assert.deepEqual(matters.map(({ what, adds }) => [what, adds]), [["people", "30.00"], ["ai", "30.00"], ["video", "2.00"]]);
});
test("the cheapest is named only when that is certain", () => {
  const costs = [cost("a"), cost("b", { amount: "3.00" })], use = (costId, more) => ({ uses: [{ costId, units: "1000", ...more }], without: [costId === "a" ? "b" : "a"] });
  assert.equal(run(costs, plan({ id: "x", title: "X", ...use("a") }), plan({ id: "y", title: "Y", ...use("b") })).lowest, "x");
  assert.equal(run(costs, plan({ id: "x", title: "X", ...use("a", { upTo: "9000" }) }), plan({ id: "y", title: "Y", ...use("b") })).lowest, undefined, "the ranges overlap");
  assert.equal(run(costs, plan({ id: "x", title: "X", uses: use("a").uses }), plan({ id: "y", title: "Y", ...use("b") })).lowest, undefined, "one is not complete");
  assert.equal(run([costs[0], { ...costs[1], currency: "EUR" }], plan({ id: "x", title: "X", ...use("a") }), plan({ id: "y", title: "Y", ...use("b") })).lowest, undefined, "two currencies");
});
test("a scenario in words keeps its assumptions, sources and doubts beside the amount", () => {
  const { results } = run([cost("video", { checkedAt: "2026-01-01" })], plan({ people: "500", uses: [{ costId: "video", units: "30", each: true, why: "a guess" }] }));
  const text = scenarioLines(results[0]).join("\n");
  assert.match(text, /^Launch: about USD 30\.00 per month/); assert.match(text, /500 people/); assert.match(text, /30 minutes? (?:for )?each/); assert.match(text, /a guess/);
  assert.match(text, /https:\/\/example\.com\/p, 2026-01-01/); assert.match(text, /more than 90 days/);
});

const base = () => ({ schema: "x", formatVersion: "1.0", project: { name: "Sample" }, nodes: [], relationships: [], evidence: [], costs: [cost("video")] });
const person = { author: "Ada", reason: "", actor: "person", now }, agent = { ...person, author: "Agent", actor: "agent" };
const add = { op: "add_scenario", title: "Launch", people: "500", uses: [{ costId: "video", units: "1,000" }] };
test("scenarios are added, changed and removed like costs, and an agent only suggests", () => {
  const made = applyEdits(base(), [add], agent); assert.deepEqual(made.errors, []);
  const [scenario] = made.document.scenarios;
  assert.deepEqual(scenario, { id: "scenario:launch", title: "Launch", people: "500", uses: [{ costId: "video", units: "1000" }], approval: "suggested", statedBy: "Agent" });
  assert.match(applyEdits(made.document, [{ op: "update_scenario", id: scenario.id, approved: true }], agent).errors.join(), /only a person/);
  const kept = applyEdits(made.document, [{ op: "update_scenario", id: scenario.id, approved: true, people: "900" }], person).document;
  assert.equal(kept.scenarios[0].approval, "approved"); assert.equal(kept.scenarios[0].people, "900");
  assert.match(applyEdits(kept, [{ op: "remove_scenario", id: scenario.id }], agent).errors.join(), /a person approved/);
  assert.equal(applyEdits(kept, [{ op: "remove_scenario", id: scenario.id }], person).document.scenarios, undefined);
  assert.deepEqual(applyPatch(base(), createPatch(base(), kept)).scenarios, kept.scenarios);
});
test("a scenario refuses quantities that are not numbers, costs that do not exist and secrets", () => {
  const refused = more => applyEdits(base(), [{ ...add, ...more }], person).errors.join(" ");
  assert.match(refused({ uses: [{ costId: "video", units: "many" }] }), /number/);
  assert.match(refused({ uses: [{ costId: "video", units: "1.000" }] }), /number/);
  assert.match(refused({ uses: [{ costId: "video", units: "10", upTo: "5" }] }), /smaller/);
  assert.match(refused({ uses: [{ costId: "gone", units: "1" }] }), /no cost/);
  assert.match(refused({ uses: [{ costId: "video", units: "1" }, { costId: "video", units: "2" }] }), /twice/);
  assert.match(refused({ uses: [{ costId: "video", units: "1", each: true }], people: undefined }), /how many people/);
  assert.match(refused({ uses: "video" }), /array/); assert.match(refused({ uses: [{ costId: "video", units: "1", extra: 1 }] }), /extra/);
  assert.match(refused({ text: "key AKIAIOSFODNN7EXAMPLE" }), /credential/);
  assert.match(refused({ people: "1; drop" }), /number/);
  assert.deepEqual(scenarioProblems(plan()), []); assert.ok(scenarioProblems({ ...plan(), uses: [null] }).length); assert.ok(scenarioProblems(null).length);
});
test("an agent gets the scenarios with the costs of the whole project", () => {
  const document = applyEdits(base(), [add, { op: "add_requirement", id: "r", title: "Cheap" }], person).document;
  assert.match(compileContext(document, [{ type: "requirement", id: "r" }], "Look").text, /Launch: about USD 2\.00 per month/);
});

test("an approval that nobody signed is not relied on", () => {
  const used = { uses: [{ costId: "calls", units: "1000" }] };
  const forged = one([cost("calls", { signature: undefined })], used);
  assert.deepEqual(forged.totals, []); assert.match(forged.leftOut[0].why, /not verified here/); assert.equal(forged.complete, false);
  const scenario = run([cost("calls")], plan({ ...used, signature: undefined })).results[0];
  assert.equal(scenario.approvalVerified, false);
  assert.match(scenarioLines(scenario).join("\n"), /Marked as approved, not verified here/);
  assert.equal(one([cost("calls")], used).approvalVerified, true);
});
