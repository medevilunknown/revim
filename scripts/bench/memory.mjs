// Stale memory rejection: a note about every file, then one change at a time. Does an agent still get notes that may no longer be true?
// Usage: node scripts/bench/memory.mjs <folder>...   COUNT=40 changes in each project.
import * as path from "node:path";
import { analyzeSources } from "../../packages/analyzer/out/index.js";
import { GraphIndex, requirementBasis, reliableMemory, setApprovalCheck } from "../../packages/core/out/index.js";
import { changed, sample } from "./invalidation.mjs"; import { commitOf } from "./uses.mjs"; import { checkerUses, readProject, usersThrough } from "./truth.mjs";

// Nobody signs these notes. What is measured is whether they stop counting when the code changes.
setApprovalCheck(() => true);

export function compareMemory(root, count = 40) {
  const { sources, configs } = readProject(root), { uses, definitions, unread } = checkerUses(root, sources, configs), usersOf = usersThrough(uses), cache = new Map();
  const read = list => analyzeSources("Benchmark", list, configs, { cache }), first = read(sources), index = new GraphIndex(first), files = sources.map(item => item.path).filter(file => index.nodes.has(`file:${file}`));
  // Written and approved now, one of each sort about every file.
  const memory = files.flatMap(file => ["fact", "failed", "rule"].map(kind => ({ id: `${kind}:${file}`, kind, text: "What was found here", approval: "approved", statedBy: "Benchmark", statedAt: "2026-12-28T00:00:00.000Z", nodeIds: [`file:${file}`], basis: requirementBasis(index, [`file:${file}`]) })));
  /** What an agent asking about each file would be given. */
  const given = list => { const document = { ...read(list), memory }, now = new GraphIndex(document), result = new Set(); for (const file of files) for (const line of reliableMemory(document, now, [`file:${file}`])) { const id = /\[((?:fact|failed|rule):.*)\]$/.exec(line)?.[1]; if (id) result.add(id); } return result; };
  const start = given(sources), at = new Map(sources.map((item, position) => [item.path, position]));
  const result = { files: files.length, changes: 0, stale: 0, rejected: 0, valid: 0, kept: 0, rulesKept: 0, rules: 0, sameMeaning: 0, sameMeaningKept: 0, removed: 0, removedRejected: 0, atStart: start.size, checkerBlindIn: unread.size }, missed = [];
  const candidates = [...definitions].map(([id, place]) => ({ id, place })).filter(item => at.has(item.place.file) && files.includes(item.place.file));
  for (const { id, place } of sample(candidates, candidates.length, 11)) {
    if (result.changes === count) break;
    const position = at.get(place.file), content = changed(sources[position].content, place); if (!content) continue;
    const stale = new Set([place.file, ...[...usersOf(id)].map(user => user.slice(0, user.indexOf("#")))]), now = given(sources.with(position, { path: place.file, content }));
    result.changes += 1;
    for (const file of files) for (const kind of ["fact", "failed"]) { const counts = now.has(`${kind}:${file}`); if (stale.has(file)) { result.stale += 1; if (!counts) result.rejected += 1; else missed.push(`${id}: ${file}`); } else { result.valid += 1; if (counts) result.kept += 1; } }
    for (const file of files) { result.rules += 1; if (now.has(`rule:${file}`)) result.rulesKept += 1; }
    if (result.changes % 4) continue;
    // The same code with a comment more, and the file gone.
    const same = given(sources.with(position, { path: place.file, content: `${sources[position].content}\n// A note for readers.\n` }));
    for (const file of files) { result.sameMeaning += 1; if (same.has(`fact:${file}`)) result.sameMeaningKept += 1; }
    const gone = given(sources.filter((_, other) => other !== position)); result.removed += 1; if (!gone.has(`fact:${place.file}`)) result.removedRejected += 1;
  }
  return { ...result, staleRejected: result.rejected / result.stale, validKept: result.kept / result.valid, missed };
}
if (import.meta.filename === process.argv[1]) for (const folder of process.argv.slice(2)) {
  const root = path.resolve(folder), { missed, ...result } = compareMemory(root, Number(process.env.COUNT ?? 40));
  console.log(JSON.stringify({ project: path.basename(root), commit: commitOf(root), ...result })); if (process.env.SHOW) console.log(missed.slice(0, Number(process.env.SHOW)));
}
