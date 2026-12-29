import * as path from "node:path";
import { readRustFlow } from "./rustflow.js";
import { depthOf, lineCounter, mask, statedPurpose, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type RouteReference } from "./facts.js";

// A single quote also starts a lifetime, so it cannot mark a string here.
const STYLE: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ['"'] };
const ITEM = /^(?:pub(?:\([^)\n]*\))?[ \t]+(?:(?:async|unsafe|const|default|extern)[ \t]+)*(?:fn|struct|enum|trait|union|type|const|static(?:[ \t]+mut)?)[ \t]+(\w+)|(?:async[ \t]+)?fn[ \t]+(main)\b)/gm;

/** `a::{b, c::{D, E as F}}` names four things in one statement. */
export function useTree(tree: string): string[] {
  const open = tree.indexOf("{");
  if (open < 0) return [tree.replace(/\s+as\s+\w+\s*$/, "").replace(/\s/g, "")].filter(Boolean);
  const prefix = tree.slice(0, open).replace(/\s/g, ""), parts: string[] = [];
  let depth = 0, start = open + 1;
  for (let at = open + 1; at < tree.length; at += 1) {
    if (tree[at] === "{") depth += 1;
    else if (tree[at] === "}" && depth) depth -= 1;
    else if (!depth && (tree[at] === "," || tree[at] === "}")) { parts.push(tree.slice(start, at)); start = at + 1; if (tree[at] === "}") break; }
  }
  return parts.filter(part => part.trim()).flatMap(useTree).map(item => item === "self" ? prefix.replace(/::$/, "") : prefix + item);
}

