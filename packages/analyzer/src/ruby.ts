import * as path from "node:path";
import { lineCounter, mask, statedPurpose, withFingerprints, type ImportReference, type LanguageAdapter, type Masking, type RouteReference } from "./facts.js";

const STYLE: Masking = { line: ["#"], block: ["\n=begin", "\n=end"], quotes: ["'", '"'] };
const STANDARD = new Set("abbrev base64 benchmark bigdecimal bundler cgi coverage csv date delegate digest drb English erb etc fiber fileutils find forwardable io ipaddr irb json logger matrix minitest monitor mutex_m net objspace observer open3 open-uri openssl optparse ostruct pathname pp prettyprint prime pstore psych pty racc rake rbconfig rdoc readline reline resolv rinda ripper securerandom set shellwords singleton socket stringio strscan syslog tempfile time timeout tmpdir tsort un uri weakref yaml zlib".split(" "));

export const ruby: LanguageAdapter = {
  id: "ruby", name: "Ruby", style: STYLE, extensions: [".rb"],
  inspect(_file, content) {
    const code = mask(content, STYLE), lineAt = lineCounter(content);
    const imports: ImportReference[] = [...content.matchAll(/^[ \t]*(require|require_relative|load|gem)[ \t(]+(['"])([^'"\n#]+)\2/gm)].filter(match => code[match.index + match[0].search(/\S/)] !== " ")
      .map(match => ({ specifier: match[1] === "require_relative" ? match[3].startsWith(".") ? match[3] : `./${match[3]}` : match[3], line: lineAt(match.index), ...(match[1] === "gem" ? { names: ["gem"] } : {}) }));
    const types = [...code.matchAll(/^[ \t]*(?:class|module)[ \t]+([A-Z]\w*(?:::\w+)*)/gm)].map(match => ({ name: match[1], line: lineAt(match.index) }));
    const functions = [...code.matchAll(/^def[ \t]+([a-zA-Z_]\w*[?!]?)/gm)].map(match => ({ name: match[1], line: lineAt(match.index) }));
    // Rails names what answers and Sinatra opens a block. A request in a test has neither.
    const routes: RouteReference[] = [...content.matchAll(/^[ \t]*(get|post|put|patch|delete)[ \t(]+(['"])([^'"\n]*)\2(?=[ \t]*(?:do\b|=>)|[^\n]*\bto:)/gm)].filter(match => code[match.index + match[0].search(/\S/)] !== " ")
      .map(match => ({ method: match[1].toUpperCase(), path: `/${match[3].replace(/^\/+/, "")}`, line: lineAt(match.index) }));
    const documentation = statedPurpose(content, types[0]?.line, /^\s*#/);
    return withFingerprints({ imports, symbols: [...types, ...functions], reexports: [], routes, ...(documentation ? { documentation } : {}) }, content, STYLE);
  },
  prepare: ({ paths }) => {
    // `require` searches the load path, which normally holds each `lib` folder.
    const libraries = new Map<string, string[]>();
    for (const file of [...paths].sort()) { const name = /(?:^|\/)lib\/(.+)\.rb$/.exec(file)?.[1]; if (name) libraries.set(name, [...(libraries.get(name) ?? []), file]); }
    return (importer, { specifier, names }) => {
      const name = specifier.replace(/\.rb$/, "");
      if (/^\.\.?\//.test(name)) { const file = `${path.posix.join(path.posix.dirname(importer), name)}.rb`; return paths.has(file) ? [{ file }] : []; }
      // A Gemfile names what comes from outside.
      const found = names ? [] : libraries.get(name) ?? [], own = found.find(file => importer.startsWith(file.slice(0, file.length - name.length - "lib/.rb".length))) ?? (found.length === 1 ? found[0] : undefined);
      if (own) return [{ file: own }];
      if (found.length) return [];
      // Other projects put a folder above the file on the load path. One word alone is more likely a library.
      if (!names && name.includes("/")) for (let folder = path.posix.dirname(importer); ; folder = path.posix.dirname(folder)) { const file = path.posix.join(folder, `${name}.rb`); if (paths.has(file)) return [{ file }]; if (folder === ".") break; }
      const gem = name.split("/")[0];
      return [{ external: `gem:${gem}`, title: gem, summary: STANDARD.has(gem) ? "Ruby standard library." : "External Ruby gem." }];
    };
  }
};
