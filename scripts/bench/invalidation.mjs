// RB-07 and RB-16: change one definition in a real project. Which files does Revim say rely on it, and which really do?
import * as path from "node:path";
import ts from "typescript";
import { analyzeSources } from "../../packages/analyzer/out/index.js";
import { commitOf } from "./uses.mjs";
import { checkerUses, readProject, usersThrough } from "./truth.mjs";

/** The same choice every time, without favouring the start of the project. */
export function sample(items, count, seed = 7) {
  let state = seed;
  const next = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
  return items.map(item => [next(), item]).sort((a, b) => a[0] - b[0]).slice(0, count).map(([, item]) => item);
}
/** Changes the last number, text or true/false in a piece of code to another one. */
export function changed(content, { start, end }) {
  const source = ts.createSourceFile("a.tsx", content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let last;
  const visit = node => {
    if (node.getStart(source) >= start && node.end <= end && (ts.isNumericLiteral(node) || ts.isStringLiteral(node) || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword)) last = node;
    if (node.end > start && node.pos < end) ts.forEachChild(node, visit);
  };
  visit(source);
  if (!last) return undefined;
  const text = last.getText(source), other = text === "true" ? "false" : text === "false" ? "true" : ts.isNumericLiteral(last) ? "987654" : `${text.slice(0, -1)}_changed${text.at(-1)}`;
  return content.slice(0, last.getStart(source)) + other + content.slice(last.end);
}
export function compareInvalidation(root, count = 40) {
  const { sources, configs } = readProject(root), { uses, definitions, unread } = checkerUses(root, sources, configs), usersOf = usersThrough(uses);
  const cache = new Map(), relies = list => new Map(analyzeSources("Benchmark", list, configs, { cache }).nodes.filter(node => node.id.startsWith("file:")).map(node => [node.id.slice(5), node.sources[0].relies]));
  const before = relies(sources), at = new Map(sources.map((source, index) => [source.path, index]));
  const candidates = [...definitions].map(([id, place]) => ({ id, place, files: new Set([...usersOf(id)].map(user => user.slice(0, user.indexOf("#"))).filter(file => file !== place.file)) })).filter(item => item.files.size);
  const total = { expected: 0, flagged: 0, right: 0 }, missed = [];
  let tried = 0, allFound = 0;
  for (const { id, place, files } of sample(candidates, candidates.length)) {
    if (tried === count) break;
    const index = at.get(place.file), content = changed(sources[index].content, place);
    if (!content) continue;
    const after = relies(sources.with(index, { path: place.file, content }));
    const flagged = [...after].filter(([file, value]) => value !== before.get(file) && file !== place.file).map(([file]) => file), right = flagged.filter(file => files.has(file));
    tried += 1; total.expected += files.size; total.flagged += flagged.length; total.right += right.length;
    if (right.length === files.size) allFound += 1; else missed.push(`${id}: ${[...files].filter(file => !right.includes(file)).slice(0, 3).join(", ")}`);
  }
  // Where the checker is blind for some files, it cannot confirm every flag, so the precision is a lower bound.
  return { files: sources.length, changes: tried, allFound, ...total, recall: total.right / total.expected, precision: total.right / total.flagged, checkerBlindIn: unread.size, missed };
}
if (import.meta.filename === process.argv[1]) for (const folder of process.argv.slice(2)) {
  const root = path.resolve(folder), start = performance.now(), { missed, ...result } = compareInvalidation(root);
  console.log(JSON.stringify({ project: path.basename(root), commit: commitOf(root), seconds: Math.round((performance.now() - start) / 1000), ...result }));
  if (process.env.SHOW) console.log(missed.slice(0, Number(process.env.SHOW)));
}
