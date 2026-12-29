require("./support/home.js");
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { buildSync } = require("esbuild");

const built = { exports: {} };
new Function("module", "exports", "require", buildSync({ entryPoints: [path.join(__dirname, "../../../packages/cli/src/receipts.ts")], bundle: true, write: false, format: "cjs", platform: "node", logLevel: "error" }).outputFiles[0].text)(built, built.exports, require);
const { prepareReceipts, checkReceipts, recordsWarning } = built.exports;
const item = (id, extra = {}) => ({ id, startedAt: "2999-01-01", ...extra }), a = item("a"), b = item("b"), c = item("c"), done = item("a", { done: true });
const warning = (root, items) => recordsWarning(checkReceipts(root, items));
let count = 0;
/** A project with one good record, and then a process that is stopped before it could confirm what it wrote. */
const stopped = (before, after) => { const root = `/project-${count += 1}`; prepareReceipts(root, [], before)(); prepareReceipts(root, before, after); return root; };

test("a process that is stopped while it writes a record causes no false alarm", () => {
  for (const [name, before, after] of [["starting", [a], [a, b]], ["finishing", [a], [done]], ["removing", [a, b], [b]]]) for (const [state, records] of [["not written", before], ["written", after]]) {
    const root = stopped(before, after);
    assert.equal(warning(root, records), undefined, `${name}, ${state}`);
    prepareReceipts(root, records, [...records, c])();
    assert.equal(warning(root, [...records, c]), undefined, `${name}, ${state}, and another agent went on`);
  }
});
test("a record that was changed, added or removed is still pointed out after a process was stopped", () => {
  for (const [records, expected] of [[[item("a", { title: "x" })], /1 changed/], [[a, item("z")], /1 added/], [[], /1 missing/]]) {
    const root = stopped([a], [a, b]);
    assert.match(warning(root, records), expected);
    prepareReceipts(root, records, [...records, c])();
    assert.match(warning(root, [...records, c]), expected);
  }
});
