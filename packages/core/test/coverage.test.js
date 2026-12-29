import test from "node:test";
import assert from "node:assert/strict";
import { changedLines, coverChanges, isCobertura, isFileCoverage, isLcov, placer, rangesText, readCoverage, readReport, toRanges } from "../out/index.js";

const place = placer(["src/a.ts", "src/my b.ts", "lib/pay.py"], "/work/shop");
test("LCOV is read, also with several test runs in one file, and foreign files are counted", () => {
  const text = "TN:\nSF:/work/shop/src/a.ts\nFN:1,a\nDA:1,3\nDA:2,0\nDA:3,0\nBRDA:1,0,0,1\nend_of_record\nTN:two\r\nSF:src/a.ts\r\nDA:2,1\r\nDA:9,0,abc\r\nend_of_record\r\nSF:/elsewhere/x.ts\nDA:1,1\nend_of_record\nSF:../../src/a.ts\nDA:3,1\nend_of_record\n";
  assert.ok(isLcov(text)); assert.ok(!isCobertura(text));
  assert.deepEqual(readCoverage(text, place), { format: "LCOV", omitted: 2, files: [{ path: "src/a.ts", lines: [[1, 3], [9, 9]], missed: [[3, 3], [9, 9]] }] });
});
test("Cobertura is read, with its source folders and lines written twice", () => {
  const text = `<?xml version="1.0" ?>\n<!DOCTYPE coverage SYSTEM "http://cobertura.sourceforge.net/xml/coverage-04.dtd">\n<!-- made by a test -->\n<coverage version="7" line-rate="0.5"><sources><source>/other</source><source>/work/shop/lib</source></sources><packages><package><classes><class name="pay" filename="pay.py" line-rate="0.5"><methods><method><lines><line number="2" hits="1"/></lines></method></methods><lines><line number="1" hits="1"/><line hits='0' number='2'/><line number="3" hits="0" branch="true"/></lines></class></classes></package></packages></coverage>`;
  assert.ok(isCobertura(text));
  assert.deepEqual(readCoverage(text, place).files, [{ path: "lib/pay.py", lines: [[1, 3]], missed: [[3, 3]] }]);
});
test("other reports are not taken for coverage, and nonsense in a report is left out", () => {
  for (const text of ["", "{}", "<testsuite></testsuite>", "Error: SF:\n at a (a.js:1:1)", "<coverage generated=\"1\"></coverage>"]) assert.equal(readCoverage(text, place), undefined, text);
  assert.throws(() => readReport("hello", { nodes: [], relationships: [] }), /LCOV or Cobertura/);
  assert.deepEqual(readCoverage("SF:src/a.ts\nDA:x,1\nDA:-1,1\nDA:1e99,1\nDA:2\nDA:4,1\nend_of_record\n", place).files, [{ path: "src/a.ts", lines: [[4, 4]], missed: [] }]);
  assert.ok(!isFileCoverage({ path: "a", digest: "", importedAt: "", lines: [[2, 1]], missed: [] }));
  assert.ok(!isFileCoverage(null));
});
test("changed lines are those of the later text, and moving code in is no change to the rest", () => {
  assert.deepEqual(changedLines("a\nb\nc\n", "a\nx\nb\nc\n"), [2]);
  assert.deepEqual(changedLines("a\nb\nc\n", "a\nc\n"), []);
  assert.deepEqual(changedLines("b\nc\n", "if a:\n    b\nc  \n"), [1, 2], "indentation decides when a line runs");
  assert.deepEqual(changedLines("a\r\nb\r\n", "a\nb\n"), []);
  assert.deepEqual(changedLines("a\nb\nc\nd", "d\na\nb\nc"), [1]);
  const many = Array.from({ length: 4000 }, (_, at) => `line ${at}`), other = many.map((line, at) => at % 2 ? `${line}!` : line).reverse();
  const started = Date.now(); assert.equal(changedLines(many.join("\n"), other.join("\n")).length, 2000); assert.ok(Date.now() - started < 2000);
});
test("only changed lines that can run count, and a file that is different now says nothing", () => {
  const coverage = { path: "src/a.ts", digest: "now", importedAt: "2026-12-29T00:00:00.000Z", lines: [[1, 7]], missed: [[3, 7]] };
  const after = "a();\nb();\nif (c) {\n  // why\n  d();\n}\ne();";
  assert.deepEqual(coverChanges(coverage, "now", "a();\ne();", after), { importedAt: coverage.importedAt, lines: 3, missed: [[3, 3], [5, 5]], reached: true });
  assert.equal(coverChanges(coverage, "now", undefined, after).lines, 5);
  assert.equal(coverChanges(coverage, "later", "", after).outdated, true);
  assert.equal(coverChanges({ ...coverage, digest: "" }, "", "", after).outdated, true, "an unknown text never fits");
});
test("places are short to read", () => {
  assert.equal(rangesText(toRanges([5, 1, 2, 3, 3])), "1–3, 5");
  assert.equal(rangesText(toRanges([1, 3, 5, 7]), 2), "1, 3 and 2 more places");
});
