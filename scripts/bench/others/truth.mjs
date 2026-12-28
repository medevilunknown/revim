// The question for every tool: which files use this top-level definition of another file? Writes the right answers, from TypeScript's checker, and Revim's.
// Usage: node truth.mjs <project folder> <out.json>
import * as fs from "node:fs"; import * as path from "node:path";
import { checkerUses, mentions, readProject } from "../truth.mjs"; import { commitOf, revimUses } from "../uses.mjs";
const root = path.resolve(process.argv[2]), { sources, configs } = readProject(root), truth = checkerUses(root, sources, configs);
const started = performance.now(), revim = revimUses(sources, configs), seconds = (performance.now() - started) / 1000;
const definitions = [...truth.definitions.values()].filter(item => !item.name.includes("/")).map(({ file, name, kind, line }) => ({ file, name, kind, line }));
// A file that only imports or passes on a name mentions it without using it. Tools differ in whether they list that, so it counts neither for nor against anyone.
const mentioned = mentions(root, sources, configs);
const byFile = uses => [...new Set([...uses].map(use => { const [from, to] = use.split(" > "); return `${from.slice(0, from.indexOf("#"))} > ${to}`; }).filter(use => { const [from, to] = use.split(" > "); return from !== to.slice(0, to.indexOf("#")); }))].sort();
// Links that Revim itself calls "could use", because a file hands on a whole module.
const could = []; for (const [from, targets] of revim.graph.loose) for (const target of targets) could.push(`${from.replace("\0", "#")} > ${target.replace("\0", "#")}`);
fs.writeFileSync(process.argv[3], JSON.stringify({ project: path.basename(root), commit: commitOf(root), files: sources.map(item => item.path), definitions, unread: [...truth.unread], truth: byFile(truth.uses), mentioned: byFile(mentioned), revim: { uses: byFile(revim.uses), could: byFile(could), seconds } }));
console.log(path.basename(root), sources.length, "files", definitions.length, "definitions", byFile(truth.uses).length, "uses", "revim", seconds.toFixed(2), "s");
