import { readJavaFlow } from "./classes.js";
import { readKotlinFlow } from "./ktflow.js";
import { below, lineCounter, mask, purposeSentence, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type RouteReference } from "./facts.js";

const TYPE = /^(?:(?:public|private|protected|internal|abstract|final|sealed|non-sealed|static|strictfp|open|data|value|inline|annotation|expect|actual)[ \t]+)*(?:class|interface|enum(?:[ \t]+class)?|record|object|@interface|fun[ \t]+interface)[ \t]+(\w+)/gm;

const STYLE: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'"], triple: ['"""'] };

export const jvm: LanguageAdapter = {
  id: "jvm", name: "Java and Kotlin", style: STYLE, extensions: [".java", ".kt", ".kts"],
  inspect(file, content) {
    const code = mask(content, STYLE);
    const lineAt = lineCounter(content);
    const imports: ImportReference[] = [...code.matchAll(/^import[ \t]+(?:static[ \t]+)?(\w+(?:\.\w+)*(?:\.\*)?)/gm)].map(match => ({ specifier: match[1], line: lineAt(match.index) }));
    const types = [...code.matchAll(TYPE)].map(match => ({ name: match[1], line: lineAt(match.index), offset: match.index }));
    const functions = file.endsWith(".java") ? [] : [...code.matchAll(/^(?:(?:public|internal|suspend|inline|operator|infix)[ \t]+)*fun[ \t]+(?:<[^>\n]*>[ \t]*)?(?:[\w.<>?]+\.)?(\w+)[ \t]*\(/gm)].map(match => ({ name: match[1], line: lineAt(match.index) }));
    // `@RequestMapping("/users")` above a class holds for every method in it.
    const prefixes = [...content.matchAll(/@RequestMapping\(\s*(?:(?:value|path)\s*=\s*)?\{?\s*"([^"\n]*)"[^()]*\)(?:\s*@[\w.]+(?:\([^()]*\))?)*\s*(?:(?:public|open|final|abstract|internal)\s+)*(?:class|interface)\b/g)].filter(match => code[match.index] === "@");
    const prefixAt = (offset: number) => prefixes.filter(match => match.index < offset).at(-1)?.[1] ?? "";
    // `@RequestMapping(value = "/users", method = RequestMethod.POST)` above a method.
    const mapped = [...content.matchAll(/@RequestMapping\(([^()]*)\)/g)].filter(match => code[match.index] === "@" && /\bmethod\s*=/.test(match[1]) && !prefixes.some(prefix => prefix.index === match.index)).map(match => ({ method: [...match[1].matchAll(/\b(GET|POST|PUT|PATCH|DELETE)\b(?=\s*[,}\s)]|$)/g)].map(item => item[1]).join("/") || "ANY", path: below(prefixAt(match.index), /(?:^|[,(]|\b(?:value|path)\s*=)\s*\{?\s*"([^"\n]*)"/.exec(match[1])?.[1] || "/"), line: lineAt(match.index) }));
    // A client describes what it asks of another server in the same way as a server its answers.
    const client = /^[ \t]*@(?:FeignClient|RegisterRestClient|HttpExchange)\b/m.test(code);
    const routes: RouteReference[] = client ? [] : [...content.matchAll(/@(Get|Post|Put|Patch|Delete)Mapping(?:\(\s*(?:(?:value|path)\s*=\s*)?\{?\s*"([^"\n]*)")?/g)]
      .filter(match => code[match.index] === "@").map(match => ({ method: match[1].toUpperCase(), path: below(prefixAt(match.index), match[2] || "/"), line: lineAt(match.index) })).concat(mapped).sort((a, b) => a.line - b.line);
    // The comment on the first type documents the file, because Java keeps one public type in each.
    const comment = types[0] && /(\/\*\*(?:(?!\*\/)[\s\S])*\*\/)\s*(?:@[\w.]+(?:\([^)]*\))?\s*)*$/.exec(content.slice(0, types[0].offset));
    const text = comment && purposeSentence(comment[1]), flow = file.endsWith(".java") ? readJavaFlow(content) : file.endsWith(".kt") ? readKotlinFlow(content) : undefined;
    return withFingerprints({
      imports, symbols: [...types.map(({ name, line }) => ({ name, line })), ...functions], reexports: [], routes,
      package: /^package[ \t]+([\w.]+)/m.exec(code)?.[1] ?? "", uses: new Set(code.match(/\b[A-Z]\w*\b/g) ?? []),
      ...(flow ? { flow } : {}), ...(text ? { documentation: { text, line: lineAt(comment!.index) } } : {})
    }, content, STYLE);
  },
  prepare({ paths, facts }) {
    const declared = new Map<string, string>();
    const packages = new Map<string, Array<{ name: string; file: string }>>();
    for (const file of [...paths].sort()) {
      if (!/\.(?:java|kts?)$/.test(file)) continue;
      const { package: name = "", symbols } = facts.get(file)!;
      for (const symbol of symbols) {
        if (!declared.has(`${name}.${symbol.name}`)) declared.set(`${name}.${symbol.name}`, file);
        packages.set(name, [...(packages.get(name) ?? []), { name: symbol.name, file }]);
      }
    }
    return (importer, { specifier }) => {
      if (specifier.endsWith(".*")) {
        const uses = facts.get(importer)?.uses ?? new Set<string>();
        const members = packages.get(specifier.slice(0, -2));
        if (members) return [...new Set(members.filter(item => uses.has(item.name)).map(item => item.file))].map(file => ({ file }));
      }
      // Nested types and static members resolve to the type that contains them.
      for (let name = specifier.replace(/\.\*$/, ""); name.includes("."); name = name.slice(0, name.lastIndexOf("."))) {
        const file = declared.get(name);
        if (file) return [{ file }];
      }
      const segments = specifier.replace(/\.\*$/, "").split(".");
      if ([...packages.keys()].some(name => name && specifier.startsWith(`${name}.`))) return [];
      const standard = /^(?:java|javax|kotlin|kotlinx)$/.test(segments[0]);
      const name = segments.slice(0, 2).join(".");
      return [{ external: `jvm:${name}`, title: name, summary: standard ? "Java or Kotlin platform library." : "External library." }];
    };
  }
};
