// RB-06 and RB-07: does Revim know what uses what? Usage: node scripts/bench/uses.mjs <project folder>...
import * as path from "node:path";
import { execFileSync } from "node:child_process";
import { analyzeSources } from "../../packages/analyzer/out/index.js";
import { checkerUses, key, readProject, score } from "./truth.mjs";

/** `Class.method` counts as the class. A name like "./store" is a module that a file adds to. */
const whole = name => /^\.|\//.test(name) ? name : name.split(".")[0];
export function revimUses(sources, configs) {
  let graph;
  analyzeSources("Benchmark", sources, configs, { uses: value => { graph = value; } });
  const uses = new Set();
  for (const [from, targets] of graph.uses) for (const target of targets) {
    const [file, name] = from.split("\0"), [toFile, toName] = target.split("\0");
    const pair = [key(file, whole(name)), key(toFile, whole(toName))];
    if (pair[0] !== pair[1]) uses.add(pair.join(" > "));
  }
  return { uses, graph };
}
/** Revim against the checker. Uses that the checker had no way to see are counted apart, not as mistakes. */
export function compareUses(root) {
  const { sources, configs } = readProject(root), truth = checkerUses(root, sources, configs), mine = revimUses(sources, configs);
  // Code outside any definition has no name of its own, so it can be a user but is not compared as a target.
  const named = [...mine.uses].filter(use => !use.endsWith("#") && !use.endsWith("#default")), files = use => use.split(" > ").map(id => id.slice(0, id.indexOf("#")));
  const unjudged = new Set(named.filter(use => !truth.uses.has(use) && truth.unread.has(files(use)[0]) && files(use)[0] !== files(use)[1]));
  const found = new Set(named.filter(use => !unjudged.has(use))), across = set => new Set([...set].filter(use => files(use)[0] !== files(use)[1]));
  return { files: sources.length, all: score(truth.uses, found), betweenFiles: score(across(truth.uses), across(found)), unjudged: unjudged.size, missed: [...truth.uses].filter(use => !found.has(use)), extra: [...found].filter(use => !truth.uses.has(use)) };
}
export const commitOf = root => { try { return execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(); } catch { return "unknown"; } };
if (import.meta.filename === process.argv[1]) for (const folder of process.argv.slice(2)) {
  const root = path.resolve(folder), { missed, extra, ...result } = compareUses(root), show = Number(process.env.SHOW ?? 0);
  console.log(JSON.stringify({ project: path.basename(root), commit: commitOf(root), ...result }));
  if (show) { console.log("missed", missed.slice(0, show)); console.log("extra", extra.slice(0, show)); }
}
