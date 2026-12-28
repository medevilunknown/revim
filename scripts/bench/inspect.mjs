// Is what `revim inspect` reports true? Usage: node scripts/bench/inspect.mjs <project folder>...
import * as path from "node:path";
import { analyzeSources, inspectCode } from "../../packages/analyzer/out/index.js";
import { checkerProblems, checkerUses, key, readProject, score } from "./truth.mjs";

/** Same code twice is not judged: two functions either have the same tokens or not, which a test shows. */
export function compareInspection(root) {
  const { sources, configs } = readProject(root), truth = checkerProblems(root, sources, configs), { uses, unread } = checkerUses(root, sources, configs);
  const used = new Set([...uses].map(use => use.split(" > ")[1])), scripts = new Set(sources.filter(source => !/^\s*(?:import|export)\b/m.test(source.content)).map(source => source.path));
  let graph;
  analyzeSources("Benchmark", sources, configs, { uses: value => { graph = value; } });
  const found = inspectCode(sources, graph), nameIn = item => /uses (\S+?)(?:,|\. )/.exec(item.text)[1];
  const unused = new Set(found.filter(item => item.name === "Not used").map(item => key(item.path, nameIn(item))));
  const expected = new Set([...truth.unused].filter(id => !id.split("#")[1].startsWith("_") && !scripts.has(id.split("#")[0])));
  const exports = found.filter(item => item.name === "Export not used here").map(item => key(item.path, nameIn(item))), wrong = exports.filter(id => used.has(id));
  const circles = found.filter(item => item.name === "Circular import"), knotOf = item => item.text.split("load: ")[1].split(". That")[0].split(/, | and \d+ more/).filter(Boolean);
  const matched = circles.filter(item => [...truth.knots].some(knot => knotOf(item).every(file => knot.split(", ").includes(file))));
  return { unusedLocals: score(expected, unused), unusedExports: { found: exports.length, right: exports.length - wrong.length, precision: exports.length ? 1 - wrong.length / exports.length : null }, circularImports: { expected: truth.knots.size, found: circles.length, right: matched.length },
    sameCodeTwice: found.filter(item => item.name === "Same code twice").length, filesNotJudged: unread.size, missed: [...expected].filter(id => !unused.has(id)), extra: [...unused].filter(id => !expected.has(id)), wrong, knots: [...truth.knots] };
}
if (import.meta.filename === process.argv[1]) for (const folder of process.argv.slice(2)) {
  const { missed, extra, wrong, knots, ...result } = compareInspection(path.resolve(folder));
  console.log(path.basename(path.resolve(folder)), JSON.stringify(result));
  if (process.env.SHOW) console.log({ missed: missed.slice(0, 15), extra: extra.slice(0, 15), wrong: wrong.slice(0, 15), knots: knots.map(knot => knot.slice(0, 300)) });
}
