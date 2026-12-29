import test from "node:test";
import assert from "node:assert/strict";
import { GraphIndex, checkWork, compareMaps, describeReport } from "../out/index.js";

const report = (more = {}) => ({ agent: "Claude Code", version: "2.1.358", models: ["claude-sonnet"], mode: "manual", state: "finished", startedAt: "2026-12-28T12:00:00.000Z", seconds: 75, tools: { Read: 2, Edit: 1, Bash: 1 }, read: ["src/pay.ts"], edited: ["src/pay.ts"], commands: ["npm test"], failed: 1, helperSteps: 0, permissions: { asked: 2, allowed: 1, refused: 1 }, ...more });

test("a report says what the agent told, and names what it did not tell", () => {
  const all = describeReport(report({ tokens: { input: 1200, output: 340, cacheRead: 9000, cacheWritten: 100 }, cost: { usd: 0.0123 } })).join("\n");
  assert.match(all, /Claude Code 2\.1\.358, claude-sonnet, 1m 15s/);
  assert.match(all, /4 steps: Read 2, Edit 1, Bash 1\. 1 did not work/);
  assert.match(all, /asked for permission 2 times: 1 allowed, 1 refused/);
  assert.match(all, /1,200 tokens in, 340 out, 9,000 read from its cache, 100 written to it/);
  assert.match(all, /USD 0\.0123[^]*Claude Code[^]*subscription/);
  const none = describeReport(report({ models: [], tools: {}, failed: 0, permissions: { asked: 0, allowed: 0, refused: 0 } })).join("\n");
  assert.match(none, /model not reported/); assert.match(none, /did not report tokens or cost/); assert.doesNotMatch(none, /USD|0 tokens/);
});

const file = (path, fingerprint) => ({ id: `file:${path}`, kind: "component", title: path, parentId: "group:app", position: { x: 0, y: 0 }, tags: ["auto-generated", "source-file"], sources: [{ path, line: 1, fingerprint }] });
const map = files => ({ nodes: [{ id: "group:app", kind: "feature", title: "App", position: { x: 0, y: 0 }, tags: ["auto-generated"] }, ...Object.entries(files).map(([path, print]) => file(path, print))], relationships: [] });
const check = (before, after, nodeId) => checkWork(compareMaps(map(before), map(after)), new GraphIndex(map(after)), nodeId);

test("the code itself says whether the work changed what was asked about", () => {
  assert.deepEqual(check({ "a.ts": "1" }, { "a.ts": "1" }), ["The code is the same as before."]);
  assert.deepEqual(check({ "a.ts": "1" }, { "a.ts": "1" }, "file:a.ts"), ["The code is the same as before."]);
  const inside = check({ "a.ts": "1", "b.ts": "1" }, { "a.ts": "2", "b.ts": "1" }, "file:a.ts");
  assert.equal(inside.length, 1); assert.match(inside[0], /^a\.ts: /);
  const outside = check({ "a.ts": "1", "b.ts": "1" }, { "a.ts": "1", "b.ts": "2" }, "file:a.ts");
  assert.match(outside[0], /^b\.ts: /); assert.match(outside.at(-1), /^Nothing changed in a\.ts, which you selected\./);
  const both = check({ "a.ts": "1", "b.ts": "1" }, { "a.ts": "2", "b.ts": "2" }, "file:a.ts");
  assert.match(both.at(-1), /^Also changed outside a\.ts, which you selected: b\.ts\./);
  assert.equal(check({ "a.ts": "1", "b.ts": "1" }, { "a.ts": "2", "b.ts": "2" }, "group:app").length, 2, "both lie inside the selected group");
  const many = Object.fromEntries(Array.from({ length: 9 }, (_, at) => [`f${at}.ts`, "1"])), changed = Object.fromEntries(Object.keys(many).map(path => [path, "2"]));
  assert.match(check(many, changed).at(-1), /^And 4 more files\./);
});
