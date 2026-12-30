import test from "node:test";
import assert from "node:assert/strict";
import { compareMaps, describeReview, outletName, wayText } from "@revim/core";
import { analyzeSources, sourceChanges } from "../out/index.js";

const list = files => Object.entries(files).map(([path, content]) => ({ path, content }));
const graphOf = (files, config = {}) => { let graph; const map = analyzeSources("shop", list(files), list(config), { uses: value => { graph = value; } }); return { graph, map }; };
const out = (files, path, name, config) => graphOf(files, config).graph.outletsOf(path, name).outlets.filter(item => !item.maybe).map(item => [outletName(item), `${item.path}:${item.line}`, wayText(item)]);
function review(before, after) {
  const { map: old } = graphOf(before), { map: now, graph: uses } = graphOf(after), print = file => now.nodes.find(node => node.id === `file:${file}`)?.sources?.find(source => !source.symbol)?.fingerprint;
  return compareMaps(old, now, { code: sourceChanges(list(before), list(after), print, { uses }) }).review;
}

test("a value is followed to the route that it comes out at, and not to the others", () => {
  const files = {
    "src/config.ts": "export const RATE = 0.05;\n", "src/pay.ts": 'import { RATE } from "./config";\nexport const pay = (price: number) => price * RATE;\nexport const hello = () => "hi";\n',
    "src/server.ts": 'import express from "express";\nimport { hello, pay } from "./pay";\nconst app = express();\nconst PORT = 80;\napp.get("/hello", (req, res) => res.send(hello()));\napp.post("/pay", check, (req, res) => {\n  res.json(pay(req.body.price)); // hello\n});\nfunction check(req, res, next) { next(); }\napp.listen(PORT);\n'
  };
  assert.deepEqual(out(files, "src/config.ts", "RATE"), [["POST /pay", "src/server.ts:6", "pay"]]);
  assert.deepEqual(out(files, "src/pay.ts", "hello"), [["GET /hello", "src/server.ts:5", ""]], "a name in a comment is no use");
  assert.deepEqual(out(files, "src/server.ts", "check"), [["POST /pay", "src/server.ts:6", ""]], "what runs before the handler counts");
  assert.deepEqual(out(files, "src/server.ts", "PORT"), [], "what the server is started with is no part of a route");
});
test("routes are found in the way each framework writes them", () => {
  const chained = { "a.js": 'const express = require("express");\nconst c = require("./c");\nconst router = express.Router();\nrouter\n  .route("/users")\n  .get(c.list)\n  .post(c.create);\nmodule.exports = router;\n', "c.js": "const list = () => 1;\nconst create = () => 2;\nmodule.exports = { list, create };\n" };
  assert.deepEqual(graphOf(chained).graph.ways.served.map(item => [item.route.method, item.route.path, item.route.line]).sort(), [["GET", "/users", 6], ["POST", "/users", 7]]);
  assert.deepEqual(out(chained, "c.js", "create").map(item => item[0]), ["POST /users"]);
  const python = { "api.py": 'from fastapi import APIRouter\nfrom rules import allowed\nrouter = APIRouter(prefix="/shop")\n\n@router.get("")\ndef show():\n    return 1\n\n@router.post(\n    "/buy",\n    status_code=201,\n)\n@limited\nasync def buy():\n    return allowed()\n', "rules.py": "def allowed():\n    return True\n" };
  assert.deepEqual(out(python, "rules.py", "allowed"), [["POST /shop/buy", "api.py:9", "buy"]]); assert.deepEqual(out(python, "api.py", "show").map(item => item[0]), ["GET /shop"]);
  const go = { "go.mod.txt": "", "r.go": 'package a\n\nfunc Routes(r *G) {\n\tr.GET("", List)\n\tr.GET("/", List)\n\tr.DELETE("/:id", Remove)\n\tcache.Get("", nothing)\n}\n\nfunc List() int { return Count() }\n\nfunc Remove() {}\n', "c.go": "package a\n\nfunc Count() int { return 1 }\n" };
  assert.deepEqual(out(go, "c.go", "Count"), [["GET /", "r.go:4", "List"]], "one address, however it was registered");
  const java = { "p/Api.java": 'package p;\n@RestController\n@RequestMapping(path = "/items/{id}")\n@Validated\npublic class Api {\n  private Rules rules;\n  @GetMapping\n  public int show() { return 1; }\n  @DeleteMapping("/tags")\n  public int clear() { return rules.count(); }\n}\n', "p/Rules.java": "package p;\npublic class Rules {\n  public int count() { return 1; }\n}\n" };
  assert.deepEqual(out(java, "p/Rules.java", "Rules.count"), [["DELETE /items/{id}/tags", "p/Api.java:9", "Api.clear"]], "the class around both is no way from one to the other");
});
test("a router's own access check reaches its routes, but what only built the app does not", () => {
  const files = guard => ({ "auth.py": "def admin():\n    return True\n\ndef connect():\n    return 1\n", "api.py": `from fastapi import APIRouter, Depends\nfrom auth import admin, connect\n\nrouter = APIRouter(${guard ? "dependencies=[Depends(admin)]" : "generate=admin"})\nconnect(router)\n\n@router.get("/all")\ndef everything():\n    return 1\n` });
  assert.deepEqual(out(files(true), "auth.py", "admin").map(item => item[0]), ["GET /all"]);
  assert.deepEqual(out(files(false), "auth.py", "admin"), []); assert.deepEqual(out(files(true), "auth.py", "connect"), []);
});
test("a change on the server is followed through the request to the page", () => {
  const files = {
    "lib/price.ts": "export const price = () => 5;\n", "app/api/price/route.ts": 'import { price } from "@/lib/price";\nexport async function GET() { return Response.json(price()); }\nexport async function POST() { return Response.json(1); }\n',
    "components/buy.tsx": 'export function Buy() { return <button onClick={() => fetch("/api/price")}>Buy</button>; }\n', "app/shop/page.tsx": 'import { Buy } from "../../components/buy";\nexport default function Shop() { return <Buy />; }\n', "app/about/page.tsx": "export default function About() { return <p>Us</p>; }\n"
  };
  assert.deepEqual(out(files, "lib/price.ts", "price", { "package.json": '{"dependencies":{"next":"15"}}', "tsconfig.json": '{"compilerOptions":{"paths":{"@/*":["./*"]}}}' }), [["GET /api/price", "app/api/price/route.ts:2", "GET"], ["the page /shop", "app/shop/page.tsx:1", "GET, Buy (which asks GET /api/price), Shop"]]);
});
test("a use that is only possible is not followed, circles end, and odd names and texts do no harm", () => {
  const files = {
    "a.ts": 'import * as all from "./b";\nimport { one } from "./b";\nexport function first() { return second() + one(); }\nexport function second() { return first(); }\nconst app = make();\napp.get("/a", first);\napp.get("/b", () => use(all));\napp.get("/c", "constructor", (r) => r.toString());\napp.get("/broken", (r) => { ',
    "b.ts": "export function one() { return 1; }\nexport function constructor() { return 1; }\nexport function toString() { return 1; }\n"
  };
  assert.deepEqual(out(files, "b.ts", "one").map(item => item[0]), ["GET /a"]); assert.deepEqual(out(files, "a.ts", "second").map(item => item[0]), ["GET /a"]);
  assert.deepEqual(out(files, "b.ts", "toString"), []); assert.deepEqual(out(files, "b.ts", "missing"), []); assert.deepEqual(out({ "a.ts": "export const x = 1;\n" }, "a.ts", "x"), []);
});
test("quotes and brackets inside texts do not make one route run into the next", () => {
  const files = { "a.ts": 'import { first, second } from "./b";\nconst router = make();\nrouter.get("/one", async (req, res) => {\n  log(`it\'s ${req.id} (`); const odd = /["\'(]/;\n  first();\n});\nrouter.get("/two", () => { second({ first: 1 }); });\n', "b.ts": "export function first() { return 1; }\nexport function second() { return 1; }\n" };
  assert.deepEqual(out(files, "b.ts", "second").map(item => item[0]), ["GET /two"]); assert.deepEqual(out(files, "b.ts", "first").map(item => item[0]), ["GET /one"]);
  const go = { "r.go": "package a\n\nfunc Routes(m *M) {\n\tm.Get(\"/one\", With(`it's (`, '('), One)\n\tm.Get(\"\", Two)\n}\n\nfunc With() {}\n\nfunc One() {}\n\nfunc Two() {}\n" };
  assert.deepEqual(out(go, "r.go", "One").map(item => item[0]), ["GET /one"]); assert.deepEqual(out(go, "r.go", "Two").map(item => item[0]), ["GET /"]);
});
test("a route with an empty path keeps its own handler when a later one ends in a slash", () => {
  const go = { "r.go": 'package a\n\nfunc Routes(f *F) {\n\tf.Group("/pulls", func() {\n\t\tf.Get("", Pull)\n\t})\n\tf.Get("/raw/", Raw)\n\tf.Group("/wiki", func() {\n\t\tf.Get("", Wiki)\n\t\tf.Get("/", Pages)\n\t})\n}\n\nfunc Pull() {}\n\nfunc Raw() {}\n\nfunc Wiki() {}\n\nfunc Pages() {}\n' };
  assert.deepEqual(["Pull", "Raw", "Wiki", "Pages"].map(name => out(go, "r.go", name).map(item => item[1])), [["r.go:5"], ["r.go:7"], ["r.go:9"], ["r.go:10"]]);
});
test("a way through a whole object is only possible, and is said so", () => {
  const files = { "c.ts": "export class Users {\n  all() { return load(); }\n  one() { return 1; }\n}\nfunction load() { return 1; }\nexport const users = new Users();\n", "r.ts": 'import { users } from "./c";\nconst router = make();\nrouter.get("/users", users.all);\nrouter.get("/users/:id", users.one);\n' };
  const rules = { "a.ts": "export function owner() { return 1; }\nexport function guest() { return 1; }\n", "rules.ts": 'import { guest, owner } from "./a";\nexport default { guest, owner };\n', "r.ts": 'import rules from "./rules";\nconst router = make();\nrouter.get("/mine", rules.owner, () => 1);\n' };
  assert.deepEqual(graphOf(rules).graph.outletsOf("a.ts", "guest").outlets.map(item => [item.route, item.maybe]), [["/mine", true]], "Revim does not know which part of the object is meant");
  const found = graphOf(files).graph.outletsOf("c.ts", "load").outlets;
  assert.deepEqual(found.map(item => [item.route, item.maybe]), [["/users", true], ["/users/:id", true]]);
});
test("Spring's longer form is read, and a client's requests are not taken for routes", () => {
  const spring = head => `package p;\n${head}\npublic class Api {\n  @RequestMapping(method = RequestMethod.PUT, value = "/buy")\n  public int buy() { return 1; }\n  @RequestMapping(path = "/{name}", method = {RequestMethod.GET, RequestMethod.POST})\n  public int show() { return 1; }\n}\n`;
  const read = head => graphOf({ "Api.java": spring(head) }).graph.ways.served.map(item => `${item.route.method} ${item.route.path} ${item.route.line}`);
  assert.deepEqual(read('@RequestMapping("/shop")'), ["PUT /shop/buy 4", "GET/POST /shop/{name} 6"]); assert.deepEqual(read('@FeignClient(name = "shop")'), []);
});
test("a finding says where the change comes out, also for a check that was taken out", () => {
  const server = 'import { remove } from "./docs";\nconst app = make();\napp.delete("/docs/:id", (req, res) => remove(req.user, req.doc));\n', docs = (check, rule) => `export function remove(user, doc) {\n${check}  if (user.isAdmin ${rule} user.owns(doc)) doc.remove();\n}\n`;
  const found = review({ "server.ts": server, "docs.ts": docs('  if (!user.signedIn) throw new Error("no");\n', "&&") }, { "server.ts": server, "docs.ts": docs("", "||") });
  assert.deepEqual(found.map(item => [item.rule, item.outlets?.map(outletName)]).sort(), [["access-rule", ["DELETE /docs/:id"]], ["guard-removed", ["DELETE /docs/:id"]]]);
  assert.match(describeReview(found), /Comes out at DELETE \/docs\/:id \(server\.ts, line 3\)\./);
  const python = rule => ({ "a.py": `def may(user, doc):\n    return user.is_admin ${rule} user.id == doc.owner_id\n` });
  assert.match(review(python("and"), python("or"))[0].text, /^Needed all of these, now needs any one in may$/);
});
test("with thousands of routes and functions the answer still comes quickly", () => {
  const files = { "base.ts": "export const base = 1;\n" };
  for (let at = 0; at < 2000; at += 1) files[`r${at}.ts`] = `import { base } from "./base";\nexport function f${at}() { return base; }\nconst router = make();\nrouter.get("/r${at}", f${at});\n`;
  const { graph } = graphOf(files), began = performance.now();
  const { outlets, more } = graph.outletsOf("base.ts", "base", 5); assert.deepEqual([outlets.length, more], [5, 1995]); for (let at = 0; at < 2000; at += 1) graph.outletsOf(`r${at}.ts`, `f${at}`, 5);
  assert.ok(performance.now() - began < 3000, `${Math.round(performance.now() - began)} ms`);
});
