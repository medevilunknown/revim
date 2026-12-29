import test from "node:test";
import assert from "node:assert/strict";
import { REVIEW_LIMIT, compareMaps, describeReview } from "@revim/core";
import { analyzeSources, sourceChanges, settingsChanges } from "../out/index.js";

const list = files => Object.entries(files).map(([path, content]) => ({ path, content }));
function review(before, after, settings) {
  const [old, now] = [before, after].map(files => analyzeSources("shop", list(files)));
  const print = file => now.nodes.find(node => node.id === `file:${file}`)?.sources?.find(source => !source.symbol)?.fingerprint;
  const code = { ...sourceChanges(list(before), list(after), print), ...(settings ? settingsChanges(list(settings[0]), list(settings[1])) : {}) };
  return compareMaps(old, now, { code }).review;
}
const said = found => found.map(item => [item.level, item.rule, item.line]);
const one = (file, before, after) => said(review({ [file]: before }, { [file]: after }));

test("a rule about access that lets more people in comes first, with both versions", () => {
  const [found] = review({ "a.ts": "export function remove(user, item) {\n  if (user.isAdmin && user.active) item.remove();\n}\n" }, { "a.ts": "export function remove(user, item) {\n  if (user.isAdmin || user.active) item.remove();\n}\n" });
  assert.deepEqual([found.level, found.rule, found.line, found.before, found.after, found.certainty], ["error", "access-rule", 2, "user.isAdmin && user.active", "user.isAdmin || user.active", "confirmed"]);
  assert.deepEqual(one("a.py", "def d(user, o):\n    if user.is_admin and user.active:\n        o.remove()\n", "def d(user, o):\n    if user.is_admin or user.active:\n        o.remove()\n"), [["error", "access-rule", 2]]);
  assert.deepEqual(one("a.ts", "export const f = (a, b) => { if (a && b) go(); };\n", "export const f = (a, b) => { if (a || b) go(); };\n"), [], "a condition that is not about access is listed among the changes only");
});
test("a check that was taken out is found in several languages", () => {
  assert.deepEqual(one("a.ts", 'export function d(user, o) {\n  if (!user.isAdmin) throw new Error("no");\n  o.remove();\n}\n', "export function d(user, o) {\n  o.remove();\n}\n"), [["error", "guard-removed", 2]]);
  assert.deepEqual(one("a.py", "def d(user, o):\n    if not o.valid:\n        raise ValueError()\n    o.remove()\n", "def d(user, o):\n    o.remove()\n"), [["warning", "guard-removed", 2]]);
  assert.deepEqual(one("a.go", "package a\n\nfunc D(u User) error {\n\tif !u.Admin {\n\t\treturn errNo\n\t}\n\treturn rm()\n}\n", "package a\n\nfunc D(u User) error {\n\treturn rm()\n}\n"), [["error", "guard-removed", 4]]);
  assert.deepEqual(one("a.ts", "export function d(input) {\n  validateOrder(input);\n  save(input);\n}\n", "export function d(input) {\n  save(input);\n}\n"), [["warning", "guard-removed", 2]]);
  assert.deepEqual(one("a.py", "@login_required\ndef d(request):\n    return 1\n", "def d(request):\n    return 1\n"), [["error", "guard-removed", 1]]);
});
test("a check that moved, was reformatted or went with its function is not reported", () => {
  const guard = 'if (!user.isAdmin) throw new Error("no");';
  assert.deepEqual(said(review({ "a.ts": `export function d(user) {\n  ${guard}\n  go();\n}\n`, "b.ts": "export const b = 1;\n" }, { "a.ts": "export function d(user) {\n  go();\n}\n", "b.ts": `export const b = 1;\nexport function only(user) {\n  ${guard}\n}\n` })), []);
  assert.deepEqual(one("a.ts", `export function d(user) {\n  ${guard}\n  go();\n}\n`, 'export function d(user) {\n  if (\n    !user.isAdmin\n  ) {\n    throw new Error("no");\n  }\n  go();\n}\n'), []);
  assert.deepEqual(one("a.ts", `export function d(user) {\n  ${guard}\n  go();\n}\nexport const x = 1;\n`, "export const x = 1;\n"), []);
});
test("a changed rule is told once, as a change and not as a removal", () => assert.deepEqual(one("a.ts", 'export function d(user) {\n  if (!user.isAdmin) throw new Error("no");\n  go();\n}\n', 'export function d(user) {\n  if (!user.isOwner) throw new Error("no");\n  go();\n}\n'), [["warning", "access-rule", 2]]));
test("switched off protections, ignored errors and silenced warnings are found in new files too", () => {
  assert.deepEqual(one("a.ts", "export const a = { };\n", "export const a = { rejectUnauthorized: false };\n"), [["error", "protection-off", 1]]);
  assert.deepEqual(said(review({ "b.ts": "export const b = 1;\n" }, { "b.ts": "export const b = 1;\n", "a.py": "import requests\ndef f(u):\n    return requests.get(u, verify=False)\n" })).filter(item => item[1] !== "new-package"), [["error", "protection-off", 3]]);
  assert.deepEqual(one("a.ts", "export function f() {\n  try { go(); } catch (e) { report(e); }\n}\n", "export function f() {\n  try { go(); } catch (e) {}\n}\n"), [["warning", "error-hidden", 2]]);
  assert.deepEqual(one("a.ts", "export function f() {\n  go();\n}\n", "export function f() {\n  try { go(); } catch { /* It may be gone already. */ }\n}\n"), [["note", "error-hidden", 2]]);
  assert.deepEqual(one("a.ts", "export const a = b.c;\n", "// @ts-ignore\nexport const a = b.c;\n"), [["note", "check-silenced", 1]]);
  assert.deepEqual(one("a.ts", 'export const a = "x";\n', 'export const a = "x // eslint-disable-line rejectUnauthorized: false";\n'), [], "text in quotes is data");
  assert.deepEqual(one("a.ts", "export const a = 1;\n", "export const a = /#!?\\[allow\\(|@SuppressWarnings/;\n"), [], "an annotation of another language is data too");
  assert.deepEqual(one("a.rs", "pub fn a() {}\n", "#[allow(dead_code)]\npub fn a() {}\n"), [["note", "check-silenced", 1]]);
});
test("a step whose failure no longer counts is found in settings", () => {
  const found = review({ "a.ts": "export const a = 1;\n" }, { "a.ts": "export const a = 1;\n" }, [{ "ci/build.yaml": "steps:\n  - run: npm test\n" }, { "ci/build.yaml": "steps:\n  - run: npm test || true\n" }]);
  assert.deepEqual(said(found), [["warning", "error-hidden", 2]]);
});
test("a money figure is named with both values, and other numbers are not", () => {
  const [found] = review({ "a.ts": "export const COMMISSION = 0.05;\nexport const width = 5;\n" }, { "a.ts": "export const COMMISSION = 0.08;\nexport const width = 8;\n" });
  assert.deepEqual([found.rule, found.level], ["money-value", "warning"]); assert.match(found.text, /COMMISSION was 0\.05 and is now 0\.08/);
  assert.equal(review({ "a.ts": "export const width = 5;\n" }, { "a.ts": "export const width = 8;\n" }).length, 0);
});
test("an owner that is a person is not a rule about access, and a package that only tests use is left out", () => {
  assert.deepEqual(one("a.ts", "export const f = (owner, pet) => { if (owner.has(pet)) go(); };\n", "export const f = (owner, pet) => { if (owner.has(pet, 1)) go(); };\n"), []);
  assert.equal(one("a.ts", "export const f = (user, pet) => { if (pet.ownerId === user.id) go(); };\n", "export const f = (user, pet) => { if (pet.ownerId) go(); };\n")[0][1], "access-rule");
  assert.deepEqual(said(review({ "a.ts": "export const a = 1;\n" }, { "a.ts": 'import x from "left-pad";\nexport const a = x;\n', "test/a.test.ts": 'import y from "sinon";\ntest("a", () => y());\n' })), [["note", "new-package", undefined]]);
});
test("tests that moved to another file are not called weaker, unless one was lost on the way", () => {
  const a = 'test("one", () => { assert.equal(f(), 1); });\n', b = 'test("two", () => { assert.equal(g(), 2); });\n', c = 'test("three", () => { assert.equal(h(), 3); });\n';
  assert.deepEqual(said(review({ "test/a.test.js": a + b + c }, { "test/a.test.js": a, "test/b.test.js": b + c })), []);
  assert.deepEqual(said(review({ "test/a.test.js": a + b + c }, { "test/a.test.js": a, "test/b.test.js": b })), [["warning", "test-weaker", undefined]]);
  assert.deepEqual(said(review({ "test/a.test.js": a + b }, { "test/a.test.js": a, "test/b.test.js": b.replace("assert.equal(g(), 2)", "g()") + c })), [["warning", "test-weaker", undefined]].slice(0, 1), "a name alone is not enough");
});
test("the id of a finding stays when lines above it move, and secrets are not shown", () => {
  const before = 'export function d(user) {\n  if (!user.isAdmin) throw new Error("no");\n  go();\n}\n', after = "export function d(user) {\n  go();\n}\n";
  const [a] = review({ "a.ts": before }, { "a.ts": after }), [b] = review({ "a.ts": `const x = 1;\n\n${before}` }, { "a.ts": `const x = 1;\n\n${after}` });
  assert.equal(a.id, b.id); assert.notEqual(a.line, b.line);
  // Put together here, so that no scanner takes the text of this file for a real key.
  const key = ["a1b2c3d4", "e5f6g7h8", "i9j0k1l2", "m3n4"].join("");
  assert.doesNotMatch(JSON.stringify(review({ "a.ts": "export const a = {};\n" }, { "a.ts": `export const a = { rejectUnauthorized: false, key: "${key}" };\n` })), /e5f6g7h8/);
});
test("finding nothing is not called correct", () => { const text = describeReview([]); assert.ok(text.includes(REVIEW_LIMIT)); assert.match(text, /does not mean that the change is right/); });
test("a file made to be slow is read in good time", () => {
  const hostile = [`if (${"(".repeat(200_000)}`, `return ${"err ".repeat(60_000)}`, `x${" catch (".repeat(40_000)}`, `@Test ${"void ".repeat(40_000)}`, `${"a = ".repeat(240_000)}`, "// eslint-disable ".repeat(15_000), `${"if (a) {\n".repeat(8_000)}`, `except ${" ".repeat(200_000)}`, `${"test('".repeat(40_000)}`];
  const time = (file, text) => { const start = performance.now(); sourceChanges([{ path: file, content: `expect(1);\n${text}` }], [{ path: file, content: `x;\n${text}y` }], () => "x"); return performance.now() - start; };
  // Four times the text may take about four times as long, on any computer. Sixteen times would mean that a larger file stops Revim.
  for (const text of hostile) for (const file of ["a.ts", "a.py", "test/a.test.ts"]) {
    const part = time(file, text.slice(0, text.length / 4)), whole = time(file, text);
    assert.ok(whole < 10_000 && (whole < 500 || whole < part * 9), `${file} ${text.slice(0, 20)} took ${Math.round(whole)} ms, and a quarter of it ${Math.round(part)} ms`);
  }
});
