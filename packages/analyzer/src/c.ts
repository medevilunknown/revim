import * as path from "node:path";
import { lineCounter, mask, statedPurpose, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type SymbolReference } from "./facts.js";

const STYLE: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'"] };
const STANDARD = new Set("assert complex ctype errno fenv float inttypes iso646 limits locale math setjmp signal stdalign stdarg stdatomic stdbool stddef stdint stdio stdlib stdnoreturn string tgmath threads time uchar wchar wctype".split(" ").map(name => `${name}.h`));
const TYPE = /^(?:typedef[ \t]+)?(?:template[ \t]*<[^\n]*>\s*)?(?:class|struct|union|enum(?:[ \t]+(?:class|struct))?)[ \t]+(?:[A-Z][A-Z0-9_]+[ \t]+)?(\w+)[^;{}()=]*\{/gm;
const NOT_A_FUNCTION = /^(?:if|else|for|while|do|switch|case|return|typedef|using|goto|static|throw|new|delete|extern[ \t]*$)\b/;

/** Functions that start in the first column: with a body anywhere, and by their declaration in a header. */
function functionsIn(code: string, header: boolean, lineAt: (offset: number) => number): SymbolReference[] {
  const found: SymbolReference[] = [];
  for (const match of code.matchAll(/^[A-Za-z_][^\n;={}()#]*\(/gm)) {
    const name = /([A-Za-z_]\w*(?:::~?\w+)*)[ \t]*\($/.exec(match[0])?.[1];
    // One word before the bracket is a macro call, unless it is a constructor.
    if (!name || NOT_A_FUNCTION.test(match[0]) || !name.includes("::") && match[0].trimStart().startsWith(name)) continue;
    let depth = 1, at = match.index + match[0].length;
    const limit = Math.min(code.length, at + 4000);
    for (; at < limit && depth; at += 1) if (code[at] === "(") depth += 1; else if (code[at] === ")") depth -= 1;
    while (at < limit && code[at] !== "{" && code[at] !== ";") at += 1;
    if (code[at] === "{" || header && code[at] === ";") found.push({ name, line: lineAt(match.index) });
  }
  return found;
}

export const c: LanguageAdapter = {
  id: "c", name: "C and C++", extensions: [".c", ".h", ".cc", ".cpp", ".cxx", ".hh", ".hpp", ".hxx"],
  inspect(file, content) {
    const code = mask(content, STYLE), lineAt = lineCounter(content);
    const imports: ImportReference[] = [];
    for (const match of code.matchAll(/^[ \t]*#[ \t]*include\b/gm)) {
      const name = /^[ \t]*(?:"([^"\n]+)"|<([^>\n]+)>)/.exec(content.slice(match.index + match[0].length, match.index + match[0].length + 400));
      if (name) imports.push({ specifier: name[1] ?? `<${name[2]}>`, line: lineAt(match.index) });
    }
    const types = [...code.matchAll(TYPE)].map(match => ({ name: match[1], line: lineAt(match.index) }));
    const symbols = [...types, ...functionsIn(code, /\.h\w*$/i.test(file), lineAt)].filter((item, at, all) => all.findIndex(other => other.name === item.name) === at).sort((a, b) => a.line - b.line);
    const documentation = statedPurpose(content, types[0]?.line, /^\s*(?:\/\/|\/?\*)/);
    return withFingerprints({ imports, symbols, reexports: [], ...(documentation ? { documentation } : {}) }, content, STYLE);
  },
  prepare({ paths }) {
    const byName = new Map<string, string[]>();
    for (const file of [...paths].sort()) { const name = path.posix.basename(file); byName.set(name, [...(byName.get(name) ?? []), file]); }
    const shared = (a: string, b: string) => { const left = a.split("/"), right = b.split("/"); let count = 0; while (count < left.length && left[count] === right[count]) count += 1; return count; };
    /** The build decides which folders are searched, and Revim does not read it. The nearest file that fits is taken, and a tie is left open. */
    const search = (importer: string, name: string): string | "unclear" | undefined => {
      // A folder above the file is the most common place to search from.
      for (let folder = path.posix.dirname(importer); ; folder = path.posix.dirname(folder)) { const file = path.posix.join(folder, name); if (paths.has(file)) return file; if (folder === "." || folder === "/") break; }
      const clean = path.posix.normalize(name).replace(/^(?:\.\.\/)+/, ""), found = (byName.get(path.posix.basename(clean)) ?? []).filter(file => file === clean || file.endsWith(`/${clean}`));
      const ranked = found.map(file => ({ file, near: shared(importer, file) })).sort((a, b) => b.near - a.near);
      return ranked.length > 1 && ranked[0].near === ranked[1].near ? "unclear" : ranked[0]?.file;
    };
    return (importer, { specifier }) => {
      const angled = /^<(.+)>$/.exec(specifier)?.[1], name = angled ?? specifier;
      if (angled && (STANDARD.has(name) || /^[a-z_]+$/.test(name))) return [{ external: "c:std", title: "C and C++ standard library", summary: "Standard library of C and C++." }];
      const beside = path.posix.join(path.posix.dirname(importer), name), file = !angled && paths.has(beside) ? beside : search(importer, name);
      if (file === "unclear") return [];
      if (file) return [{ file }];
      if (!angled && !STANDARD.has(name)) return [];
      if (!angled) return [{ external: "c:std", title: "C and C++ standard library", summary: "Standard library of C and C++." }];
      const library = name.includes("/") ? name.split("/")[0] : name;
      return [{ external: `c:${library}`, title: library, summary: "System or external C or C++ library." }];
    };
  }
};
