// Does Revim know what uses what in Python? Usage: node scripts/bench/python.mjs <package folder>...   Needs python3, and never runs the project's code.
import * as fs from "node:fs"; import * as path from "node:path"; import { execFileSync } from "node:child_process";
import { score } from "./truth.mjs"; import { revimUses } from "./uses.mjs";
export function comparePython(folder) {
  // The folder above a package is where its own name can be imported from.
  const root = fs.existsSync(path.join(folder, "__init__.py")) ? path.dirname(folder) : folder;
  const paths = fs.readdirSync(folder, { recursive: true }).map(item => path.relative(root, path.join(folder, item)).replaceAll("\\", "/")).filter(item => /\.py$/.test(item) && !/(?:^|\/)(?:__pycache__|site-packages|lib2to3\/tests\/data|test\/test_lib2to3|bad_\w+)/.test(item)).sort();
  const truth = JSON.parse(execFileSync("python3", ["-I", path.join(import.meta.dirname, "python_truth.py"), root], { input: JSON.stringify(paths), maxBuffer: 1 << 30, encoding: "utf8" }));
  const unread = new Set(truth.unread), sources = paths.filter(item => !unread.has(item)).map(item => ({ path: item, content: fs.readFileSync(path.join(root, item), "utf8") }));
  const { uses, graph } = revimUses(sources, []), files = use => use.split(" > ").map(id => id.slice(0, id.indexOf("#"))), across = set => new Set([...set].filter(use => files(use)[0] !== files(use)[1]));
  const strip = set => new Set([...set].filter(use => !use.endsWith("#")));
  const expected = strip(truth.uses), found = strip(uses), whole = new Set();
  // `patch(os, "getcwd")` hands on a whole module. Revim counts all of it, Python's names alone do not say what is taken.
  for (const { path: file } of sources) { const flow = graph.facts.get(file)?.flow; for (const item of flow?.definitions ?? []) for (const name of item.uses) { const binding = flow.bindings[name]; if (binding) { const all = graph.behindBinding(file, binding, new Set()).map(id => id.split("\0")), one = new Set(all.map(id => id[0])); for (const target of one) { const names = graph.facts.get(target)?.flow?.definitions.filter(entry => !entry.name.includes(".")).length ?? 0; if (names > 1 && all.filter(id => id[0] === target).length >= names) whole.add(`${file}#${item.name.split(".")[0]} > ${target}`); } } } }
  const named = new Set([...found].filter(use => expected.has(use) || !whole.has(use.slice(0, use.lastIndexOf("#")))));
  return { files: sources.length, unread: unread.size, notFollowed: sources.filter(item => !graph.follows(item.path)).map(item => item.path), all: score(expected, found), betweenFiles: score(across(expected), across(found)), betweenFilesByName: score(across(expected), across(named)), missed: [...expected].filter(use => !found.has(use)), extra: [...named].filter(use => !expected.has(use)) };
}
if (import.meta.filename === process.argv[1]) for (const folder of process.argv.slice(2)) {
  const { missed, extra, notFollowed, ...result } = comparePython(path.resolve(folder)), show = Number(process.env.SHOW ?? 0), some = list => list.filter((_, index) => index % Math.max(1, Math.floor(list.length / show)) === 0).slice(0, show);
  console.log(path.basename(folder), JSON.stringify({ ...result, notFollowed: notFollowed.length }));
  if (show) { console.log("missed", some(missed)); console.log("extra", some(extra)); console.log("not followed", notFollowed.slice(0, 5)); }
}
