import { readCsharpFlow } from "./csflow.js";
import { lineCounter, mask, statedPurpose, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type RouteReference } from "./facts.js";

const STYLE: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'"], triple: ['"""'] };
const TYPE = /^[ \t]*(?:(?:public|private|protected|internal|abstract|sealed|static|partial|readonly|ref|unsafe|file|new)[ \t]+)*(?:class|interface|struct|enum|record(?:[ \t]+(?:class|struct))?)[ \t]+(\w+)/gm;

/** ASP.NET: a path on a method is added to the one on its controller, unless it starts with a slash. */
function routesIn(content: string, code: string, lineAt: (offset: number) => number): RouteReference[] {
  const routes: RouteReference[] = [];
  const controllers = [...code.matchAll(/\bclass[ \t]+(\w+)/g)].map((match, at, all) => {
    const from = at ? all[at - 1].index : 0, found = [...content.slice(from, match.index).matchAll(/\[(?:[^\]"\n]*,\s*)?Route\(\s*"([^"\n]*)"/g)].filter(item => code[from + item.index] === "[").at(-1);
    return { start: match.index, prefix: (found?.[1] ?? "").replace(/\[controller\]/gi, match[1].replace(/Controller$/, "").toLowerCase()) };
  });
  const join = (...parts: string[]) => `/${parts.flatMap(part => part.split("/")).filter(Boolean).join("/")}`.replace(/\{(\w+)[^}/]*\}/g, "{$1}");
  for (const match of content.matchAll(/\[(?:[^\]"\n]*,\s*)?Http(Get|Post|Put|Patch|Delete)(?:\(\s*(?:"([^"\n]*)")?[^\]\n]*)?\]/g)) {
    if (code[match.index] !== "[") continue;
    const own = match[2] ?? "", prefix = controllers.filter(item => item.start < match.index).at(-1)?.prefix ?? "";
    routes.push({ method: match[1].toUpperCase(), path: /^~?\//.test(own) ? join(own.replace(/^~/, "")) : join(prefix, own), line: lineAt(match.index) });
  }
  for (const match of content.matchAll(/\.Map(Get|Post|Put|Patch|Delete)\(\s*"([^"\n]*)"/g)) if (code[match.index] === ".") routes.push({ method: match[1].toUpperCase(), path: join(match[2]), line: lineAt(match.index) });
  return routes;
}

export const csharp: LanguageAdapter = {
  id: "csharp", name: "C#", style: STYLE, extensions: [".cs"],
  inspect(_file, content) {
    const code = mask(content, STYLE), lineAt = lineCounter(content);
    // `using (…)` and `using var …` open a resource and import nothing.
    const imports: ImportReference[] = [...code.matchAll(/^[ \t]*(?:global[ \t]+)?using[ \t]+(?:static[ \t]+)?(?:\w+[ \t]*=[ \t]*)?(?:global::)?(\w+(?:\.\w+)*)[ \t]*;/gm)].map(match => ({ specifier: match[1], line: lineAt(match.index + match[0].search(/\S/)) }));
    // Types inside other types are left out. A namespace with braces adds one level.
    const top = /^[ \t]*namespace[ \t]+[\w.]+\s*\{/m.test(code) ? 1 : 0;
    let depth = 0, at = 0;
    const symbols = [...code.matchAll(TYPE)].flatMap(match => {
      for (; at < match.index; at += 1) if (code[at] === "{") depth += 1; else if (code[at] === "}") depth -= 1;
      return depth <= top ? [{ name: match[1], line: lineAt(match.index + match[0].search(/\S/)) }] : [];
    });
    const flow = readCsharpFlow(content), documentation = statedPurpose(content, symbols[0]?.line, /^\s*(?:\/\/|\/?\*)/, /^\s*\[/);
    return withFingerprints({
      imports, symbols, reexports: [], routes: routesIn(content, code, lineAt), package: /^[ \t]*namespace[ \t]+([\w.]+)/m.exec(code)?.[1] ?? "",
      uses: new Set(code.match(/\b[A-Z]\w*\b/g) ?? []), ...(flow ? { flow } : {}), ...(documentation ? { documentation } : {})
    }, content, STYLE);
  },
  prepare({ paths, facts }, own) {
    const namespaces = new Map<string, Array<{ name: string; file: string }>>();
    // Other .NET languages declare namespaces too.
    for (const file of [...(own ?? [...paths].filter(item => /\.csx?$/i.test(item)))].sort()) {
      const { package: name = "", symbols } = facts.get(file)!;
      if (name) namespaces.set(name, [...(namespaces.get(name) ?? []), ...symbols.map(symbol => ({ name: symbol.name, file }))]);
    }
    const known = [...namespaces.keys()];
    return (importer, { specifier }) => {
      const members = namespaces.get(specifier);
      if (members) {
        // A namespace spans many files. Those that define a name used here are the real targets.
        const uses = facts.get(importer)?.uses ?? new Set<string>(), files = [...new Set(members.filter(item => uses.has(item.name)).map(item => item.file))];
        return files.length ? files.map(file => ({ file })) : "skip";
      }
      const split = specifier.lastIndexOf("."), type = namespaces.get(specifier.slice(0, Math.max(0, split)))?.filter(item => item.name === specifier.slice(split + 1));
      if (type?.length) return [...new Set(type.map(item => item.file))].map(file => ({ file }));
      if (known.some(name => name.startsWith(`${specifier}.`))) return "skip";
      const platform = /^(?:System|Microsoft|Windows)(?:\.|$)/.test(specifier), name = specifier.split(".").slice(0, 2).join(".");
      return [{ external: `dotnet:${name}`, title: name, summary: platform ? ".NET platform library." : "External .NET library." }];
    };
  }
};