export const rust: LanguageAdapter = {
  id: "rust", name: "Rust", style: STYLE, extensions: [".rs"], configFiles: /^Cargo\.toml$/,
  inspect(_file, content) {
    const code = mask(content, STYLE), lineAt = lineCounter(content);
    const imports: ImportReference[] = [];
    // `#[path = "x.rs"]` says where the module after it is.
    const placed = new Set<number>();
    for (const match of content.matchAll(/^[ \t]*#\[(?:cfg_attr\([^\n]{0,200}?,[ \t]*)?path[ \t]*=[ \t]*"([^"\n]+)"[^\n]*\]\s*(?:pub(?:\([^)\n]*\))?[ \t]+)?mod[ \t]+\w+[ \t]*;/gm)) {
      if (!/\S/.test(code[match.index + match[0].search(/\S/)])) continue;
      placed.add(lineAt(match.index + match[0].length - 1));
      imports.push({ specifier: match[1], line: lineAt(match.index + match[0].search(/\S/)), names: ["path"] });
    }
    for (const match of code.matchAll(/^[ \t]*(?:pub(?:\([^)\n]*\))?[ \t]+)?(?:mod[ \t]+(\w+)|use[ \t]+(?:::)?([^;]+?))\s*;/gm)) {
      const line = lineAt(match.index + match[0].search(/\S/));
      if (match[1] && placed.has(line)) continue;
      // Further in, `super` and `self` may mean a module written in this same file, such as its tests.
      const indented = /^[ \t]/.test(match[0]);
      for (const specifier of match[1] ? [`self::${match[1]}`] : useTree(match[2])) if (match[1] || !indented || !/^(?:super|self)\b/.test(specifier)) imports.push({ specifier, line, ...(match[1] ? { names: ["mod"] } : {}) });
    }
    const symbols = [...code.matchAll(ITEM)].map(match => ({ name: match[1] ?? match[2], line: lineAt(match.index) }));
    // Actix and Rocket use an attribute, Axum a call.
    const routes: RouteReference[] = [...content.matchAll(/#\[(?:\w+::)?(get|post|put|patch|delete)\(\s*"([^"\n]*)"/g), ...content.matchAll(/\.route\(\s*"([^"\n]*)"\s*,\s*(?:\w+::)*(get|post|put|patch|delete)\(/g)]
      .filter(match => code[match.index] !== " ").map(match => { const [method, url] = match[0].startsWith("#") ? [match[1], match[2]] : [match[2], match[1]]; return { method: method.toUpperCase(), path: `/${url.replace(/^\/+/, "")}`, line: lineAt(match.index) }; });
    // `//!` describes the file itself.
    const documentation = statedPurpose(content.replace(/^([ \t]*\/\/)!/gm, "$1 "), /^\s*\/\/!/.test(content) ? undefined : symbols[0]?.line, /^\s*(?:\/\/|\/?\*)/, /^\s*#\[/);
    return withFingerprints({ flow: readRustFlow(content), imports, symbols, reexports: [], routes, ...(documentation ? { documentation } : {}) }, content, STYLE);
  },
  prepare({ paths, configFiles }) {
    // The last of the same name counts, so the one nearest to the top comes last. The others are usually copies for tests.
    const crates = new Map(configFiles.filter(file => path.posix.basename(file.path) === "Cargo.toml").sort((a, b) => depthOf(b.path) - depthOf(a.path)).flatMap(file => {
      const name = /^\[package\][ \t]*(?:#.*)?$(?:\r?\n(?!\[).*)*?\r?\nname[ \t]*=[ \t]*"([^"\n]+)"/m.exec(file.content)?.[1];
      return name ? [[name.replace(/-/g, "_"), path.posix.join(path.posix.dirname(file.path), "src")] as const] : [];
    }));
    const isRoot = (file: string) => /^(?:mod|lib|main)\.rs$/.test(path.posix.basename(file));
    /** The folder that holds the modules inside this file's module. */
    const inside = (file: string) => isRoot(file) ? path.posix.dirname(file) : file.replace(/\.rs$/, "");
    const rootOf = (file: string) => { for (let folder = path.posix.dirname(file); ; folder = path.posix.dirname(folder)) { if (["lib.rs", "main.rs"].some(name => paths.has(path.posix.join(folder, name)))) return folder; if (folder === "." || folder === "/") return path.posix.dirname(file); } };
    const known = new Map<string, string | undefined>();
    const moduleAt = (folder: string) => { if (!known.has(folder)) known.set(folder, [`${folder}.rs`, path.posix.join(folder, "mod.rs"), path.posix.join(folder, "lib.rs"), path.posix.join(folder, "main.rs")].find(item => paths.has(item))); return known.get(folder); };
    /** The deepest module on the way is the file that defines the rest of the name. */
    const find = (base: string, segments: string[], whole = false) => {
      for (let count = segments.length; count > 0; count -= 1) { const file = moduleAt(path.posix.join(base, ...segments.slice(0, count))); if (file) return file; if (whole) return undefined; }
      return moduleAt(base);
    };
    return (importer, { specifier, names }) => {
      if (names?.[0] === "path") { const file = path.posix.join(path.posix.dirname(importer), specifier); return paths.has(file) ? [{ file }] : []; }
      const segments = specifier.split("::").filter(part => part && part !== "*"), first = segments.shift();
      const answer = (file: string | undefined) => file ? [{ file }] : [];
      if (!first) return "skip";
      if (first === "crate") return answer(find(rootOf(importer), segments));
      if (first === "self") {
        const file = find(inside(importer), segments, names?.[0] === "mod");
        if (file || !names) return answer(file ?? importer);
        // Declared inside a module that is written in this file, so its folder is further down.
        const folder = inside(importer), deeper = [...paths].filter(item => (folder === "." || item.startsWith(`${folder}/`)) && (item.endsWith(`/${segments[0]}.rs`) || item.endsWith(`/${segments[0]}/mod.rs`)));
        return answer(deeper.length === 1 ? deeper[0] : undefined);
      }
      if (first === "super") {
        let base = path.posix.dirname(inside(importer));
        while (segments[0] === "super") { segments.shift(); base = path.posix.dirname(base); }
        return answer(find(base, segments));
      }
      if (/^(?:std|core|alloc)$/.test(first)) return [{ external: "crate:std", title: "std", summary: "Rust standard library." }];
      const crate = crates.get(first);
      if (crate !== undefined) return answer(find(crate, segments));
      if (moduleAt(path.posix.join(inside(importer), first))) return answer(find(inside(importer), [first, ...segments]));
      return [{ external: `crate:${first}`, title: first, summary: "External Rust crate." }];
    };
  }
};
