import test from "node:test";
import assert from "node:assert/strict";
import { approvalsIn, hash, setApprovalCheck, GraphIndex, applyEdits, compareMaps, describeChangeset, requirementStatus } from "@revim/core";
import { analyzeSources, mergeGeneratedDocument } from "../out/index.js";

const files = {
  "src/orders/create.ts": 'import { save } from "../db/orders";\nexport function create(total: number) { return save(total); }\nexport const LIMIT = 10;\n',
  "src/db/orders.ts": "export function save(total: number) { return total; }\n",
  "src/auth/session.ts": "export function allowed(user: string) { return user === \"ada\"; }\n",
  "src/api/routes.ts": 'import { create } from "../orders/create";\napp.get("/orders", () => create(1));\n',
  "src/orders/create.test.ts": 'import { create } from "./create";\ncreate(1);\n',
  "db/schema.sql": "create table orders (id bigint, total int);\n"
};
const scan = (sources, previous) => { const next = analyzeSources("Shop", Object.entries(sources).map(([path, content]) => ({ path, content }))); return previous ? mergeGeneratedDocument(next, previous) : next; };
const change = edits => { const before = scan(files); return compareMaps(before, scan({ ...files, ...edits }, before)); };
const walk = area => [...area.parts, ...area.areas.flatMap(walk)];
const factsOf = (changeset, id) => changeset.areas.flatMap(walk).find(part => part.nodeId === id)?.facts.map(fact => `${fact.kind}: ${fact.text}`) ?? [];

test("comments, spacing and quotes are not changes", () => {
  const result = change({ "src/orders/create.ts": "import { save } from '../db/orders'\n;\n// Explains nothing.\nexport function create( total: number ) {\n  /* why */ return save( total );\n}\n\nexport const LIMIT = 10;\n" });
  assert.equal(result.areas.length, 0);
  assert.equal(result.headline, "Nothing changed that Revim can see.");
});
test("a change inside a function names the function and what it can reach", () => {
  const result = change({ "src/db/orders.ts": "export function save(total: number) { return total * 2; }\n" });
  assert.deepEqual(factsOf(result, "file:src/db/orders.ts"), ["logic: Code changed inside save"]);
  assert.deepEqual(result.affected, ["file:src/api/routes.ts", "file:src/orders/create.ts"]);
  assert.deepEqual(result.tests, ["file:src/orders/create.test.ts"]);
  assert.equal(result.files, 1);
});
test("changed code that no test reaches is named, also when another change is tested", () => {
  const both = change({ "src/db/orders.ts": "export function save(total: number) { return total * 2; }\n", "src/auth/session.ts": "export function allowed(user: string) { return true; }\n" });
  assert.deepEqual(both.tests, ["file:src/orders/create.test.ts"]);
  assert.deepEqual(both.untested, ["file:src/auth/session.ts"]);
  assert.match(describeChangeset(both), /No test found for: src\/auth\/session\.ts\./);
  const more = change({ "src/new.ts": "export const run = () => 1;\n", "src/orders/create.test.ts": 'import { create } from "./create";\ncreate(2);\n', "db/schema.sql": "create table orders (id bigint);\n" });
  assert.deepEqual(more.untested, ["file:src/new.ts"], "tests and tables are not code that lacks a test");
  const tested = change({ "src/db/orders.ts": "export function save(total: number) { return total * 2; }\n" });
  assert.deepEqual(tested.untested, []);
  assert.doesNotMatch(describeChangeset(tested), /No test found/);
  const onlyTest = change({ "src/auth/session.test.js": "check(1);\n" });
  assert.deepEqual([onlyTest.tests, onlyTest.untested], [[], []], "a new test does not reach a change by being new");
  const older = { ...both }; delete older.untested;
  assert.doesNotMatch(describeChangeset(older), /No test found/, "a comparison from an older Revim says nothing about it");
});
test("a private function or a method is named, and an unchanged package is not mentioned", () => {
  const body = (one, two) => `import x from "left-pad";\nfunction hidden() { return ${one}; }\nexport class Shop { open() { return ${two}; } close() { return 1; } }\n`;
  const before = scan({ "a.ts": body(1, 1) });
  const changed = compareMaps(before, scan({ "a.ts": body(2, 2) }, before));
  assert.deepEqual(changed.areas.flatMap(walk).map(part => part.facts.map(fact => fact.text)), [["Code changed inside hidden, Shop.open"]]);
});
test("text that looks like a comment inside a string or pattern still counts", () => {
  const with_ = body => scan({ "a.ts": `export const a = () => ${body};\n` }).nodes.find(node => node.id === "file:a.ts").sources[0].fingerprint;
  assert.notEqual(with_('"http://one"'), with_('"http://two"'));
  assert.notEqual(with_("/\\/\\/a/"), with_("/\\/\\/b/"));
  assert.notEqual(with_("`x // ${1}`"), with_("`y // ${1}`"));
});
test("every language notices a change inside a definition and ignores comments", () => {
  const cases = {
    "a.py": ["def pay(x):\n    return x\n\ndef other():\n    return 1\n", "# note\ndef pay(x):\n    return x  # same\n\n\ndef other():\n    return 1\n", "def pay(x):\n    return x + 1\n\ndef other():\n    return 1\n", "pay"],
    "a.go": ["package a\n\nfunc Pay(x int) int {\n\treturn x\n}\n", "package a\n\n// Pay pays.\nfunc Pay(x int) int {\n\treturn x // same\n}\n", "package a\n\nfunc Pay(x int) int {\n\treturn x + 1\n}\n", "Pay"],
    "A.java": ["public class A {\n  int pay() { return 1; }\n}\n", "/* A */\npublic class A {\n  int pay() { return 1; } // same\n}\n", "public class A {\n  int pay() { return 2; }\n}\n", "A"]
  };
  for (const [file, [first, comment, real, symbol]] of Object.entries(cases)) {
    const before = scan({ [file]: first });
    assert.equal(compareMaps(before, scan({ [file]: comment }, before)).areas.length, 0, file);
    assert.deepEqual(factsOf(compareMaps(before, scan({ [file]: real }, before)), `file:${file}`), [`logic: Code changed inside ${symbol}`]);
  }
});
test("routes, tables, access code and exports are told apart, and the weightiest comes first", () => {
  const result = change({
    "src/api/routes.ts": 'import { create } from "../orders/create";\napp.get("/orders", () => create(1));\napp.delete("/orders/:id", () => 0);\n',
    "db/schema.sql": "create table orders (id bigint, total int, owner uuid);\nalter table orders enable row level security;\ncreate policy own_orders on orders using (true);\n",
    "src/auth/session.ts": "export function allowed(user: string) { return true; }\n",
    "src/orders/create.ts": files["src/orders/create.ts"].replace("export const LIMIT = 10;", "export const MAX = 10;")
  });
  assert.ok(factsOf(result, "file:src/api/routes.ts").includes("api: Adds DELETE /orders/:id"));
  assert.deepEqual(factsOf(result, "table:orders"), ["data: Adds the column owner", "access: Adds the access rule own_orders", "access: Switches row-level security on"]);
  assert.equal(factsOf(result, "file:src/auth/session.ts")[0], "access: Identity and access code, judging by its path");
  assert.deepEqual(factsOf(result, "file:src/orders/create.ts"), ["interface: Now offers MAX", "interface: No longer offers LIMIT"]);
  assert.equal(result.areas[0].kinds[0], "access");
  assert.match(describeChangeset(result), /access/);
});
test("a file that moved is one moved part, not one removed and one added", () => {
  const before = scan(files);
  const { "src/db/orders.ts": body, ...rest } = files;
  const after = scan({ ...rest, "src/storage/orders.ts": body, "src/orders/create.ts": files["src/orders/create.ts"].replace("../db/orders", "../storage/orders") }, before);
  const result = compareMaps(before, after);
  assert.deepEqual(factsOf(result, "file:src/storage/orders.ts"), ["moved: Moved from src/db/orders.ts"]);
  assert.equal(result.counts.removed, undefined);
  assert.equal(result.counts.connection, undefined);
});
test("identical differences share an id, and a map from an older Revim does not look fully changed", () => {
  const edit = { "src/db/orders.ts": "export function save() { return 0; }\n" };
  assert.equal(change(edit).id, change(edit).id);
  const before = scan(files), older = structuredClone(before);
  for (const node of older.nodes) { node.tags = node.tags.filter(tag => !tag.includes(":")); for (const source of node.sources ?? []) delete source.fingerprint; }
  const result = compareMaps(older, scan(files, older));
  assert.equal(result.areas.length, 0);
  assert.match(result.limits[0], /older Revim/);
});

