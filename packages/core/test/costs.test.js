import test from "node:test";
import assert from "node:assert/strict";
import { GraphIndex, applyEdits, applyPatch, compileContext, costFacts, costProblems, costsFor, createPatch, costLine, describeCosts } from "../out/index.js";

const node = (id, extra = {}) => ({ id, kind: "component", title: id, position: { x: 0, y: 0 }, ...extra });
const base = () => ({
  schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: "Sample" },
  nodes: [node("group:app", { tags: ["auto-generated"] }), node("file:db.ts", { parentId: "group:app", tags: ["auto-generated"], sources: [{ path: "db.ts", line: 1 }] }), node("idea", { verified: "proposed" })],
  relationships: [], evidence: []
});
const now = new Date("2026-12-27T12:00:00Z");
const person = { author: "Ada", reason: "", actor: "person", now };
const agent = { ...person, author: "Agent", actor: "agent" };
const edit = (document, options, ...edits) => { const result = applyEdits(document, edits, options); assert.deepEqual(result.errors, []); return result.document; };
const refused = (document, options, ...edits) => { const result = applyEdits(document, edits, options); assert.equal(result.document, undefined); return result.errors.join("\n"); };
const invoice = { op: "add_cost", id: "c", title: "Database", kind: "recorded", amount: "25.00", currency: "USD", per: "month", source: "Invoice 2026-12", checkedAt: "2026-12-01" };

test("an amount is refused without a source or without a date", () => {
  assert.match(refused(base(), person, { ...invoice, source: undefined }), /source/);
  assert.match(refused(base(), person, { ...invoice, source: "  " }), /source/);
  assert.match(refused(base(), person, { ...invoice, checkedAt: undefined }), /date/);
  assert.deepEqual(edit(base(), person, invoice).costs, [{ id: "c", title: "Database", kind: "recorded", amount: "25.00", currency: "USD", per: "month", source: "Invoice 2026-12", checkedAt: "2026-12-01", approval: "approved", statedBy: "Ada" }]);
});

test("a date must exist and must not lie in the future", () => {
  for (const checkedAt of ["2026-02-30", "27/12/2026", "2026-12-29"]) assert.match(refused(base(), person, { ...invoice, checkedAt }), /date/, checkedAt);
  // Someone ahead of UTC may already be on the next day.
  edit(base(), person, { ...invoice, checkedAt: "2026-12-28" });
});

test("an amount is an exact decimal with a currency and a unit", () => {
  for (const amount of ["1,000", "-5", "1e3", "free", ".5", "5."]) assert.match(refused(base(), person, { ...invoice, amount }), /amount/, amount);
  for (const currency of ["$", "usd", "DOLLARS"]) assert.match(refused(base(), person, { ...invoice, currency }), /currency/, currency);
  assert.match(refused(base(), person, { ...invoice, per: undefined }), /per/);
  assert.equal(edit(base(), person, { ...invoice, amount: "0.0005" }).costs[0].amount, "0.0005");
});

test("an unknown cost has no amount and is never shown as zero", () => {
  const unknown = { op: "add_cost", id: "u", title: "Support time", kind: "unknown" };
  assert.match(refused(base(), person, { ...unknown, amount: "0", currency: "USD", per: "month", source: "x", checkedAt: "2026-12-01" }), /unknown/i);
  const facts = costFacts(edit(base(), person, unknown).costs[0], now);
  assert.equal(facts.amount, "Not known");
  assert.match(refused(base(), person, { ...invoice, amount: undefined }), /amount/);
});

test("a share, an estimate and a forecast say how they were worked out", () => {
  for (const kind of ["allocated", "estimated", "forecast"]) {
    assert.match(refused(base(), person, { ...invoice, kind }), /worked out/, kind);
    edit(base(), person, { ...invoice, kind, text: "Half of the shared invoice" });
  }
  assert.match(refused(base(), person, { ...invoice, kind: "guess" }), /kind/);
});

test("a web source must be a plain https address, and credentials are refused", () => {
  for (const source of ["http://example.com/pricing", "https://ada:secret@example.com", "javascript:alert(1)", `https://example.com/?key=ghp_${"a".repeat(36)}`]) assert.match(refused(base(), person, { ...invoice, source }), /source/, source);
  assert.equal(costFacts(edit(base(), person, { ...invoice, source: "https://example.com/pricing" }).costs[0], now).link, "https://example.com/pricing");
  assert.equal(costFacts(edit(base(), person, invoice).costs[0], now).link, undefined);
});

