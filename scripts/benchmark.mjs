// Measures indexing on generated TypeScript projects. Usage: npm run benchmark
import { performance } from "node:perf_hooks";
import os from "node:os";
import { GraphIndex } from "../packages/core/out/index.js";
import { serializeRevim, parseRevim } from "../packages/format/out/index.js";
import { buildView } from "../packages/editor/out/view.js";
import { analyzeSources, mergeGeneratedDocument } from "../packages/analyzer/out/index.js";

function project(count) {
  const sources = [];
  for (let index = 0; index < count; index += 1) {
    const feature = index % Math.max(8, Math.round(count / 40));
    const imports = [1, 7, 31].map(step => index - step).filter(target => target >= 0).map(target => `import { value${target} } from "../../f${target % Math.max(8, Math.round(count / 40))}/part${target % 3}/m${target}";`);
    const body = Array.from({ length: 40 }, (_, line) => `export function f${index}_${line}(input: number): number { return input * ${line} + ${index}; }`);
    sources.push({ path: `src/features/f${feature}/part${index % 3}/m${index}.ts`, content: [`// Module ${index} of feature ${feature}.`, ...imports, `export const value${index} = ${index};`, ...body].join("\n") });
  }
  return sources;
}
const time = work => { const start = performance.now(); const value = work(); return [Math.round(performance.now() - start), value]; };
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
console.log(`Node ${process.version}, ${os.cpus()[0].model}. Median of 3 runs, milliseconds.`);
for (const count of [100, 500, 2000]) {
  const sources = project(count);
  const rows = Array.from({ length: 3 }, () => {
    const [analyze, generated] = time(() => analyzeSources("Benchmark", sources));
    const cache = new Map();
    analyzeSources("Benchmark", sources, [], { cache });
    // What a save costs: one changed file, everything else already read.
    const edited = sources.with(0, { ...sources[0], content: `${sources[0].content}\nexport const extra = 1;` });
    const [update] = time(() => analyzeSources("Benchmark", edited, [], { cache }));
    const [merge, document] = time(() => mergeGeneratedDocument(generated, structuredClone(generated)));
    const [write, text] = time(() => serializeRevim(document));
    const [read, parsed] = time(() => parseRevim(text));
    const [view] = time(() => buildView(new GraphIndex(parsed), null));
    return { analyze, update, merge, write, read, view, bytes: text.length, nodes: parsed.nodes.length, edges: parsed.relationships.length };
  });
  const row = { files: count, nodes: rows[0].nodes, edges: rows[0].edges, "document KB": Math.round(rows[0].bytes / 1024) };
  for (const key of ["analyze", "update", "merge", "write", "read", "view"]) row[key] = median(rows.map(item => item[key]));
  console.log(JSON.stringify(row));
}
