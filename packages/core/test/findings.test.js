import test from "node:test";
import assert from "node:assert/strict";
import { currentFindings, framesIn, readReport } from "../out/index.js";

const file = (path, fingerprint = "one") => ({ id: `file:${path}`, kind: "component", title: path, position: { x: 0, y: 0 }, sources: [{ path, line: 1, fingerprint }] });
const document = (...paths) => ({ nodes: paths.map(path => file(path)), relationships: [], project: { name: "x" } });
const now = new Date("2026-01-01");

test("SARIF results land on files, keep their level and skip what was suppressed", () => {
  const sarif = { version: "2.1.0", runs: [{ tool: { driver: { name: "Gate", rules: [{ id: "sql", defaultConfiguration: { level: "error" } }] } }, results: [
    { ruleId: "sql", message: { text: "Query built from input" }, locations: [{ physicalLocation: { artifactLocation: { uri: "file:///work/shop/src/my%20db.ts" }, region: { startLine: 4 } } }] },
    { ruleId: "sql", message: { text: "Accepted" }, suppressions: [{ kind: "inSource" }] },
    { ruleId: "other", level: "note", message: { text: "Outside" }, locations: [{ physicalLocation: { artifactLocation: { uri: "../../etc/passwd" } } }] } ] }] };
  const [run] = readReport(JSON.stringify(sarif), document("src/my db.ts"), { root: "/work/shop", now });
  assert.deepEqual(run.findings.map(({ name, level, path, line }) => ({ name, level, path, line })), [{ name: "sql", level: "error", path: "src/my db.ts", line: 4 }, { name: "other", level: "note", path: undefined, line: undefined }]);
  assert.equal(run.tool, "Gate");
});
test("JUnit XML counts passes and keeps failures", () => {
  const xml = `<?xml version="1.0"?><testsuites><testsuite name="a" file="test/a.test.ts"><testcase name="adds &amp; saves"/><testcase name="later"><skipped/></testcase><testcase name="fails"><failure message="expected 1 &lt; 0"><![CDATA[at x]]></failure></testcase></testsuite></testsuites>`;
  const [run] = readReport(xml, document("test/a.test.ts"), { now });
  assert.deepEqual([run.kind, run.passed, run.skipped, run.findings.length], ["tests", 1, 1, 1]);
  assert.deepEqual([run.findings[0].name, run.findings[0].text, run.findings[0].path], ["fails", "expected 1 < 0", "test/a.test.ts"]);
});
test("stack traces of four languages are read innermost call first", () => {
  assert.deepEqual(framesIn("TypeError: x\n    at pay (/app/src/pay.ts:10:5)\n    at file:///app/src/main.ts:3:1"), [{ where: "pay", path: "/app/src/pay.ts", line: 10 }, { where: "", path: "file:///app/src/main.ts", line: 3 }]);
  const python = readReport('Traceback (most recent call last):\n  File "/srv/shop/main.py", line 3, in <module>\n    pay()\n  File "/srv/shop/pay.py", line 9, in pay\n    raise ValueError("no")\nValueError: no', document("main.py", "pay.py"), { now })[0];
  assert.deepEqual(python.findings.map(item => [item.path, item.line, item.level]), [["pay.py", 9, "error"], ["main.py", 3, "note"]]);
  const java = readReport("java.lang.IllegalStateException: no\n\tat com.shop.Pay.run(Pay.java:12)\n\tat java.base/java.lang.Thread.run(Thread.java:1)", document("src/main/java/com/shop/Pay.java"), { now })[0];
  assert.deepEqual([java.findings.length, java.findings[0].path, java.findings[0].line], [1, "src/main/java/com/shop/Pay.java", 12]);
  assert.deepEqual(framesIn("panic: no\n\nmain.pay()\n\t/app/pay.go:7 +0x1d\n"), [{ where: "", path: "/app/pay.go", line: 7 }]);
});
test("a path that fits two files is not placed on either", () => {
  const [run] = readReport("Error: x\n    at a (/srv/index.ts:1:1)\n    at b (/srv/app/a/index.ts:1:1)", document("a/index.ts", "b/index.ts"), { now });
  assert.deepEqual([run.findings.map(item => item.path), run.omitted], [["a/index.ts"], 1]);
});
test("a result goes stale when its file changes, and only the latest run of a tool counts", () => {
  const trace = "Error: x\n    at a (a.ts:1:1)";
  const runs = [...readReport(trace, document("a.ts"), { now }), ...readReport(trace, document("a.ts"), { now: new Date("2026-02-01") })];
  assert.deepEqual(currentFindings(document("a.ts"), runs).map(item => item.stale), [false]);
  assert.deepEqual(currentFindings({ ...document(), nodes: [file("a.ts", "two")] }, runs).map(item => item.stale), [true]);
});
test("credentials in a report are blanked out and unknown formats are refused", () => {
  const [run] = readReport("Error: postgres://me:hunter22@db failed\n    at a (a.ts:1:1)", document("a.ts"), { now });
  assert.doesNotMatch(JSON.stringify(run), /hunter22/);
  assert.throws(() => readReport('{"a":1}', document()), /SARIF/);
  assert.throws(() => readReport("all good", document()), /none of them/);
});