test("an agent can only suggest a cost, and cannot change one a person approved", () => {
  const suggested = edit(base(), agent, invoice);
  assert.equal(suggested.costs[0].approval, "suggested");
  assert.match(refused(suggested, agent, { op: "update_cost", id: "c", approved: true }), /only a person/);
  const approved = edit(suggested, person, { op: "update_cost", id: "c", approved: true });
  assert.equal(approved.costs[0].approval, "approved");
  assert.match(refused(approved, agent, { op: "update_cost", id: "c", title: "Other" }), /approved/);
  assert.match(refused(approved, agent, { op: "remove_cost", id: "c" }), /approved/);
  assert.equal(edit(approved, person, { op: "remove_cost", id: "c" }).costs, undefined);
});

test("a new amount cannot keep the source and date of the old one", () => {
  const document = edit(base(), person, invoice);
  assert.match(refused(document, person, { op: "update_cost", id: "c", amount: "30" }), /source and the date/);
  const changed = edit(document, person, { op: "update_cost", id: "c", amount: "30", source: "Invoice 2027-01", checkedAt: "2026-12-27" });
  assert.deepEqual([changed.costs[0].amount, changed.costs[0].checkedAt], ["30", "2026-12-27"]);
  assert.equal(edit(document, person, { op: "update_cost", id: "c", title: "Main database" }).costs[0].amount, "25.00");
  const unknown = edit(document, person, { op: "update_cost", id: "c", kind: "unknown" }).costs[0];
  assert.deepEqual([unknown.amount, unknown.currency, unknown.per, unknown.checkedAt], [undefined, undefined, undefined, undefined]);
});

test("a cost older than 90 days is shown as out of date", () => {
  const at = checkedAt => costFacts(edit(base(), person, { ...invoice, checkedAt }).costs[0], now).outdated;
  assert.equal(at("2026-09-28"), false);
  assert.equal(at("2026-09-27"), true);
});

test("a cost belongs to the parts it is linked to, and undo and removal keep that right", () => {
  const before = base();
  const document = edit(before, person, { ...invoice, nodeIds: ["file:db.ts", "idea"] });
  const index = new GraphIndex(document);
  assert.deepEqual(costsFor(document, index, "group:app").map(item => item.id), ["c"]);
  assert.deepEqual(costsFor(document, index, "idea").map(item => item.id), ["c"]);
  assert.match(refused(before, person, { ...invoice, nodeIds: ["nothing"] }), /no node/);
  assert.deepEqual(edit(document, person, { op: "remove_node", id: "idea" }).costs[0].nodeIds, ["file:db.ts"]);
  assert.deepEqual(applyPatch(document, createPatch(before, document), "backward").costs, []);
  assert.deepEqual(applyPatch(before, createPatch(before, document)).costs, document.costs);
});

test("every place that states an amount states its source and date with it", () => {
  const document = edit(base(), person, { ...invoice, nodeIds: ["file:db.ts"] }, { op: "add_cost", id: "e", title: "Video", kind: "price", amount: "1", currency: "USD", per: "1,000 minutes", source: "https://example.com/pricing", checkedAt: "2026-08-01" });
  const lines = [compileContext(document, [{ type: "part", id: "file:db.ts" }], "Look").text, ...describeCosts(document, now).map(item => JSON.stringify(item)), ...document.costs.map(item => costLine(document, item, now))].join("\n").split("\n").filter(line => /25\.00|USD 1\b|"amount":"1"/.test(line));
  assert.equal(lines.length, 5);
  for (const line of lines) assert.match(line, /Invoice 2026-12[^]*2026-12-01|example\.com\/pricing[^]*2026-08-01/, line);
  assert.match(describeCosts(document, now).find(item => item.id === "e").warning, /out of date/);
});

test("a stored record is checked by the same rules", () => {
  const [record] = edit(base(), person, invoice).costs;
  assert.deepEqual(costProblems(record), []);
  assert.match(costProblems({ ...record, source: undefined }).join(), /source/);
  assert.match(costProblems({ ...record, checkedAt: undefined }).join(), /date/);
  assert.match(costProblems({ ...record, amount: 25 }).join(), /amount/);
});

test("a field that does not belong to a cost is refused by name", () => {
  assert.match(refused(base(), agent, { ...invoice, planned: true }), /planned does not belong to a cost/);
  assert.match(refused(edit(base(), person, invoice), person, { op: "update_cost", id: "c", summary: "x" }), /summary does not belong to a cost/);
});
