import test from "node:test";
import assert from "node:assert/strict";
import { compareMaps, describeReview } from "@revim/core";
import { analyzeSources, isDocument, settingsChanges, sourceChanges, staleDocuments } from "../out/index.js";

const list = files => Object.entries(files).map(([path, content]) => ({ path, content }));
/** `docs` is the document in both versions, or a pair. */
function behind(before, after, docs, settings = [{}, {}]) {
  const code = { ...sourceChanges(list(before), list(after), () => "x"), ...settingsChanges(...settings.map(list)) }, [old, now] = [before, after].map((files, at) => ({ ...files, ...settings[at] }));
  const texts = Object.entries(docs).map(([path, text]) => ({ path, before: [text].flat()[0], after: [text].flat().at(-1) }));
  return staleDocuments(texts, list(old), list(now), code, { was: file => file in old || file === "docs/old.md", is: file => file in now });
}
const said = (...input) => Object.entries(behind(...input)).flatMap(([path, stale]) => stale.map(item => [path, item.line, item.what, item.name, ...(item.before ? [item.before, item.after] : []), ...(item.loose ? ["loose"] : [])]));
const fees = rate => ({ "src/fees.ts": `export const COMMISSION_RATE = ${rate};\nexport const fee = (sum: number) => sum * COMMISSION_RATE;\n` });
const names = name => ({ "src/pay.ts": `export function ${name}(sum: number) { return sum; }\n` });

