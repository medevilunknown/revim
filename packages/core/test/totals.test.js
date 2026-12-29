import test from "node:test";
import assert from "node:assert/strict";
import { setApprovalCheck, summarizeCosts, totalLine } from "../out/index.js";

// These tests are about amounts, so every signature that is there is accepted.
setApprovalCheck(() => true);
const cost = (id, more) => ({ signature: { key: "ada", at: "2026-12-01", value: "x" }, id, title: id, kind: "recorded", amount: "10.00", currency: "USD", per: "month", source: "invoice", checkedAt: "2026-12-01", approval: "approved", statedBy: "You", ...more });
const now = new Date("2026-12-28"), of = (...costs) => summarizeCosts({ project: { name: "Sample" }, costs }, now);

test("only amounts that really add up are added, and exactly", () => {
  const { totals } = of(cost("a", { amount: "0.1" }), cost("b", { amount: "0.2" }), cost("c", { per: "year", amount: "120" }), cost("d", { currency: "EUR" }), cost("e", { kind: "estimated", workedOut: "x", amount: "5" }), cost("f", { per: "once", amount: "99.99999999" }));
  assert.deepEqual(totals.map(({ from, ...item }) => ({ ...item, count: from.length })), [
    { currency: "EUR", basis: "recorded", month: "10.00", count: 1 },
    { currency: "USD", basis: "recorded", month: "0.30", year: "120.00", altogether: "123.60", once: "99.99999999", count: 4 },
    { currency: "USD", basis: "expected", month: "5.00", count: 1 }]);
  assert.equal(totalLine(totals[1]), "Recorded: USD 0.30 per month, USD 120.00 per year, USD 99.99999999 once. Months and years together: USD 123.60 per year. From 4 records.");
});
test("what cannot be added is named with its reason", () => {
  const { totals, leftOut, advice } = of(cost("price", { kind: "price" }), cost("share", { kind: "allocated", workedOut: "half" }), cost("idea", { approval: "suggested" }), cost("minutes", { per: "1,000 minutes" }), { id: "u", title: "mail", kind: "unknown", approval: "approved", statedBy: "You" });
  assert.deepEqual(totals, []);
  assert.deepEqual(leftOut.map(item => item.id), ["price", "share", "idea", "minutes", "u"]);
  assert.match(advice.join(" "), /higher.*"mail"/); assert.match(advice.join(" "), /estimate/);
});
test("a bill recorded twice and an old amount are pointed out", () => {
  const { advice } = of(cost("a", { title: "Host" }), cost("b", { title: "host" }), cost("c", { checkedAt: "2026-01-01" }));
  assert.match(advice.join(" "), /recorded twice/); assert.match(advice.join(" "), /Look again at "c"/);
});
test("an amount whose approval nobody signed is left out", () => {
  const { totals, leftOut } = of(cost("a"), cost("b", { signature: undefined }));
  assert.deepEqual(totals.map(item => item.from), [["a"]]);
  assert.match(leftOut[0].why, /not verified here/);
});
