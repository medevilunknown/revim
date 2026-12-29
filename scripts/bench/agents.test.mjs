import test from "node:test"; import assert from "node:assert/strict"; import * as fs from "node:fs"; import * as os from "node:os"; import * as path from "node:path";
import { answerOf, commandFor, compareAgents, grade } from "./agents.mjs";
test("an answer is the last list of files, and is graded against the right one", () => {
  assert.deepEqual(answerOf('First ["x.ts"].\nSo:\n["./a.ts", "b.ts", "a.ts"]\nDone.'), ["a.ts", "b.ts"]); assert.equal(answerOf("no list [1]"), undefined);
  assert.deepEqual(grade(["a.ts", "b.ts"], ["a.ts", "c.ts"]), { precision: 0.5, recall: 0.5, f1: 0.5, exact: false }); assert.equal(grade(["a.ts"], undefined).f1, 0); assert.ok(grade(["a.ts"], ["a.ts"]).exact);
});
test("both sides get the same command, apart from Revim, and can only read", () => {
  const [without, withMap] = [false, true].map(revim => commandFor("q", { revim, folder: "/p", model: "m", each: 0.5 }));
  assert.deepEqual(without.slice(0, 13), withMap.slice(0, 13)); assert.ok(without.includes("Read,Grep,Glob")); assert.ok(!without.join(" ").includes("revim")); assert.ok(withMap.join(" ").includes("revim.cjs"));
});
test("it stops before the budget could be passed, and a run without a price counts in full", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "revim-agents-test-")); fs.writeFileSync(path.join(root, "a.ts"), "export const a = 1;\n"); fs.writeFileSync(path.join(root, "b.ts"), 'import { a } from "./a"; export const b = a;\n');
  const projects = [{ root, tasks: [{ file: "a.ts", name: "a", files: ["b.ts"] }] }], priced = compareAgents(projects, { repeats: 2, each: 0.5, pay: 1, model: "m" }, () => ({ status: 0, stdout: JSON.stringify({ result: '["b.ts"]', total_cost_usd: 0.1, num_turns: 2 }) }));
  assert.equal(priced.results.length, 4); assert.equal(priced.stopped, false); assert.equal(priced.summary.with.exact, 2);
  const unknown = compareAgents(projects, { repeats: 2, each: 0.5, pay: 1, model: "m" }, () => ({ status: 1, stdout: "" })); assert.equal(unknown.results.length, 2); assert.ok(unknown.stopped); assert.equal(unknown.summary.without.failed, 1);
  fs.rmSync(root, { recursive: true });
});
