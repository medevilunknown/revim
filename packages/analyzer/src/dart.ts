import { readDartFlow } from "./dartflow.js";
import * as path from "node:path";
import { lineCounter, mask, purposeSentence, tableCalls, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type RouteReference } from "./facts.js";
import { isGeneratedName } from "./languages.js";

const STYLE: Masking = { line: ["//"], block: ["/*", "*/"], quotes: ["'", '"'], triple: ["'''", '"""'] };
const TYPE = /^(?:(?:abstract|base|final|interface|sealed|mixin)[ \t]+)*(?:class|mixin|enum|extension[ \t]+type|extension|typedef)[ \t]+(?!on\b|class\b|type\b)([A-Za-z]\w*)/gm;
const FUNCTION = /^(?!(?:return|if|for|while|switch|else|assert|await|throw|import|export|part)\b)(?:[\w<>?,.]+[ \t]+)+(?!(?:get|set|operator)\b)([A-Za-z]\w*)[ \t]*(?:<[^>\n]*>)?\(/gm;
const VALUE = /^(?:final|const)[ \t]+(?:[\w<>?,. ]+[ \t]+)?([A-Za-z]\w*)[ \t]*=/gm;

function routesIn(content: string, code: string, lineAt: (offset: number) => number): RouteReference[] {
  const routes: RouteReference[] = [];
  // go_router. The path is among the first arguments, before any nested route.
  for (const match of code.matchAll(/\bGoRoute\s*\(/g)) {
    const start = match.index + match[0].length, nested = code.indexOf("GoRoute", start);
    const text = content.slice(start, Math.min(start + 600, nested < 0 ? content.length : nested));
    const found = /\bpath\s*:\s*(['"])([^'"\n$]*)\1/.exec(text);
    if (found) routes.push({ method: "PAGE", path: found[2] || "/", line: lineAt(start + found.index) });
  }
  // MaterialApp(routes: { "/settings": (context) => … }).
  for (const match of content.matchAll(/(['"])(\/[\w/:-]*)\1\s*:\s*\(\s*\w+\s*\)\s*(?:=>|\{)/g)) routes.push({ method: "PAGE", path: match[2], line: lineAt(match.index) });
  return routes;
}

/** Dart and Flutter declarations and typed uses, with routes and data access. */
export const dart: LanguageAdapter = {
  id: "dart", name: "Dart", style: STYLE, extensions: [".dart"], configFiles: /^pubspec\.yaml$/,
  inspect(_file, content) {
    const code = mask(content, STYLE), lineAt = lineCounter(content);
    const imports: ImportReference[] = [], reexports: string[] = [];
    for (const match of code.matchAll(/^(import|export|part)\b(?![ \t]+of\b)[^;]*;/gm)) {
      // A conditional import names one file for each platform.
      for (const name of content.slice(match.index, match.index + match[0].length).matchAll(/(['"])([^'"\n]+)\1/g)) {
        imports.push({ specifier: name[2], line: lineAt(match.index + name.index) });
        if (match[1] === "export") reexports.push(name[2]);
      }
    }
    const types = [...code.matchAll(TYPE)].map(match => ({ name: match[1], line: lineAt(match.index), offset: match.index }));
    const others = [...code.matchAll(FUNCTION), ...code.matchAll(VALUE)].map(match => ({ name: match[1], line: lineAt(match.index) })).sort((a, b) => a.line - b.line);
    const comment = /^\s*((?:\/\/\/?[^\n]*\n)+)/.exec(content) ?? (types[0] && /((?:^\/\/\/[^\n]*\n)+)(?:@[^\n]*\n)*$/m.exec(content.slice(0, types[0].offset)));
    const text = comment && purposeSentence(comment[1]);
    const names = new Map([...content.matchAll(/\bconst\s+(?:String\s+)?(\w+)\s*=\s*(['"])([\w.]+)\2/g)].map(match => [match[1], match[3]]));
    const dataAccess = tableCalls(content, code, lineAt, names), routes = routesIn(content, code, lineAt);
    return withFingerprints({
      flow: readDartFlow(content), imports, reexports, symbols: [...types.map(({ name, line }) => ({ name, line })), ...others], routes, ...(dataAccess.length ? { dataAccess } : {}),
      ...(text ? { documentation: { text, line: lineAt(comment!.index + comment![0].search(/\S/)) } } : {})
    }, content, STYLE);
  },
  prepare({ paths, configFiles }) {
    const packages = configFiles.filter(file => path.posix.basename(file.path) === "pubspec.yaml").flatMap(file => {
      const name = /^name:\s*['"]?(\w+)/m.exec(file.content)?.[1];
      return name ? [{ name, directory: path.posix.dirname(file.path) }] : [];
    });
    const holds = (directory: string, file: string) => directory === "." || file.startsWith(`${directory}/`);
    return (importer, { specifier }) => {
      if (specifier.startsWith("dart:")) return [{ external: specifier, title: specifier, summary: "Dart platform library." }];
      const match = /^package:(\w+)\/(.+)$/.exec(specifier);
      let candidates: string[];
      if (match) {
        // A copy of a project keeps its name, so the package around the importing file comes first.
        const own = packages.filter(item => item.name === match[1]).sort((a, b) => Number(holds(b.directory, importer)) - Number(holds(a.directory, importer)) || b.directory.length - a.directory.length);
        if (!own.length) return [{ external: `pub:${match[1]}`, title: match[1], summary: "Dart or Flutter package." }];
        candidates = (holds(own[0].directory, importer) ? own.slice(0, 1) : own).map(item => path.posix.join(item.directory, "lib", match[2]));
      } else candidates = [path.posix.join(path.posix.dirname(importer), specifier)];
      const file = candidates.find(item => paths.has(item));
      return file ? [{ file }] : isGeneratedName(specifier) ? "skip" : [];
    };
  }
};