test("a value that a document states is compared with the code, also as a percentage", () => {
  assert.deepEqual(said(fees("0.05"), fees("0.08"), { "README.md": "# Shop\n\n`COMMISSION_RATE` is 0.05.\n" }), [["README.md", 3, "value", "COMMISSION_RATE", "0.05", "0.08"]]);
  assert.deepEqual(said(fees("0.05"), fees("0.08"), { "faq.md": "We take a commission of 5% on each sale.\n" }), [["faq.md", 1, "value", "COMMISSION_RATE", "5%", "0.08", "loose"]]);
  assert.deepEqual(said(fees("0.05"), fees("0.08"), { "faq.md": "`COMMISSION_RATE` was 0.05 and is 0.08 now.\nWe grew by 5% this year. Version 0.05.1 has a commission.\n" }), [], "it says the new value, or speaks of something else");
  assert.deepEqual(said({ "a.py": "MAX_RETRIES = 3\n" }, { "a.py": "MAX_RETRIES = 5\n" }, { "docs/use.rst": "Use\n===\n\n``MAX_RETRIES`` is 3 unless you change it.\n" }), [["docs/use.rst", 4, "value", "MAX_RETRIES", "3", "5"]]);
});
test("a name, route, option, file or command that is gone from the code is found", () => {
  assert.deepEqual(said(names("payOut"), names("sellerGets"), { "README.md": "Call `payOut()`.\n" }), [["README.md", 1, "name", "payOut"]]);
  assert.deepEqual(said(names("refund"), names("giveBack"), { "README.md": "Call `refund()` to refund someone. A refund takes a day.\n" }), [["README.md", 1, "name", "refund"]], "a plain word counts only where it is written as code");
  assert.deepEqual(said({ "s.ts": 'app.get("/payout", a);\n' }, { "s.ts": 'app.get("/seller", a);\n' }, { "README.md": "```\ncurl http\nGET /payout\n```\n" }), [["README.md", 3, "route", "GET /payout"]]);
  assert.deepEqual(said({ "c.py": 'parser.add_argument("--dry-run")\n' }, { "c.py": 'parser.add_argument("--preview")\n' }, { "README.md": "Run `tool --dry-run` first.\n" }), [["README.md", 1, "option", "--dry-run"]]);
  assert.deepEqual(said({ "a.ts": "export const a = 1;\n", "src/old.ts": "export const b = 1;\n" }, { "a.ts": "export const a = 1;\n" }, { "docs/a.md": "See [it](../src/old.ts), `src/old.ts` and [this](old.md).\n" }), [["docs/a.md", 1, "file", "src/old.ts"], ["docs/a.md", 1, "file", "docs/old.md"]]);
  const manifest = (script, name) => ({ "package.json": JSON.stringify({ scripts: { [script]: "x" }, dependencies: { [name]: "1" } }) });
  assert.deepEqual(said({}, {}, { "AGENTS.md": "Run `npm run check:all`. We use `left-pad`.\n" }, [manifest("check:all", "left-pad"), manifest("verify", "right-pad")]), [["AGENTS.md", 1, "command", "check:all"], ["AGENTS.md", 1, "name", "left-pad"]]);
});
test("what still exists somewhere in the code is not called gone, and a comment or a test does not make it exist", () => {
  const doc = { "README.md": "Call `payOut()`.\n" };
  assert.deepEqual(said(names("payOut"), { ...names("sellerGets"), "src/other.ts": "export const payOut = 1;\n" }, doc), []);
  assert.deepEqual(said(names("payOut"), { "src/moved.ts": names("payOut")["src/pay.ts"] }, doc), []);
  assert.deepEqual(said(names("payOut"), { "src/pay.ts": `// Takes the place of payOut.\n${names("sellerGets")["src/pay.ts"]}`, "test/pay.test.ts": 'test("payOut is gone", () => {});\n' }, doc).length, 1);
  assert.deepEqual(said({ "a.py": "class BaseCommand:\n    pass\n" }, { "a.py": 'class Command:\n    """The base of all.\n\n    Not ``BaseCommand``.\n    """\n' }, { "api.md": "`BaseCommand`\n" }).length, 1);
  assert.deepEqual(said({ "a.js": 'class A { name = "show-hidden"; }\n' }, { "a.js": 'class A {\n  #name = "show-hidden";\n}\n' }, { "README.md": "`--show-hidden`\n" }), [], "a private field is not a comment");
  assert.deepEqual(said({ "test/a.test.ts": "const makeUser = 1;\n" }, { "test/a.test.ts": "const makeOne = 1;\n" }, { "README.md": "`makeUser`\n" }), [], "a name of a test only");
});
test("texts about the past are left alone, as a file, a section or a paragraph", () => {
  const gone = text => said(names("payOut"), names("sellerGets"), { "README.md": text });
  for (const text of ["`payOut()` was renamed to `sellerGets()`.\n", "Two names changed.\nThese are no longer there:\n`payOut()`\n", "## Changelog\n\n- Added `payOut()`\n", "## 1.2.0\n\nAdds `payOut()`.\n", "```{deprecated} 2.0\n`payOut()`, see below.\n```\n", "The [`payOut()`](https://example.com/pay) of another project.\n"]) assert.deepEqual(gone(text), [], text);
  assert.equal(gone("## Changelog\n\nSee elsewhere.\n\n## Use\n\n`payOut()`\n").length, 1, "the next section is about today again");
  for (const file of ["CHANGELOG.md", "docs/adr/0001-pay.md", "docs/release-notes/2.0.md", "versioned_docs/version-1/a.md", "docs/2024-05-01-news.md", "MIGRATION.md", "node_modules/a/README.md", "a.txt"]) assert.equal(isDocument(file), false, file);
  for (const file of ["README.md", "docs/api.rst", "AGENTS.md", "SECURITY.md", "guide/pay.adoc", ".cursorrules", ".cursor/rules/pay.mdc"]) assert.equal(isDocument(file), true, file);
});
test("reformatting a document does not hide what it says, and a new sentence is not blamed", () => {
  const change = [names("payOut"), names("sellerGets")];
  assert.equal(said(...change, { "README.md": ["Call `payOut()`.\n", "*   Call  `payOut()` .\n"] }).length, 1);
  assert.deepEqual(said(...change, { "README.md": ["Hello.\n", "Hello.\n\nOther tools have `payOut()`.\n"] }), []);
  assert.deepEqual(said(...change, { "README.md": ["Call `payOut()`.\n", "Call `sellerGets()`.\n"] }), [], "corrected with the change");
});
test("an ordinary word or a list that shifted is not taken for a changed value", () => {
  assert.deepEqual(said({ "a.ts": 'export const e = { error: "Bad Request" };\n' }, { "a.ts": 'export const e = { error: "Too Long" };\n' }, { "README.md": '```json\n{ "error": "Bad Request" }\n```\n' }), []);
  const mode = value => ({ "a.ts": `export const runMode = "${value}";\n` });
  assert.deepEqual(said(mode("name"), mode("full"), { "README.md": "`runMode` takes a name.\n" }), []);
  assert.equal(said(mode("fast"), mode("full"), { "README.md": "`runMode` is `fast`.\n" }).length, 1);
  assert.deepEqual(said({ "a.ts": 'export const all = ["maxLength", "useTls"];\n' }, { "a.ts": 'export const all = ["allowAll", "maxLength", "useTls"];\n' }, { "README.md": "- `maxLength`\n- `useTls`\n" }), []);
});
test("the same thing is told once for each document, and nothing that looks secret is repeated", () => {
  const key = ["gh", "p_", "a1B2".repeat(9)].join(""), [item] = behind(names("payOut"), names("sellerGets"), { "README.md": `Call \`payOut()\` with ${key}.\nThen \`payOut()\` again.\n` })["README.md"];
  assert.equal(item.more, 1); assert.ok(!item.text.includes(key));
});
test("a very long or odd document is read in time that grows with its length", () => {
  const time = text => { const from = performance.now(); said(names("payOut"), names("sellerGets"), { "README.md": text }); return performance.now() - from; };
  for (const part of ["`".repeat(50) + " a\n", "`a` [b](c) `payOut` text\n", "[".repeat(200) + "\n", "GET /".repeat(100) + "\n", "```\n--a\n", "a/".repeat(300) + "\n", "`" + "a.".repeat(400) + "`\n", "`" + "a-".repeat(400) + "!`\n"]) {
    time(part.repeat(20)); const whole = time(part.repeat(1200)), quarter = time(part.repeat(300));
    assert.ok(whole < 10_000 && (whole < 500 || whole < quarter * 9), `${JSON.stringify(part.slice(0, 20))}: ${quarter} then ${whole} ms`);
  }
});
test("the review tells about it, and another sentence is another finding", () => {
  const review = text => { const [old, now] = ["payOut", "sellerGets"].map(name => analyzeSources("shop", list(names(name)))); return compareMaps(old, now, { code: Object.fromEntries(Object.entries(behind(names("payOut"), names("sellerGets"), { "README.md": text })).map(([path, stale]) => [path, { fingerprint: "", changes: [], stale }])) }).review; };
  const [found] = review("Call `payOut()`.\n"), [moved] = review("# Shop\n\nCall `payOut()`.\n"), [other] = review("Never call `payOut()`.\n");
  assert.deepEqual([found.rule, found.level, found.path, found.line, found.says], ["document-behind", "warning", "README.md", 1, "Call `payOut()`."]);
  assert.equal(found.id, moved.id); assert.notEqual(found.id, other.id);
  assert.match(describeReview([found]), /was left behind \(README\.md, line 1\)[\s\S]*It was in src\/pay\.ts[\s\S]*It says: Call `payOut\(\)`\./);
});
