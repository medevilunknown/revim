import test from "node:test";
import assert from "node:assert/strict";
import { analyzeSources, inspectCode } from "../out/index.js";

const inspect = files => {
  const sources = Object.entries(files).map(([path, content]) => ({ path, content }));
  let uses;
  analyzeSources("P", sources, [], { uses: graph => { uses = graph; } });
  return inspectCode(sources, uses);
};
const named = (files, name) => inspect(files).filter(item => item.name === name).map(item => `${item.path}:${item.line} ${item.text}`);

test("a definition that nothing uses is found, with its line", () => {
  const found = named({ "a.ts": "function used() { return 1; }\nfunction left() { return used(); }\nexport const total = used();\n" }, "Not used");
  assert.deepEqual(found, ["a.ts:2 Nothing in this file uses left, and it is not exported."]);
});

test("a definition counts as used wherever a program can use it", () => {
  const quiet = {
    "a.ts": "function asValue() {}\nfunction asDefault() {}\nfunction renamed() {}\ninterface Shape { a: number }\nconst table = { asValue };\nexport const make = (shape: Shape) => table;\nexport { renamed as other };\nexport default asDefault;\n",
    "b.ts": "const _ignored = 1;\nconst [first, second] = [1, 2];\ndeclare const GLOBAL: string;\nexport const one = first;\n",
    // Without an import or export this is a script, whose names every other script can use.
    "script.js": "function shared() {}\n",
    "c.tsx": "const Button = () => <b/>;\nexport const Page = () => <Button />;\n"
  };
  assert.deepEqual(named(quiet, "Not used"), []);
});

test("an export that nothing uses is found only where this project could show a use", () => {
  const files = {
    "lib.ts": "export function used() { return 1; }\nexport function left() { return 2; }\nexport function inside() { return 3; }\nexport const again = inside();\n",
    "main.ts": 'import { used, again } from "./lib";\nexport const run = () => used() + again;\n'
  };
  assert.deepEqual(named(files, "Export not used here"), ["lib.ts:2 No file on the map uses left. Another project could, if this code is published."]);
  // Passed on to the outside, so its users may be elsewhere.
  assert.deepEqual(named({ ...files, "index.ts": 'export * from "./lib";\n' }, "Export not used here"), []);
  // Taken as a whole, so any part of it may be used.
  assert.deepEqual(named({ ...files, "all.ts": 'import * as lib from "./lib";\nexport const each = (name: string) => (lib as any)[name];\n' }, "Export not used here"), []);
  // Revim does not follow uses in this kind of file.
  assert.deepEqual(named({ ...files, "App.vue": '<script setup lang="ts">\nimport { left } from "./lib";\nleft();\n</script>\n' }, "Export not used here"), []);
});

test("files that need each other to load are found once, and types do not count", () => {
  const circle = { "a.ts": 'import { b } from "./b";\nexport const a = () => b();\n', "b.ts": 'import { c } from "./c";\nexport const b = () => c();\n', "c.ts": 'import { a } from "./a";\nexport const c = () => a;\n' };
  assert.deepEqual(named(circle, "Circular import"), ["a.ts:1 These files need each other to load: a.ts, b.ts, c.ts. That works only while none of them uses the others during loading."]);
  assert.deepEqual(named({ "a.ts": 'import type { B } from "./b";\nexport interface A { b: B }\nexport const a = 1;\n', "b.ts": 'import { a } from "./a";\nexport interface B { a: typeof a }\n' }, "Circular import"), []);
  assert.deepEqual(named({ "a.ts": 'import { B } from "./b";\nexport interface A { b: B }\nexport const a = 1;\n', "b.ts": 'import { a } from "./a";\nexport interface B { n: number }\nexport const b = a;\n' }, "Circular import"), [], "an interface disappears when the code is built");
});

test("the same function in two places is found, whatever its name, spacing or comments", () => {
  const body = "{\n  const kept = rows.filter(row => row.active);\n  const sorted = kept.sort((a, b) => a.order - b.order);\n  if (!sorted.length) return undefined;\n  return sorted.map(row => ({ id: row.id, label: `${row.first} ${row.last}` }));\n}";
  const files = { "a.ts": `export function list(rows: any[]) ${body}\n`, "b.ts": `export const menu = (rows: any[]) => ${body.replace("{\n", "{ // Same\n").replace("  if", "\n    if")};\n` };
  assert.deepEqual(named(files, "Same code twice"), ["b.ts:1 menu is the same code as list in a.ts, line 1. A fix in one is easily forgotten in the other."]);
  assert.deepEqual(named({ ...files, "b.ts": files["b.ts"].replace("row.active", "row.visible") }, "Same code twice"), []);
  assert.deepEqual(named({ "a.ts": "export const x = (n: number) => { return n + 1; };\n", "b.ts": "export const y = (n: number) => { return n + 1; };\n" }, "Same code twice"), [], "short functions are alike by nature");
  assert.deepEqual(named({ "a.test.ts": files["a.ts"], "b.test.ts": files["b.ts"] }, "Same code twice"), [], "tests repeat themselves on purpose");
});

test("a file that cannot be read completely gives no findings", () => {
  assert.deepEqual(inspect({ "a.ts": "function left() {}\nexport const a = ;;; {\n" }), []);
});
