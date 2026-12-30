import * as path from "node:path";
import { readGoFlow } from "./goflow.js";
import { depthOf, lineCounter, outermost, mask, purposeSentence, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type RouteReference, type SymbolReference } from "./facts.js";

const STYLE: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ['"', "`", "'"] };

export const go: LanguageAdapter = {
  id: "go", name: "Go", style: STYLE, extensions: [".go"], configFiles: /^go\.mod$/,
  inspect(file, content) {
    const code = mask(content, STYLE);
    const lineAt = lineCounter(content);
    const imports: ImportReference[] = [];
    for (const block of code.matchAll(/^import\s*(\([^)]*\)|[^\n]*)/gm)) {
      const raw = content.slice(block.index, block.index + block[0].length);
      for (const item of raw.matchAll(/^(?:import)?[ \t(]*(?:([\w.]+)[ \t]+)?"([^"\n]+)"/gm)) {
        const offset = block.index + item.index + item[0].lastIndexOf(item[2]) - 1;
        // A quoted path inside a comment is blank in the masked text before it.
        if (/\/\//.test(raw.slice(raw.lastIndexOf("\n", item.index) + 1, item.index + item[0].length))) continue;
        imports.push({ specifier: item[2], line: lineAt(offset), ...(item[1] && item[1] !== "import" ? { names: [item[1]] } : {}) });
      }
    }
    const symbols: SymbolReference[] = [];
    for (const match of code.matchAll(/^(?:func|type|var|const)[ \t]+(?:\([^)]*\)[ \t]*)?([A-Z]\w*)/gm)) symbols.push({ name: match[1], line: lineAt(match.index) });
    for (const block of code.matchAll(/^(?:type|var|const)[ \t]*\(([\s\S]*?)^\)/gm)) {
      const start = block.index + block[0].indexOf("(") + 1;
      for (const match of block[1].matchAll(/^(?:\t| {1,4})([A-Z]\w*)/gm)) symbols.push({ name: match[1], line: lineAt(start + match.index) });
    }
    const routes: RouteReference[] = [...content.matchAll(/\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete|HandleFunc|Handle)\(\s*"(?:(GET|POST|PUT|PATCH|DELETE)[ \t]+)?(\/[^"\n]*|)"\s*,/g)]
      // A group's own address is an empty text. Other `Get("", …)` calls look something up.
      .filter(match => code[match.index] === "." && (match[3] || /^[A-Z]+$/.test(match[1]) || /\b(?:[a-z]|app|api|mux|router|group)$/i.test(code.slice(Math.max(0, match.index - 20), match.index))))
      .map(match => ({ method: match[2] ?? (/^Handle/.test(match[1]) ? "ANY" : match[1].toUpperCase()), path: match[3] || "/", line: lineAt(match.index) }));
    const comment = /((?:^\/\/[^\n]*\n)+|^\/\*[\s\S]*?\*\/\n)package\s/m.exec(content);
    const text = comment && purposeSentence(comment[1].trim());
    const flow = readGoFlow(file, content);
    return withFingerprints({
      ...(flow ? { flow } : {}), imports, symbols, reexports: [], routes, package: /^package[ \t]+(\w+)/m.exec(code)?.[1],
      uses: new Set([...code.matchAll(/\b([a-z_]\w*)\.([A-Z]\w*)/gi)].map(match => `${match[1]}.${match[2]}`)),
      ...(text ? { documentation: { text, line: lineAt(comment!.index) } } : {})
    }, content, STYLE);
  },
  prepare({ paths, facts, configFiles }) {
    const modules = configFiles.filter(file => path.posix.basename(file.path) === "go.mod").flatMap(file => {
      const name = /^module[ \t]+"?([^\s"]+)/m.exec(file.content)?.[1];
      return name ? [{ name, directory: path.posix.dirname(file.path) }] : [];
    }).sort((a, b) => b.name.length - a.name.length);
    const packages = new Map<string, string[]>();
    for (const file of [...paths].sort()) if (file.endsWith(".go") && !file.endsWith("_test.go")) packages.set(path.posix.dirname(file), [...(packages.get(path.posix.dirname(file)) ?? []), file]);
    return (importer, reference) => {
      const { specifier } = reference;
      const named = modules.filter(item => specifier === item.name || specifier.startsWith(`${item.name}/`)), longest = named.filter(item => item.name === named[0].name);
      // A test fixture can carry the name of the project. A file belongs to the nearest go.mod above it.
      const owner = longest.length > 1 ? longest.filter(item => item.directory === "." || importer.startsWith(`${item.directory}/`)).sort((a, b) => depthOf(b.directory) - depthOf(a.directory))[0] ?? outermost(longest) : longest[0];
      if (owner) {
        const files = packages.get(path.posix.join(owner.directory, specifier.slice(owner.name.length + 1))) ?? [];
        if (reference.whole) return files.slice(0, 1).map(file => ({ file }));
        // Go imports a package, not a file. The files that define what is actually used are the real targets.
        const alias = reference.names?.[0] ?? facts.get(files[0])?.package ?? specifier.split("/").at(-1)!;
        const uses = facts.get(importer)?.uses ?? new Set<string>();
        return files.filter(file => facts.get(file)!.symbols.some(symbol => uses.has(`${alias}.${symbol.name}`) || alias === "." && [...uses].some(use => use.startsWith(`${symbol.name}.`)))).map(file => ({ file }));
      }
      const standard = !specifier.split("/")[0].includes(".");
      const name = standard ? specifier : specifier.split("/").slice(0, 3).join("/");
      return [{ external: `go:${name}`, title: name, summary: standard ? "Go standard library package." : "External Go module." }];
    };
  }
};
