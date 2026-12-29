import test from "node:test";
import assert from "node:assert/strict";
import { explainProject, isMainCode, startsIn, validateExplanation, compareMaps, describeChangeset } from "@revim/core";
import { analyzeSources } from "../out/index.js";

const read = (files, configs = {}) => { const list = items => Object.entries(items).map(([path, content]) => ({ path, content })); return analyzeSources("shop", list(files), list(configs)); };
const starts = map => map.nodes.flatMap(node => (node.claims ?? []).filter(claim => claim.evidenceRefs.some(id => id.startsWith("start-site:"))).map(claim => { const { source } = map.evidence.find(item => item.id === claim.evidenceRefs[0]); return [node.sources[0].path, claim.text, `${source.path}:${source.line}`]; })).sort();
const purpose = map => map.evidence.find(item => item.id === "doc:project");
const said = map => { const explanation = explainProject(map); assert.deepEqual(validateExplanation(explanation, map).errors, []); return explanation.steps.map(step => step.text).join("\n\n"); };
const ts = "export const a = 1;\n";

test("the start of a JavaScript package is quoted from its manifest, and built files stand for their source", () => {
  const map = read({ "src/cli.ts": ts, "src/index.ts": ts, "src/extra.ts": ts, "src/serve.ts": ts }, { "package.json": '{\n "name": "@x/shop",\n "bin": { "shop": "./dist/cli.js" },\n "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" }, "./extra": "./dist/extra.js", "./*": "./dist/*.js" },\n "scripts": { "start": "node dist/serve.js" }\n}' });
  assert.deepEqual(starts(map), [
    ["src/cli.ts", 'The command "shop" starts here.', "package.json:3"], ["src/extra.ts", 'Code that uses the package "@x/shop" loads this file.', "package.json:4"],
    ["src/index.ts", 'Code that uses the package "@x/shop" loads this file.', "package.json:4"], ["src/serve.ts", '"npm start" starts this file.', "package.json:5"]]);
});
test("starts are found in Rust, Go, Python and Java", () => {
  assert.deepEqual(starts(read({ "src/lib.rs": "pub fn a() {}\n", "src/bin/one.rs": "fn main() {}\n", "src/bin/two/main.rs": "fn main() {}\n", "src/bin/two/help.rs": "pub fn h() {}\n", "app/go.rs": "fn main() {}\n" }, { "Cargo.toml": '[package]\nauthors = ["A"]\nname = "shop"\n\n[[bin]]\npath = "app/go.rs"\nname = "go"\n' })).map(item => item.slice(0, 2)),
    [["app/go.rs", 'The command "go" starts here.'], ["src/bin/one.rs", 'The command "one" starts here.'], ["src/bin/two/main.rs", 'The command "two" starts here.'], ["src/lib.rs", 'Code that uses the crate "shop" loads this file.']]);
  assert.deepEqual(starts(read({ "cmd/shop/main.go": "package main\n\nfunc main() {}\n", "pay/pay.go": "package pay\n\nfunc Main() {}\nconst sample = `\npackage main\n\nfunc main() {}\n`\n" })), [["cmd/shop/main.go", "A program starts here, in its main function.", "cmd/shop/main.go:3"]]);
  assert.deepEqual(starts(read({ "src/shop/__init__.py": "", "src/shop/cli.py": "def run():\n    pass\n", "src/shop/__main__.py": "from .cli import run\n", "web.py": "app = FastAPI()\n" }, { "pyproject.toml": '[project]\nname = "shop"\n[project.scripts]\nshop = "shop.cli:run"\n' })), [["src/shop/__init__.py", 'Code that uses the package "shop" loads this file.', "pyproject.toml:2"], ["src/shop/__main__.py", '"python -m shop" starts here.', "src/shop/__main__.py:1"], ["src/shop/cli.py", 'The command "shop" starts here.', "pyproject.toml:4"], ["web.py", "The FastAPI web application is made here.", "web.py:1"]]);
  assert.equal(starts(read({ "src/main/java/a/App.java": "package a;\npublic class App {\n  public static void main(String[] args) {}\n}\n" }))[0][2], "src/main/java/a/App.java:3");
});
test("a manifest cannot point outside the project or break the reading", () => {
  for (const text of ['{"name":"x","main":"../../etc/passwd","bin":"/etc/passwd"}', '{"name":"x","bin":{"a":5},"exports":[1,null]}', "[]", "{", '{"name":["x"],"main":{}}']) assert.deepEqual(starts(read({ "a.ts": ts }, { "package.json": text })), []);
});
test("a project is described in its own words or not at all", () => {
  assert.deepEqual([purpose(read({ "a.ts": ts }, { "package.json": '{\n "name": "shop",\n "description": "Sells hats to people who like hats"\n}' }))].map(item => [item.summary, item.source.line]), [["Sells hats to people who like hats", 3]]);
  assert.equal(purpose(read({ "a.ts": ts }, { "README.md": "# Shop\n\nShop sells hats to people. More text.\n" })).summary, "Shop sells hats to people.");
  for (const readme of ["# Shop\n\nSee the documentation of hats for more.\n", "# Shop\n\n- hats\n\n## Install\n\nRun the installer to get started.\n"]) assert.equal(purpose(read({ "a.ts": ts }, { "README.md": readme })), undefined);
  assert.match(said(read({ "a.ts": ts })), /^Nothing at the top of shop says what it is for/);
});
test("the explanation leaves examples, tests, settings and styles out of what the project is made of", () => {
  const map = read({ "src/main.ts": 'import { b } from "./b";\nexport const m = b;\n', "src/b.ts": "export const b = 1;\n", "src/c.ts": 'import { b } from "./b";\nexport const c = b;\n', "examples/demo.ts": 'import { b } from "../src/b";\nconsole.log(b);\n', "examples/tables.sql": "CREATE TABLE toys (id int);\n", "styles/a.css": "a { color: red }\n", "test/b.test.ts": 'import { b } from "../src/b";\ntest("b", () => b);\n' },
    { "package.json": '{"name":"shop","main":"src/main.ts"}', "examples/package.json": '{"name":"demo","main":"demo.ts"}' });
  const text = said(map);
  assert.match(text, /It has 3 code files, 1 test file and 3 files of settings/); assert.match(text, /It starts in one place:\n• src\/main\.ts/);
  assert.doesNotMatch(text, /demo|toys/); assert.match(text, /src\/b\.ts, because the start uses it/); assert.match(text, /Tests were found for 1 of 3 code files/);
  assert.equal(said(map), text, "the same map gives the same words");
  assert.deepEqual(startsIn(map.nodes.filter(isMainCode)).map(start => start.node.id), ["file:src/main.ts"], "the list beside the canvas names the same start");
});
test("package names of Java are not taken for folders of examples", () => assert.match(said(read({ "src/main/java/org/springframework/samples/Clinic.java": "package org.springframework.samples;\npublic class Clinic {\n  public static void main(String[] args) {}\n}\n" })), /1 code file[\s\S]*starts in one place/));
test("an empty map, and one drawn by hand, are explained without invention", () => {
  for (const nodes of [[], [{ id: "a", kind: "system", title: "Shop", position: { x: 0, y: 0 } }]]) assert.match(said({ schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: "shop" }, nodes, relationships: [], evidence: [], views: [], annotations: [] }), /no code that the project is made of/);
});
test("tests inside a source file count, in the explanation and in a comparison", () => {
  const file = (body, tests) => ({ "src/lib.rs": `pub fn price() -> i32 { ${body} }\n${tests ? "#[cfg(test)]\nmod tests {\n    #[test]\n    fn works() { assert_eq!(super::price(), 1); }\n}\n" : ""}` });
  assert.match(said(read(file("1", true))), /Tests were found for 1 of 1 code file, by following the tests written inside 1 code file/);
  assert.deepEqual(compareMaps(read(file("1", true)), read(file("2", true))).untested, []);
  assert.deepEqual(compareMaps(read(file("1", false)), read(file("2", false))).untested, ["file:src/lib.rs"]);
});
test("a fixture that carries the project's name does not take its links", () => {
  const uses = (map, from) => map.relationships.filter(edge => edge.kind === "imports" && edge.source === `file:${from}`).map(edge => edge.target);
  const go = { "main.go": 'package main\n\nimport "x.dev/shop/pay"\n\nfunc main() { pay.Run() }\n', "pay/pay.go": "package pay\n\nfunc Run() {}\n", "a/fixture/pay/pay.go": "package pay\n\nfunc Run() {}\n", "a/fixture/use.go": 'package use\n\nimport "x.dev/shop/pay"\n\nfunc Use() { pay.Run() }\n' }, module = "module x.dev/shop\n";
  for (const order of [["a/fixture/go.mod", "go.mod"], ["go.mod", "a/fixture/go.mod"]]) { const map = read(go, Object.fromEntries(order.map(name => [name, module]))); assert.deepEqual([uses(map, "main.go"), uses(map, "a/fixture/use.go")], [["file:pay/pay.go"], ["file:a/fixture/pay/pay.go"]]); }
  for (const order of [["a/f/package.json", "lib/package.json"], ["lib/package.json", "a/f/package.json"]]) assert.deepEqual(uses(read({ "app.ts": 'import { a } from "@x/lib";\nexport const b = a;\n', "lib/index.ts": ts, "a/f/index.ts": ts }, Object.fromEntries(order.map(name => [name, '{"name":"@x/lib"}']))), "app.ts"), ["file:lib/index.ts"]);
  assert.deepEqual(uses(read({ "src/bin/shop/main.rs": "use shop::pay;\nfn main() { pay(); }\n", "src/lib.rs": "pub fn pay() {}\n" }, { "Cargo.toml": '[package]\nauthors = ["A <a@b.c>"]\nname = "shop"\n' }), "src/bin/shop/main.rs"), ["file:src/lib.rs"]);
});
test("a test that loads the project by its top folder is linked to it", () => {
  for (const top of ["..", "../"]) assert.match(said(read({ "index.js": "module.exports = function shop() {};\n", "test/shop.js": `const shop = require("${top}");\nshop();\n` }, { "package.json": '{"name":"shop","version":"1.0.0"}' })), /starts in one place:\n• index\.js[\s\S]*Tests were found for 1 of 1 code file/);
});
