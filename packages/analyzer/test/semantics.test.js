import test from "node:test";
import assert from "node:assert/strict";
import { approvalsIn, hash, setApprovalCheck, GraphIndex, applyEdits, compareMaps, describeChangeset, requirementStatus } from "@revim/core";
import { analyzeSources, codeChanges, describeCode, mergeGeneratedDocument } from "../out/index.js";

const list = sources => Object.entries(sources).map(([path, content]) => ({ path, content }));
const read = sources => { let uses; const document = analyzeSources("Shop", list(sources), [], { uses: graph => { uses = graph; } }); return { document, uses }; };
const only = (before, after, file = "a.ts") => codeChanges(file, before, after);
const brief = (before, after, file) => only(before, after, file).map(({ kind, in: where, name, before, after, note }) => [kind, where ?? "", name ?? "", before ?? "", after ?? "", note ?? ""].join("|"));

test("a changed value is named, with both values and how much it differs", () => {
  assert.deepEqual(brief("export const SESSION_SECONDS = 3600;", "export const SESSION_SECONDS = 86400;"), ["value||SESSION_SECONDS|3600|86400|24 times as much. 1 hour, now 24 hours, going by the name"]);
  assert.deepEqual(brief("const LIMIT = 60 * 60;", "const LIMIT = 60 * 60 * 24;"), ["value||LIMIT|60 * 60|60 * 60 * 24|3600, now 86400. 24 times as much"]);
  assert.deepEqual(brief("export function fee(total: number, rate = 0.05) { return total * rate; }", "export function fee(total: number, rate = 0.08) { return total * rate; }"), ["value|fee|rate|0.05|0.08|1.6 times as much"]);
  assert.deepEqual(brief("const options = { retry: { times: 3 } };", "const options = { retry: { times: -1 } };"), ["value||options.retry.times|3|-1|"]);
  assert.deepEqual(brief("function a() { wait(100, true); }", "function a() { wait(100, false); }"), ["value|a|wait(…)|true|false|"]);
});
test("a changed condition says which part of the rule is different", () => {
  const rule = body => `export function allowed(user) { if (${body}) return true; return false; }`;
  assert.deepEqual(brief(rule("user.admin && user.active"), rule("user.admin || user.active")), ["condition|allowed||user.admin && user.active|user.admin || user.active|Needed all of these, now needs any one"]);
  assert.deepEqual(brief(rule("user.admin"), rule("user.admin && user.active")), ["condition|allowed||user.admin|user.admin && user.active|Now also needs user.active"]);
  assert.deepEqual(brief(rule("user.admin && user.active"), rule("user.admin")), ["condition|allowed||user.admin && user.active|user.admin|No longer needs user.active"]);
  assert.deepEqual(brief(rule("user.age > 18"), rule("user.age >= 18")), ["condition|allowed||user.age > 18|user.age >= 18|"]);
  assert.deepEqual(brief(rule("user.active"), rule("!user.active")), ["condition|allowed||user.active|!user.active|The opposite of before"]);
});
test("a formula, a type, an added step and a removed step are told apart", () => {
  assert.deepEqual(brief("const total = (a, b) => a + b;", "const total = (a, b) => a - b;"), ["formula|total||a + b|a - b|"]);
  assert.deepEqual(brief("function a(x: string) { return x; }", "function a(x: string | null) { return x; }"), ["type|a|x|string|string | null|"]);
  assert.deepEqual(brief("function a(u) { check(u); return save(u); }", "function a(u) { return save(u); }"), ["removed|a||check(u);||"]);
  assert.deepEqual(brief("function a(u) { return save(u); }", "function a(u) { log(u); return save(u); }"), ["added|a|||log(u);|"]);
  assert.deepEqual(brief("function a() { one(); two(); }", "function a() { two(); one(); }").map(item => item.split("|")[0]), ["order"]);
  assert.deepEqual(brief("function a() { return 1; }", "function a() { return 1; }\nfunction b() { return 2; }").map(item => item.split("|").slice(0, 3).join("|")), ["added||b"]);
});
test("comments, spacing, quotes and brackets around an expression are not changes", () => {
  assert.deepEqual(only("const a = f('x', 1); // no", 'const a = (f( "x",\n 1 ));'), []);
});
test("braces around one step, a block that only returns, and the order of functions are not changes", () => {
  assert.deepEqual(only("function f(a) { if (a) go(); else stop(); }", "function f(a) { if (a) { go(); } else { stop(); } }"), []);
  assert.deepEqual(only("const f = x => x + 1;", "const f = x => { return x + 1; };"), []);
  assert.deepEqual(only("function a() { return 1; }\nfunction b() { return 2; }\ntype T = 1;", "type T = 1;\nfunction b() { return 2; }\nfunction a() { return 1; }"), []);
  assert.deepEqual(only('import a from "./a";\nimport b from "./b";', 'import b from "./b";\nimport a from "./a";'), []);
  // What still counts: another `else`, and an order that decides what happens.
  assert.ok(only("function f(a, b) { if (a) { if (b) go(); } else stop(); }", "function f(a, b) { if (a) if (b) go(); else stop(); }").length);
  assert.deepEqual(brief("function f(a) { if (a) go(1); }", "function f(a) { if (a) { go(2); } }"), ["value|f|go(…)|1|2|2 times as much"]);
  assert.deepEqual(brief("const a = one();\nconst b = two();", "const b = two();\nconst a = one();").map(item => item.split("|")[0]), ["order"]);
  assert.ok(only("function f(x) { if (x) { const a = go(); } }", "function f(x) { if (x) go(); }").length);
});
test("a value in a style sheet or a build file is named, and nothing else about its text", () => {
  assert.deepEqual(brief(":root { --accent: #f97316; }\n", ":root { --accent: #2563eb; }\n", "a.css"), ["value||--accent|#f97316|#2563eb|"]);
  assert.deepEqual(brief(".a {\n  padding: 8px; /* why */\n}\n", ".a {\n  padding: 12px;\n}\n", "a.css"), ["value||padding|8|12|1.5 times as much"]);
  assert.deepEqual(brief("services:\n  web:\n    replicas: 3\n", "services:\n  web:\n    replicas: 1\n", "docker-compose.yml").map(item => item.split("|").slice(2, 5).join("|")), ["services.web.replicas|3|1"]);
  assert.deepEqual(only(".a { color: red; }\n", ".b { color: red; }\n.c { top: 0; }\n", "a.css"), []);
  assert.doesNotMatch(JSON.stringify(only("services:\n  db:\n    password: 'hunter2'\n", "services:\n  db:\n    password: 'hunter3'\n", "docker-compose.yml")), /hunter/);
});
test("one inserted step does not make the steps after it look changed", () => {
  const steps = extra => `function run() { one(1); ${extra} two(2); three(3); four(4); }`;
  assert.equal(only(steps(""), steps("extra();")).length, 1);
  assert.deepEqual(brief(steps("wait(5);"), steps("wait(6);")), ["value|run|wait(…)|5|6|1.2 times as much"]);
});
test("an item added to a list or a set of types is named by itself", () => {
  assert.deepEqual(brief('const ROLES = ["owner", "member"];', 'const ROLES = ["owner", "member", "guest"];'), ['added||ROLES||"guest"|']);
  assert.deepEqual(brief('type Role = "owner" | "guest";', 'type Role = "owner";'), ['removed||Role|"guest"||']);
  assert.deepEqual(brief("const total = sum(tax(5));", "const total = sum(tax(6));"), ["value||total|5|6|1.2 times as much"]);
});
test("two long texts are shown where they differ, not where they begin", () => {
  const long = middle => `const text = "${"same words again ".repeat(20)}${middle}${" and the same end".repeat(20)}";`;
  const [change] = only(long("Monday"), long("Friday"));
  assert.match(change.before, /Monday/); assert.match(change.after, /Friday/);
  assert.ok(change.before.length < 170);
});
test("no change to a word, number, text or sign is passed over in silence", () => {
  const sample = 'type Role = "owner" | "guest";\ninterface Shape { size?: number; run(a: string): void }\nenum Level { Low = 1, High }\nexport class Shop extends Base { static #count = 1n; get open() { return this.#count > 0n; } }\nexport async function* go({ a = 1, ...rest }, [b]: string[] = []) {\n  label: for (const item of rest) { if (item?.ok && !a) continue label; else a++; }\n  try { await b.c[a](`x ${a} y ${b} z`, /ab+/gi, ...rest); } catch { throw new Error("no"); }\n  switch (a) { case 1: return; default: yield* b as unknown as Role[]; }\n  return <Box title="t" on={a}>Hello {b} there</Box>;\n}\nexport default (x: Role) => x === "owner" ? { x, [b]: typeof x } : void 0;\n';
  assert.deepEqual(only(sample, sample.replace(/;\n/g, ";  // note\n\n"), "a.tsx"), []);
  const tokens = [...sample.matchAll(/[A-Za-z]+|\d+|&&|\+\+|===|>(?= 0n)/g)], swap = { "&&": "||", "++": "--", "===": "!==", ">": "<" };
  let tried = 0;
  for (const { 0: token, index } of tokens) {
    const changed = sample.slice(0, index) + (swap[token] ?? (/\d/.test(token) ? `${token}7` : `${token}q`)) + sample.slice(index + token.length);
    // Most changed keywords are no longer code, and broken code is not compared.
    if (only("const a = 1;", changed.replace(/^/, "const a = 1;\n"), "a.tsx").length === 0) continue;
    tried += 1;
    assert.ok(only(sample, changed, "a.tsx").length > 0, `${token} at ${index}`);
  }
  assert.ok(tried > 60, String(tried));
});
test("imports are left to the connections, and a new function is named without its body", () => {
  assert.deepEqual(brief('import { a } from "./a";\na();', 'import { a, b } from "./a";\na();'), []);
  assert.deepEqual(brief("const a = 1;", "const a = 1;\nexport const run = () => { one(); two(); };"), ["added||run|||"]);
});
test("a value that looks secret is reported as changed and never shown", () => {
  for (const [before, after] of [['const apiKey = "first-value-1";', 'const apiKey = "other-value-2";'], ['const a = { password: "hunter2" };', 'const a = { password: "hunter3" };'], ['const x = "sk-aaaaaaaaaaaaaaaaaaaaaaaaaaaa1";', 'const x = "sk-bbbbbbbbbbbbbbbbbbbbbbbbbbbb2";'], ['connect({ token: "zz9" });', 'connect({ token: "zz8", more: 1 });']]) {
    const found = only(before, after), text = JSON.stringify(found) + found.map(describeCode).join();
    assert.ok(found.length, before);
    assert.doesNotMatch(text, /first-value|other-value|hunter|sk-[ab]{4}|zz[89]/, before);
  }
  assert.match(describeCode(only('const apiKey = "first-value-1";', 'const apiKey = "other-value-2";')[0]), /looks secret/);
});
test("languages read as text name a changed value or comparison, and nothing for a comment", () => {
  assert.deepEqual(brief("RATE = 0.05  # why\n\ndef fee(x):\n    if x > 10:\n        return x\n", "RATE = 0.08\n\ndef fee(x):\n    if x >= 10:\n        return x\n", "pay.py"), ["condition|fee||x > 10|x >= 10|", "value||RATE|0.05|0.08|1.6 times as much"]);
  assert.deepEqual(brief("package a\n\nfunc Pay(x int) int {\n\treturn x // one\n}\n", "package a\n\nfunc Pay(x int) int {\n\treturn x // two\n}\n", "a.go"), []);
  assert.ok(only("a = 1\n", "a = 2\n", "a.py").every(item => item.read === "text"));
  const secret = JSON.stringify(only('password = "hunter2"\n', 'password = "hunter3"\n', "a.py"));
  assert.doesNotMatch(secret, /hunter/);
});
test("broken or very large files give no made-up answer", () => {
  assert.deepEqual(only("const a = 1;", "const a = {{{ 2"), []);
  const many = value => Array.from({ length: 3000 }, (_, index) => `f${index}(${value});`).join("\n");
  assert.ok(only(many(1), many(2)).length <= 40);
});

