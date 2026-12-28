// Accuracy of Revim on real TypeScript projects. Usage: npm run benchmark:accuracy -- <project folder>... [--out results.json]
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { compareChanges } from "./changes.mjs";
import { compareInvalidation } from "./invalidation.mjs";
import { commitOf, compareUses } from "./uses.mjs";

const args = process.argv.slice(2), at = args.indexOf("--out"), out = at < 0 ? undefined : args.splice(at, 2)[1];
const folders = args.length ? args : ["."], examples = 10;
const result = { schemaVersion: 1, measured: new Date().toISOString().slice(0, 10), revim: execFileSync("git", ["describe", "--always", "--dirty"], { encoding: "utf8" }).trim(), environment: { hardware: os.cpus()[0].model, node: process.version }, changes: compareChanges(), projects: [] };
for (const folder of folders) {
  const root = path.resolve(folder), { missed, extra, ...uses } = compareUses(root), { missed: stale, ...invalidation } = compareInvalidation(root);
  result.projects.push({ project: folder === "." ? "revim" : path.basename(root), commit: commitOf(root), uses: { ...uses, missedCount: missed.length, extraCount: extra.length, missedExamples: missed.slice(0, examples), extraExamples: extra.slice(0, examples) }, invalidation: { ...invalidation, missed: stale } });
}
const percent = value => value === null ? "-" : `${(value * 100).toFixed(1)}%`;
console.log(`Changes named: ${result.changes.found} of ${result.changes.changes}. False alarms: ${result.changes.falseAlarms} of ${result.changes.unchanged}.`);
console.table(result.projects.map(({ project, uses, invalidation }) => ({ project, files: uses.files, "uses between files: precision": percent(uses.betweenFiles.precision), recall: percent(uses.betweenFiles.recall), "needs another look: recall": percent(invalidation.recall), "precision, at least": percent(invalidation.precision) })));
if (out) writeFileSync(out, `${JSON.stringify(result, null, 2)}\n`);
