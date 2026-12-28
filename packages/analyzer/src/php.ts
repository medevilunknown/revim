import * as path from "node:path";
import { lineCounter, mask, statedPurpose, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type RouteReference } from "./facts.js";

const STYLE: Masking = { line: ["//", "#"], block: ["/*", "*/"], quotes: ["'", '"'] };
const rooted = (url: string) => `/${url.replace(/^\/+/, "")}`;

function routesIn(content: string, code: string, lineAt: (offset: number) => number): RouteReference[] {
  // Laravel.
  const routes: RouteReference[] = [...content.matchAll(/\bRoute::(get|post|put|patch|delete|any)\(\s*(['"])([^'"\n]*)\2/g)].filter(match => code[match.index] === "R")
    .map(match => ({ method: match[1].toUpperCase(), path: rooted(match[3]), line: lineAt(match.index) }));
  // Symfony, as an attribute above a method. The one above a class is a prefix and stands in the first column.
  const prefix = /^#\[Route\(\s*(?:path:\s*)?(['"])([^'"\n]*)\1/m.exec(content)?.[2] ?? "";
  for (const match of content.matchAll(/^[ \t]+#\[Route\(\s*(?:path:\s*)?(['"])([^'"\n]*)\1([^\n]*)/gm)) {
    const methods = /methods:\s*(?:\[([^\]]*)\]|(['"]\w+['"]))/.exec(match[3]);
    routes.push({ method: (methods?.[1] ?? methods?.[2])?.replace(/["'\s]/g, "").replace(/,/g, "/") || "ANY", path: rooted(`${prefix}${rooted(match[2])}`.replace(/(?<=.)\/$/, "")), line: lineAt(match.index) });
  }
  return routes;
}

export const php: LanguageAdapter = {
  id: "php", name: "PHP", style: STYLE, extensions: [".php"],
  inspect(_file, content) {
    const code = mask(content, STYLE), lineAt = lineCounter(content);
    const imports: ImportReference[] = [];
    // In the first column, because `use` inside a class adds a trait.
    for (const match of code.matchAll(/^use[ \t]+(?:(?:function|const)[ \t]+)?\\?([\w\\]+)(?:\{([^}]*)\})?([^;{}]*);/gm)) {
      const line = lineAt(match.index), name = (item: string) => item.trim().replace(/^(?:function|const)\s+/, "").replace(/^\\/, "").split(/\s+as\s+/i)[0].trim();
      const names = match[2] !== undefined ? match[2].split(",").map(name).filter(Boolean).map(item => match[1] + item) : [match[1], ...match[3].split(",").slice(1).map(name).filter(Boolean)];
      for (const specifier of names) imports.push({ specifier, line });
    }
    for (const match of content.matchAll(/\b(?:require|include)(?:_once)?\b[ \t(]*(?:(?:__DIR__|dirname\(__FILE__\))[ \t]*\.[ \t]*)?(['"])([^'"\n$]+\.php)\1/g)) {
      if (code[match.index] !== " ") imports.push({ specifier: match[2].replace(/^\/+/, "").replace(/^(?!\.)/, "./"), line: lineAt(match.index) });
    }
    const types = [...code.matchAll(/^(?:(?:abstract|final|readonly)[ \t]+)*(?:class|interface|trait|enum)[ \t]+(\w+)/gm)].map(match => ({ name: match[1], line: lineAt(match.index) }));
    const functions = [...code.matchAll(/^function[ \t]+&?[ \t]*(\w+)/gm)].map(match => ({ name: match[1], line: lineAt(match.index) }));
    const documentation = statedPurpose(content, types[0]?.line, /^\s*(?:\/\/|\/?\*)/, /^#\[/);
    return withFingerprints({ imports, symbols: [...types, ...functions], reexports: [], routes: routesIn(content, code, lineAt), package: /^(?:<\?php[ \t]+)?namespace[ \t]+([\w\\]+)/m.exec(code)?.[1] ?? "", ...(documentation ? { documentation } : {}) }, content, STYLE);
  },
  prepare({ paths, facts }, own) {
    const declared = new Map<string, string>(), namespaces = new Set<string>();
    for (const file of [...(own ?? [...paths].filter(item => /\.(?:php|phtml)$/i.test(item)))].sort()) {
      const { package: name = "", symbols } = facts.get(file)!;
      if (name) namespaces.add(name);
      for (const symbol of symbols) { const full = (name ? `${name}\\${symbol.name}` : symbol.name).toLowerCase(); if (!declared.has(full)) declared.set(full, file); }
    }
    return (importer, { specifier }) => {
      if (/^\.\.?\//.test(specifier)) {
        if (/(?:^|\/)vendor\//.test(specifier)) return "skip";
        const file = [path.posix.join(path.posix.dirname(importer), specifier), path.posix.normalize(specifier)].find(item => paths.has(item));
        return file ? [{ file }] : [];
      }
      const file = declared.get(specifier.toLowerCase());
      if (file) return [{ file }];
      if (namespaces.has(specifier)) return "skip";
      const segments = specifier.split("\\");
      if (segments.length > 1 && namespaces.has(segments.slice(0, -1).join("\\"))) return [];
      return segments.length === 1 ? [{ external: "php:standard", title: "PHP standard library", summary: "Classes built into PHP." }] : [{ external: `php:${segments[0]}`, title: segments[0], summary: "External PHP library." }];
    };
  }
};