const person = { author: "Ada", reason: "", actor: "person" };
const signAll = document => { for (const item of approvalsIn(document)) item.holder.signature = { key: "ada", at: "2026-01-01", value: hash(item.statement) }; return document; };
setApprovalCheck((statement, signature) => signature.value === hash(statement));
const confirmed = () => signAll(applyEdits(scan(files), [
  { op: "add_requirement", id: "r", title: "Save orders", criteria: ["An order is saved"], nodeIds: ["file:src/orders/create.ts"] },
  { op: "check_criterion", id: "r", criterionId: "criterion-1", sources: [{ path: "src/orders/create.test.ts" }] },
  { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }], person).document);
const stateAfter = edits => { const before = confirmed(); const after = scan({ ...files, ...edits }, before); return [requirementStatus(new GraphIndex(after), after.requirements[0]).state, compareMaps(before, after).requirements[0]?.effect]; };
test("a confirmation stops holding when the code or the linked test changes, and not for a comment", () => {
  assert.deepEqual(stateAfter({}), ["verified", undefined]);
  assert.deepEqual(stateAfter({ "src/orders/create.ts": `// Note.\n${files["src/orders/create.ts"]}` }), ["verified", undefined]);
  assert.deepEqual(stateAfter({ "src/orders/create.ts": files["src/orders/create.ts"].replace("save(total)", "save(0)") }), ["recheck", "check-again"]);
  assert.deepEqual(stateAfter({ "src/orders/create.test.ts": 'import { create } from "./create";\ncreate(2);\n' }), ["recheck", "check-again"]);
  assert.deepEqual(stateAfter({ "src/db/orders.ts": "export function save() { return 0; }\n" }), ["recheck", "check-again"]);
  assert.deepEqual(stateAfter({ "src/db/orders.ts": `${files["src/db/orders.ts"]}export const unused = 1;\n` }), ["verified", "relies-on-changed"]);
});
test("a confirmation recorded by an older Revim still holds until its shape changes", () => {
  const older = confirmed();
  for (const node of older.nodes) for (const source of node.sources ?? []) delete source.fingerprint;
  const again = signAll(applyEdits(older, [{ op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }], person).document);
  assert.doesNotMatch(again.requirements[0].criteria[0].basis, /^2:/);
  const after = scan(files, again);
  assert.equal(requirementStatus(new GraphIndex(after), after.requirements[0]).state, "verified");
});