const app = {
  "src/config.ts": "export const SESSION_SECONDS = 3600;\nexport const TITLE = \"Shop\";\nexport default { retries: 3 };\n",
  "src/index.ts": 'export { SESSION_SECONDS as TTL } from "./config";\nexport * from "./session";\n',
  "src/session.ts": 'import { SESSION_SECONDS } from "./config";\nconst age = () => SESSION_SECONDS * 1000;\nexport class Session { expires() { return age(); } name() { return 1; } }\nexport function other() { return 2; }\n',
  "src/login.ts": 'import { Session } from "./session";\nexport function login() { return new Session().expires(); }\nexport const label = (SESSION_SECONDS: number) => SESSION_SECONDS;\n',
  "src/title.ts": 'import * as config from "./config";\nexport const title = () => config.TITLE;\n',
  "src/far.ts": 'import { TTL } from "./index";\nexport const far = () => TTL;\n',
  "src/login.test.ts": 'import { login } from "./login";\nlogin();\n'
};
const names = users => users.map(item => `${item.path.slice(4)}#${item.symbol}`).sort();
test("code that uses a value is found through functions, methods, classes and re-exports", () => {
  const { uses } = read(app), found = uses.usersOf("src/config.ts", "SESSION_SECONDS");
  for (const wanted of ["session.ts#age", "session.ts#Session.expires", "login.ts#login", "far.ts#far", "login.test.ts#"]) assert.ok(names(found).includes(wanted), `${wanted} in ${names(found)}`);
  for (const wrong of ["session.ts#other", "session.ts#Session.name", "login.ts#label"]) assert.ok(!names(found).includes(wrong), wrong);
  assert.equal(found.find(item => item.symbol === "age").distance, 1);
  assert.ok(found.find(item => item.symbol === "login").distance > 1);
  assert.deepEqual(names(uses.usersOf("src/config.ts", "TITLE")), ["title.ts#title"]);
});
test("files that use each other in a circle finish, and a local name hides an imported one", () => {
  const { uses, document } = read({ "a.ts": 'import { b } from "./b";\nexport const a = () => b();\n', "b.ts": 'import { a } from "./a";\nexport const b = () => a();\nexport const c = (a) => { const b = a; return b; };\n' });
  assert.deepEqual(uses.usersOf("a.ts", "a").map(item => item.symbol), ["b"]);
  assert.ok(document.nodes.find(node => node.id === "file:a.ts").sources[0].relies);
});
test("CommonJS exports are followed", () => {
  const { uses } = read({ "a.js": "const RATE = 1;\nfunction pay() { return RATE; }\nmodule.exports = { pay };\n", "b.js": 'const { pay } = require("./a");\nfunction buy() { return pay(); }\nexports.buy = buy;\n' });
  assert.ok(names(uses.usersOf("a.js", "RATE").map(item => ({ ...item, path: `src/${item.path}` }))).includes("b.js#buy"));
});

