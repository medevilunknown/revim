// RB-06: is a small change named, and is a rewrite that changes nothing left alone? Usage: node scripts/bench/changes.mjs
import { readFileSync } from "node:fs";
import { codeChanges, describeCode } from "../../packages/analyzer/out/index.js";

export function compareChanges() {
  const { cases } = JSON.parse(readFileSync(new URL("./changes.json", import.meta.url), "utf8"));
  const results = cases.map(({ name, file, before, after, expect }) => {
    const found = codeChanges(file, before, after);
    if (!expect) return { name, change: false, right: found.length === 0, said: found.map(describeCode) };
    // Found means that one statement shows what was asked for. The kind counts apart, because a wrong label still shows the change.
    const match = found.find(item => (!expect.before || (item.before ?? "").includes(expect.before)) && (!expect.after || (item.after ?? "").includes(expect.after)) && (expect.before || expect.after || item.kind === expect.kind));
    return { name, change: true, right: Boolean(match), kind: expect.kind ? match?.kind === expect.kind : undefined, said: found.map(describeCode) };
  });
  const changes = results.filter(item => item.change), same = results.filter(item => !item.change), kinds = changes.filter(item => item.kind !== undefined);
  return { changes: changes.length, found: changes.filter(item => item.right).length, kindsStated: kinds.length, kindsRight: kinds.filter(item => item.kind).length, unchanged: same.length, falseAlarms: same.filter(item => !item.right).length, wrong: results.filter(item => !item.right || item.kind === false).map(({ name, said }) => ({ name, said })) };
}
if (import.meta.filename === process.argv[1]) console.log(JSON.stringify(compareChanges(), null, 1));