const person = { author: "Ada", reason: "", actor: "person" };
const signAll = document => { for (const item of approvalsIn(document)) item.holder.signature = { key: "ada", at: "2026-01-01", value: hash(item.statement) }; return document; };
setApprovalCheck((statement, signature) => signature.value === hash(statement));
const confirmed = (nodeIds, sources = app) => signAll(applyEdits(read(sources).document, [{ op: "add_requirement", id: "r", title: "People stay signed in for an hour", criteria: ["One hour"], nodeIds }, { op: "check_criterion", id: "r", criterionId: "criterion-1", result: "passed" }], person).document);
const after = (before, edits) => mergeGeneratedDocument(read({ ...app, ...edits }).document, before);
const stateOf = document => requirementStatus(new GraphIndex(document), document.requirements[0]).state;
test("a confirmation goes stale when a value it uses changes in another file, and only then", () => {
  const before = confirmed(["file:src/login.ts"]);
  assert.equal(stateOf(before), "verified");
  assert.equal(stateOf(after(before, {})), "verified");
  const changed = after(before, { "src/config.ts": app["src/config.ts"].replace("3600", "86400") });
  assert.equal(stateOf(changed), "recheck");
  assert.equal(compareMaps(before, changed).requirements[0].effect, "check-again");
  assert.equal(stateOf(after(before, { "src/config.ts": app["src/config.ts"].replace('"Shop"', '"Store"') })), "verified");
  assert.equal(stateOf(after(before, { "src/config.ts": `// Note.\n${app["src/config.ts"]}` })), "verified");
  assert.equal(stateOf(after(before, { "src/session.ts": app["src/session.ts"].replace("return 2", "return 3") })), "verified");
});
test("moving what is used to another file does not make a confirmation stale", () => {
  const before = confirmed(["file:src/title.ts"]);
  const moved = { ...app, "src/settings.ts": app["src/config.ts"], "src/title.ts": app["src/title.ts"] };
  assert.equal(before.requirements[0].criteria[0].basis.startsWith("3:"), true);
  const relies = sources => read(sources).document.nodes.find(node => node.id === "file:src/title.ts").sources[0].relies;
  assert.equal(relies(app), relies({ ...moved, "src/title.ts": app["src/title.ts"].replace("./config", "./settings") }));
});
const direct = (sources, file, name) => read(sources).uses.usersOf(file, name).filter(item => item.distance === 1 && !item.maybe).map(item => `${item.path}#${item.symbol}`).sort();
test("an import that names a folder with a slash at the end finds its index file", () => {
  const sources = { "lib/index.ts": "export const run = () => 1;\n", "lib/a.ts": 'import { run } from "./";\nexport const a = () => run();\n', "lib/deep/b.ts": 'import { run } from "../";\nexport const b = () => run();\n' };
  assert.deepEqual(direct(sources, "lib/index.ts", "run"), ["lib/a.ts#a", "lib/deep/b.ts#b"]);
  assert.equal(read(sources).document.relationships.filter(edge => edge.id.startsWith("import:")).length, 2);
});
test("every signature of an overloaded function counts, and every part of a merged type", () => {
  const sources = { "t.ts": "export type A = 1;\nexport type B = 2;\n", "f.ts": 'import type { A, B } from "./t";\nexport function f(x: A): void;\nexport function f(x: string): void;\nexport function f(x: unknown) {}\nexport interface M { a: B }\nexport interface M { b: string }\n' };
  assert.deepEqual(direct(sources, "t.ts", "A"), ["f.ts#f"]);
  assert.deepEqual(direct(sources, "t.ts", "B"), ["f.ts#M"]);
  const print = text => read({ ...sources, "g.ts": 'import { f } from "./f";\nexport const g = () => f(1);\n', "f.ts": text }).document.nodes.find(node => node.id === "file:g.ts").sources[0].relies;
  assert.notEqual(print(sources["f.ts"]), print(sources["f.ts"].replace("f(x: string)", "f(x: number)")));
});
test("what a class asks of its type parameters is a use, and a type parameter hides a type of the same name", () => {
  const sources = { "t.ts": "export interface Env { a: 1 }\nexport interface T { b: 1 }\n", "c.ts": 'import type { Env, T } from "./t";\nexport class Box<E extends Env> { a?: E }\nexport const same = <T,>(x: T): T => x;\nexport type Pair<T> = [T, T];\nexport class Own<T> { run(x: T) { return x; } }\nexport type Item<X> = X extends Array<infer T> ? T : never;\nexport type Real = T;\n' };
  assert.deepEqual(direct(sources, "t.ts", "Env"), ["c.ts#Box"]);
  assert.deepEqual(direct(sources, "t.ts", "T"), ["c.ts#Real"]);
});
test("a module taken as a whole counts only for the parts that are named", () => {
  const sources = {
    "m.ts": "export const one = 1;\nexport const two = 2;\nexport interface Shape { a: 1 }\nexport default 3;\n", "all.ts": 'export * as m from "./m";\n',
    "a.ts": 'import * as m from "./m";\nexport const a = () => m.one;\nexport const b = () => Object.keys(m);\nexport const c = (x: m.Shape) => x;\nexport const d = (m: any) => m.two;\n',
    "b.ts": 'export async function e() { const { two: t } = await import("./m"); return t; }\nexport const f = async () => (await import("./m")).one;\nexport type G = import("./m").Shape;\n',
    "c.ts": 'import { m } from "./all";\nexport const h = () => m.two;\n'
  };
  assert.deepEqual(direct(sources, "m.ts", "one"), ["a.ts#a", "b.ts#f"]);
  assert.deepEqual(direct(sources, "m.ts", "two"), ["b.ts#e", "c.ts#h"]);
  assert.deepEqual(direct(sources, "m.ts", "Shape"), ["a.ts#c", "b.ts#G"]);
});
test("an import of a file with a dot in its name is found, as in user.service", () => {
  const sources = { "user.service.ts": "export class Users {}\n", "app.module.ts": 'import { Users } from "./user.service";\nexport const app = () => new Users();\n' };
  assert.deepEqual(direct(sources, "user.service.ts", "Users"), ["app.module.ts#app"]);
  assert.equal(read(sources).document.relationships.filter(edge => edge.id.startsWith("import:")).length, 1);
  assert.equal(read({ "a.ts": 'import "./style.css";\nimport "./gone.js";\n', "style.css.ts": "", "gone.ts": "" }).document.relationships.filter(edge => edge.target === "file:gone.ts").length, 1);
});
test("a class member with a quoted or computed name still uses what it names", () => {
  assert.deepEqual(direct({ "t.ts": "export type A = 1;\nexport const KEY = 1;\n", "c.ts": 'import { type A, KEY } from "./t";\nexport class C { "~odd": A; [KEY]() {} }\n' }, "t.ts", "A"), ["c.ts#C"]);
  assert.deepEqual(direct({ "t.ts": "export const KEY = 1;\n", "c.ts": 'import { KEY } from "./t";\nexport class C { [KEY]() {} }\n' }, "t.ts", "KEY"), ["c.ts#C"]);
});
test("a part of a module inside a module is followed to the end of the chain", () => {
  const sources = { "util.ts": "export const x = { y: 1 };\nexport const other = 2;\nexport type Kind = 1;\n", "core.ts": 'export * as util from "./util";\nexport const own = 1;\n', "index.ts": 'import * as z from "./all";\nexport { z };\n', "all.ts": 'export * as core from "./core";\nexport * from "./core";\n', "a.ts": 'import { z } from "./index";\nexport const a = () => z.core.util.x.y;\nexport type B = z.util.Kind;\n' };
  assert.deepEqual(direct(sources, "util.ts", "x"), ["a.ts#a"]);
  assert.deepEqual(direct(sources, "util.ts", "Kind"), ["a.ts#B"]);
  assert.deepEqual(direct(sources, "util.ts", "other"), []);
  assert.deepEqual(direct(sources, "core.ts", "own"), []);
});
test("a file that adds to a type of another module uses that type", () => {
  assert.deepEqual(direct({ "v.ts": "export interface Store { a: 1 }\nexport interface Other { a: 1 }\n", "x.ts": 'import type {} from "./v";\ndeclare module "./v" { interface Store { b: 2 } }\n' }, "v.ts", "Store"), ["x.ts#./v"]);
});
test("the order in which files are read does not matter", () => {
  const relies = limits => read({ [limits]: "export const LIMIT = 5;\n", "m.ts": `import { LIMIT } from "./${limits.replace(".ts", "")}";\nexport const check = () => LIMIT;\n`, "n.ts": 'import { check } from "./m";\nexport const run = () => check();\n' }).document.nodes.filter(node => /[mn]\.ts$/.test(node.id)).map(node => node.sources[0].relies);
  assert.deepEqual(relies("a.ts"), relies("z.ts"));
});
test("the summary shows old and new, who uses it, and the requirement that needs another look", () => {
  const before = confirmed(["file:src/login.ts"]), sources = { ...app, "src/config.ts": app["src/config.ts"].replace("3600", "86400") };
  const { uses } = read(sources), document = after(before, { "src/config.ts": sources["src/config.ts"] });
  const fingerprint = document.nodes.find(node => node.id === "file:src/config.ts").sources[0].fingerprint;
  const changes = codeChanges("src/config.ts", app["src/config.ts"], sources["src/config.ts"], uses);
  const code = { "src/config.ts": { fingerprint, changes } };
  const result = compareMaps(before, document, { code }), text = describeChangeset(result);
  assert.equal(result.counts.value, 1);
  assert.match(text, /SESSION_SECONDS: 3600 → 86400 \(24 times as much/);
  assert.match(text, /Used by .*age in src\/session\.ts/);
  assert.match(text, /People stay signed in for an hour: was marked as confirmed/);
  // What was compared earlier says nothing about code written since.
  const stale = compareMaps(before, document, { code: { "src/config.ts": { fingerprint: "older", changes } } });
  assert.equal(stale.counts.value, undefined);
  assert.match(stale.limits.join(), /Compare again/);
});
const shop = {
  "lib.ts": "export const one = 1;\nexport const two = 2;\nexport const three = () => two;\n",
  "a.ts": 'import * as lib from "./lib";\nexport const all = () => run(lib);\nexport const some = () => lib.one;\nexport const both = () => run(lib, lib.one);\n',
  "b.ts": 'import { all } from "./a";\nexport const far = () => all();\n',
  "c.ts": 'import { gone } from "./lib";\nexport const lost = () => gone;\n'
};
test("handing on a whole module is told apart from using a part of it", () => {
  const users = read(shop).uses.usersOf("lib.ts", "one"), of = maybe => users.filter(item => Boolean(item.maybe) === maybe).map(item => `${item.path}#${item.symbol}`).sort();
  assert.deepEqual(of(false), ["a.ts#both", "a.ts#some"]);
  assert.deepEqual(of(true), ["a.ts#all", "b.ts#far", "c.ts#lost"]);
  assert.deepEqual(users.map(item => Boolean(item.maybe)), [false, false, true, true, true], "certain users come first");
});
test("what a whole module holds still puts a confirmation in doubt, and is not called unused", () => {
  const relies = (sources, file) => read(sources).document.nodes.find(node => node.id === `file:${file}`).sources[0].relies;
  const changed = { ...shop, "lib.ts": shop["lib.ts"].replace("two = 2", "two = 3") };
  for (const file of ["a.ts", "b.ts", "c.ts"]) assert.notEqual(relies(shop, file), relies(changed, file), file);
  assert.equal(read(shop).uses.isUsed("lib.ts", "three"), true);
});
test("a change says who uses it, and who could", () => {
  const { uses } = read(shop), [change] = codeChanges("lib.ts", shop["lib.ts"].replace("one = 1", "one = 5"), shop["lib.ts"], uses);
  assert.equal(change.users.filter(item => !item.maybe).length, 2);
  assert.match(describeCode(change), /Used by some in a\.ts, both in a\.ts\. Could also be used by all in a\.ts/);
});
test("a check in a test that became weaker is one change, with old and new together", () => {
  const change = (before, after) => codeChanges("a.test.ts", `test("x", () => { ${before} });`, `test("x", () => { ${after} });`).map(item => [item.before, item.after]);
  assert.deepEqual(change("assert.equal(fee(100), 5);", "assert.ok(fee(100));"), [["assert.equal(fee(100), 5)", "assert.ok(fee(100))"]]);
  assert.deepEqual(change("expect(fee(100)).toBe(5);", "expect(fee(100)).toBeTruthy();"), [["expect(fee(100)).toBe(5)", "expect(fee(100)).toBeTruthy()"]]);
  assert.deepEqual(change("expect(a()).not.toBe(5);", "expect(a()).not.toBeNull();"), [["expect(a()).not.toBe(5)", "expect(a()).not.toBeNull()"]]);
  assert.deepEqual(change("expect(a()).not.toBe(5);", "expect(a()).toBe(5);").length, 1);
  // Another subject is another check.
  assert.deepEqual(change("assert.equal(a(), 5);", "assert.ok(b());"), [["assert.equal(a(), 5);", undefined], [undefined, "assert.ok(b());"]]);
  // The same check with another number is the closer match.
  assert.deepEqual(change("assert.equal(a(), 5);", "assert.ok(a()); assert.equal(a(), 6);").at(0), ["5", "6"]);
});
test("code that is too different to show both sides is said in words", () => {
  const body = step => `export function work(a) {\n${Array.from({ length: 20 }, (_, at) => `  if (a > ${at}) { ${step}(a, ${at}); }`).join("\n")}\n}\n`;
  const said = codeChanges("a.ts", body("one"), `export function work(a) {\n  try { ${body("two").split("\n").slice(1, -2).join(" ")} } catch { stop(a); }\n}\n`).map(item => describeCode(item));
  assert.ok(said.length); assert.doesNotMatch(said.join(), /nothing → nothing/);
  assert.equal(describeCode({ kind: "formula", in: "work", note: "Its shape is different", line: 3, read: "parser" }), "work: its shape is different, line 3.");
});
