// Languages described as data. One engine reads them all, so a language needs a description and not a program.
import * as path from "node:path";
import { lineCounter, mask, purposeSentence, withFingerprints, type DataAccessReference, type ImportReference, type ImportTarget, type LanguageAdapter, type Masking, type Project, type RouteReference, type SourceFacts, type SymbolReference } from "./facts.js";
import { isGeneratedName } from "./languages.js";
import type { NotebookCell } from "./notebook.js";
import { tablesInQuery } from "./sql.js";

/**
 * A pattern for the start of a line. Text is a template such as `(pub|async)* fn {name}`, which is all that a project's own
 * pack may use: it becomes an expression that cannot run away on hostile input. Built-in packs may use expressions.
 */
export type Rule = string | RegExp;
/** How an import finds its file. */
export type Resolution =
  /** The import names a file: next to the importer, above it, or in one of `roots`. */
  | { by: "path"; extensions?: string[]; roots?: string[]; missing?: "external" | "report" | "ignore"; /** Start of a partial's file name, as in `_buttons.scss`. */ prefix?: string }
  /** The import names a module whose parts are folders. */
  | { by: "module"; separator: string; extensions: string[]; missing?: "external" | "ignore" }
  /** The import names something a file declares, wherever that file is. */
  | { by: "declared"; separator: string; missing?: "external" | "ignore" }
  /** The import names a library. Files of the project are not looked for. */
  | { by: "library" };
export interface ImportRule { match: Rule; resolve: Resolution; /** The language keeps this import in a comment. */ comment?: true }
export interface About { paradigms?: string[]; memory?: string; concurrency?: string; runs?: string }
export interface LanguagePack {
  id: string;
  name: string;
  /** File names, with `*` for any part of a name. A slash ties the name to a folder. */
  files: string[];
  /** "format" is a language for data, layout or settings. It is limited separately, so it never pushes code off the map. */
  type?: "code" | "format";
  /** Tells languages apart that share a file ending. */
  detect?: RegExp;
  comments?: { line?: string[]; block?: [string, string] };
  quotes?: string[];
  tripleQuotes?: string[];
  ignoreCase?: boolean;
  symbols?: Rule[];
  /** The package or namespace that the file says it belongs to. */
  package?: Rule;
  imports?: ImportRule[];
  routes?: Array<{ match: RegExp; page?: boolean }>;
  /** What makes this language different, found by its keywords. */
  concepts?: Record<string, Rule>;
  /** Languages whose files can be imported as if they were this one's. */
  family?: string[];
  /** Project files, other than source, that the resolver needs. */
  configFiles?: RegExp;
  /** Written by the project, so nothing in it is trusted. */
  untrusted?: boolean;
  /** Programs in this language often hold SQL as text, which names the tables they use. */
  queries?: boolean;
  /** Libraries that come with the language and are shown as one part. */
  standard?: RegExp;
  about?: About;
  /** Said about a file with no connections, when files of this language use each other without an import. */
  implicit?: string;
  /** What this reader does not do. */
  limits?: string;
  /** Replaces the text before it is read, keeping every line where it was. */
  extract?: (content: string) => string;
  /** Parts of the file that people work with one by one. */
  cells?: (content: string) => NotebookCell[];
  /** True for text that is not a complete file of this kind, as while it is being written. */
  broken?: (content: string) => boolean;
  /** A program that reads definitions, imports and routes better than patterns can. The description adds file names and concepts. */
  reader?: LanguageAdapter;
  /** Another reader for the text. */
  readAs?: LanguageAdapter;
  resolver?: (project: Project, own: Set<string>) => ReturnType<LanguageAdapter["prepare"]>;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const HOLES: Record<string, string> = {
  name: String.raw`(?<name>[\p{L}_$][\p{L}\p{N}_$]*)`,
  module: String.raw`(?<name>[\p{L}\p{N}_$]+(?:(?:::|[.:/\\-])[\p{L}\p{N}_$*]+)*)`,
  path: String.raw`["'<](?<name>[^"'<>\n]+)["'>]`,
  word: String.raw`[\p{L}\p{N}_$]+`
};
/**
 * Turns a template into an expression. What follows a captured part can never be mistaken for more of it, and the number of
 * optional parts is small, so the time to match grows with the length of a line and nothing worse.
 */
export function compileTemplate(template: string, capture = true): string {
  if (template.length > 200) throw new Error("A pattern may have at most 200 characters");
  const parts = template.trim().match(/\{[^}]*\}|\([^()]*\)[*?]?|\s+|[^\s{}()]+|[{}()]/g) ?? [];
  const wordy = (part: string, end: "first" | "last") => { const text = part.startsWith("(") ? part.replace(/^\(|\)[*?]?$/g, "") : part; return /^\{.+\}$/.test(part) || /[\p{L}\p{N}_$]/u.test(end === "first" ? text[0] ?? "" : text.at(-1) ?? ""); };
  let result = "", captured = 0, words = 0, optional = 0, repeated = 0;
  parts.forEach((part, index) => {
    const before = parts[index - 1] ?? "", after = parts[index + 1] ?? "";
    if (/^\{.*\}$/.test(before) && /^[\p{L}\p{N}_$.:/\\*{(-]/u.test(part)) throw new Error(`Put a space after ${before}`);
    if (/^\s+$/.test(part)) {
      // A part that may be absent brings its own space.
      if (!/^\(.*\)[*?]$/.test(before)) result += wordy(before, "last") && wordy(after, "first") ? "[ \\t]+" : "[ \\t]*";
    } else if (/^\{.*\}$/.test(part)) {
      const hole = Object.hasOwn(HOLES, part.slice(1, -1)) ? HOLES[part.slice(1, -1)] : undefined;
      if (!hole) throw new Error(`Unknown part ${part}. Use ${Object.keys(HOLES).map(name => `{${name}}`).join(", ")}`);
      if (part === "{word}" ? ++words > 3 : ++captured > 1) throw new Error("A pattern holds one {name}, {module} or {path}, and at most three {word}");
      result += hole;
    } else if (/^\(.+\)[*?]?$/.test(part)) {
      const choices = [...new Set(part.replace(/^\(|\)[*?]?$/g, "").split("|").map(item => item.trim()))];
      if (choices.some(choice => !/^\S+$/.test(choice))) throw new Error(`Each choice in ${part} must be one word`);
      if (part.endsWith("*") && ++repeated > 1 || !part.endsWith(")") && ++optional > 4) throw new Error("A pattern may have one (…)* and at most four optional parts");
      const body = choices.map(escape).join("|");
      result += part.endsWith(")") ? `(?:${body})` : `(?:(?:${body})[ \\t]+)${part.at(-1)}`;
    } else if (/^[{}()]$/.test(part)) throw new Error("Leave out a single bracket");
    else result += escape(part);
  });
  if (capture && !captured) throw new Error("A pattern needs {name}, {module} or {path}");
  return `^[ \\t]*${result}${/[\p{L}\p{N}_]$/u.test(template.trim()) ? "(?![\\p{L}\\p{N}_])" : ""}`;
}
const compile = (rule: Rule, ignoreCase = false, capture = true): RegExp => typeof rule === "string" ? new RegExp(compileTemplate(rule, capture), `gmu${ignoreCase ? "i" : ""}`)
  : new RegExp(rule.source, [...new Set(`gm${rule.flags}${ignoreCase ? "i" : ""}`)].join(""));

/** `*` stands for any part of one name, `**` for any folders. */
export const filePattern = (pattern: string): RegExp => new RegExp(`(?:^|/)${pattern.split(/(\*\*\/|\*)/).map(part => part === "**/" ? "(?:[^/]+/)*" : part === "*" ? "[^/]*" : escape(part)).join("")}$`, "i");

const near = (importer: string, candidates: string[]): string | undefined => {
  if (candidates.length < 2) return candidates[0];
  const own = importer.split("/"), shared = (file: string) => { const parts = file.split("/"); let same = 0; while (same < parts.length && parts[same] === own[same]) same += 1; return same; };
  const ranked = candidates.map(file => ({ file, same: shared(file) })).sort((a, b) => b.same - a.same);
  // Two files that fit equally well mean Revim does not know which one is meant.
  return ranked[0].same > ranked[1].same ? ranked[0].file : undefined;
};
/** Files by the end of their path, so that a search does not walk the whole project for each import. */
function byEnding(paths: Set<string>): (ending: string) => string[] {
  const names = new Map<string, string[]>();
  for (const file of paths) { const name = path.posix.basename(file).toLowerCase(); const known = names.get(name); if (known) known.push(file); else names.set(name, [file]); }
  // Some languages write a module's name in another case than its file.
  return ending => { const wanted = ending.toLowerCase(); return (names.get(path.posix.basename(wanted)) ?? []).filter(file => { const known = file.toLowerCase(); return known === wanted || known.endsWith(`/${wanted}`); }); };
}
/** `a.{b, c as d}` names a.b and a.c, at any depth. */
export function expandBraces(text: string, depth = 0): string[] {
  const open = text.indexOf("{");
  if (open < 0 || depth > 5) return [text.trim().split(/\s+(?:as|=>)\s+/)[0]].filter(Boolean);
  const before = text.slice(0, open).trim(), items: string[] = [];
  let level = 0, from = open + 1;
  for (let at = open; at < text.length; at += 1) {
    if (text[at] === "{") level += 1;
    else if (text[at] === "}") level -= 1;
    if (level === 0 || level === 1 && text[at] === ",") { items.push(text.slice(from, at)); from = at + 1; if (!level) break; }
  }
  return items.filter(item => item.trim()).slice(0, 100).flatMap(item => expandBraces(before + item.trim(), depth + 1));
}

export function resolverFor(rule: Resolution, pack: Pick<LanguagePack, "id" | "name" | "standard" | "ignoreCase">, project: Project, own: Set<string>): ReturnType<LanguageAdapter["prepare"]> {
  const library = (specifier: string, separator: string): ImportTarget[] => {
    if (pack.standard?.test(specifier)) return [{ external: `${pack.id}:standard`, title: `${pack.name} standard library`, summary: `Comes with ${pack.name}.` }];
    const title = specifier.split(separator).map(part => part.trim()).filter(part => part && part !== "." && part !== "..")[0];
    return title ? [{ external: `${pack.id}:${title}`, title, summary: `Outside this project. Named by ${pack.name} code.` }] : [];
  };
  if (rule.by === "library") return (_importer, { specifier }) => library(specifier, /::/.test(specifier) ? "::" : /\//.test(specifier) ? "/" : ".");
  const ending = byEnding(project.paths);
  if (rule.by === "path") {
    const extensions = ["", ...(rule.extensions ?? [])];
    return (importer, { specifier }) => {
      const wanted = specifier.replace(/\\/g, "/").replace(/[?#].*$/, "");
      if (/^(?:[a-z][\w+.-]*:)?\/\/|^(?:data|mailto|tel|javascript):|^#|\*|\$\(/i.test(specifier) || !wanted) return "skip";
      if (rule.missing === "external" && pack.standard?.test(wanted)) return library(wanted, "/");
      const partial = rule.prefix ? wanted.replace(/([^/]+)$/, `${rule.prefix}$1`) : undefined;
      const candidates = extensions.flatMap(extension => partial ? [wanted + extension, partial + extension] : [wanted + extension]);
      const has = (folder: string) => { for (const candidate of candidates) { const file = path.posix.normalize(path.posix.join(folder, candidate)).replace(/^\/+/, ""); if (project.paths.has(file)) return file; } return undefined; };
      for (let folder = path.posix.dirname(importer), first = true; ; folder = path.posix.dirname(folder), first = false) {
        const found = (first || !wanted.startsWith(".") ? has(folder) : undefined) ?? (rule.roots ?? []).map(root => wanted.startsWith(".") ? undefined : has(path.posix.join(folder, root))).find(Boolean);
        if (found) return [{ file: found }];
        if (folder === "." || folder === "/") break;
      }
      const elsewhere = wanted.startsWith(".") || !rule.roots ? undefined : near(importer, [...new Set(candidates.flatMap(ending))]);
      if (elsewhere) return [{ file: elsewhere }];
      if (isGeneratedName(wanted)) return "skip";
      if (!wanted.includes("/") && pack.standard?.test(wanted)) return library(wanted, "/");
      return rule.missing === "external" && !wanted.startsWith(".") ? library(wanted, "/") : rule.missing === "ignore" ? "skip" : [];
    };
  }
  if (rule.by === "module") return (importer, { specifier }) => {
    const targets: ImportTarget[] = [];
    for (const name of specifier.split(",").map(item => item.trim().split(/\s+/)[0]).filter(Boolean)) {
      const parts = name.split(rule.separator).filter(part => part && part !== "*");
      let found: string | undefined;
      // The last names may be things inside the module.
      for (let length = parts.length; length > 0 && length >= parts.length - 2 && !found; length -= 1) {
        const base = parts.slice(0, length).join("/");
        found = near(importer, [...new Set(rule.extensions.flatMap(extension => ending(base + extension)))].filter(file => own.has(file) && file !== importer));
      }
      if (found) targets.push({ file: found });
      else if (rule.missing !== "ignore") targets.push(...library(name, rule.separator));
    }
    return targets.length ? targets : "skip";
  };
  const fold = (name: string) => pack.ignoreCase ? name.toLowerCase() : name;
  const declared = new Map<string, Set<string>>(), members = new Map<string, Array<{ name: string; file: string }>>();
  const declare = (key: string, file: string) => { const known = declared.get(fold(key)); if (known) known.add(file); else declared.set(fold(key), new Set([file])); };
  for (const file of own) {
    const { package: owner, symbols } = project.facts.get(file)!;
    if (owner) { const known = members.get(fold(owner)) ?? []; known.push({ name: "", file }, ...symbols.map(({ name }) => ({ name, file }))); members.set(fold(owner), known); }
    for (const { name } of symbols) declare(owner ? `${owner}${rule.separator}${name}` : name, file);
  }
  return (importer, { specifier }) => {
    const targets: ImportTarget[] = [], uses = project.facts.get(importer)?.uses;
    for (const written of expandBraces(specifier).flatMap(item => item.split(","))) {
      const wanted = written.trim().replace(/^[\\.:]+/, "").replace(/(?:::|[.\\])[*_]$/, ""), files = new Set<string>();
      if (!wanted) continue;
      const inside = members.get(fold(wanted));
      if (inside) {
        const holders = new Set(inside.map(item => item.file));
        if (holders.size === 1) files.add([...holders][0]);
        else for (const item of inside) if (item.name && uses?.has(item.name)) files.add(item.file);
      } else for (let part = wanted; part && !files.size; part = part.includes(rule.separator) ? part.slice(0, part.lastIndexOf(rule.separator)) : "") {
        const holders = [...(declared.get(fold(part)) ?? (part === wanted ? [] : new Set((members.get(fold(part)) ?? []).map(item => item.file))))];
        const found = part === wanted || declared.has(fold(part)) || holders.length === 1 ? near(importer, holders) : undefined;
        if (found) files.add(found);
        else if (holders.length) break;
      }
      if (files.size) targets.push(...[...files].map(file => ({ file })));
      else if (!inside && rule.missing !== "ignore") targets.push(...library(wanted, rule.separator));
    }
    return targets.length ? targets : "skip";
  };
}

/** The comment that opens a file, whatever marks its comments. */
function opening(content: string, pack: LanguagePack): { text: string; line: number } | undefined {
  const lines = content.split("\n"), marks = pack.comments?.line ?? [], block = pack.comments?.block;
  let at = 0;
  while (at < lines.length && (!lines[at].trim() || /^#!|^<\?php\s*$|^<!doctype/i.test(lines[at].trim()))) at += 1;
  const start = lines[at]?.trim() ?? "", from = at;
  let raw = "";
  if (block && start.startsWith(block[0])) {
    const text = lines.slice(at, at + 60).join("\n"), end = text.indexOf(block[1], text.indexOf(block[0]) + block[0].length);
    if (end > 0) raw = text.slice(text.indexOf(block[0]) + block[0].length, end).replace(/^[*!\s]+/, "");
  } else {
    const mark = marks.find(item => start.startsWith(item));
    if (mark) for (; at < lines.length && lines[at].trim().startsWith(mark); at += 1) raw += `${lines[at].trim().slice(mark.length).replace(new RegExp(`^[${escape(mark[0])}!|\\s]+`), "")}\n`;
  }
  const text = raw && !/^[-=*#\s]*$/.test(raw) && purposeSentence(raw.replace(/^[-=*#~ ]{4,}$/gm, ""));
  return text ? { text, line: from + 1 } : undefined;
}

/** Tables named by SQL that is written as text inside other code. */
export function queriesIn(content: string, style: Masking): DataAccessReference[] {
  if (!/["'`]\s*(?:with|select|insert|update|delete|merge|replace)\s/i.test(content)) return [];
  const lineAt = lineCounter(content);
  return [...mask(content, { ...style, quotes: [], triple: undefined }).matchAll(/(["'`]{3}|["'`])\s*((?:with|select|insert|update|delete|merge|replace)\s[^"`]{4,2000}?)\1/gi)].flatMap(match => tablesInQuery(match[2]).map(access => ({ ...access, line: lineAt(match.index) })));
}

const MAX_FACTS = 2000;
export function adapterFor(pack: LanguagePack): LanguageAdapter {
  const style = { line: pack.comments?.line ?? [], ...(pack.comments?.block ? { block: pack.comments.block } : {}), quotes: pack.quotes ?? ['"', "'"], ...(pack.tripleQuotes ? { triple: pack.tripleQuotes } : {}) };
  const symbols = (pack.symbols ?? []).map(rule => compile(rule, pack.ignoreCase)), imports = (pack.imports ?? []).map(rule => compile(rule.match, pack.ignoreCase));
  const concepts = Object.entries(pack.concepts ?? {}).map(([name, rule]) => ({ name, pattern: compile(rule, pack.ignoreCase, false) })), owner = pack.package && compile(pack.package, pack.ignoreCase);
  const needsUses = pack.imports?.some(rule => rule.resolve.by === "declared");
  // Only the start of a match has to be code: the name of an included file is itself inside quotes.
  const find = (pattern: RegExp, content: string, code: string, comment = false) => {
    const found: Array<{ name: string; index: number; groups: Record<string, string | undefined> }> = [];
    for (const match of content.matchAll(pattern)) {
      const index = match.index + Math.max(0, match[0].search(/\S/));
      if (!comment && !/\S/.test(code[index] ?? " ")) continue;
      found.push({ name: (match.groups?.name ?? match[1] ?? "").trim(), index, groups: match.groups ?? {} });
      if (found.length >= MAX_FACTS) break;
    }
    return found;
  };
  const conceptsIn = (content: string, code: string, lineAt: (offset: number) => number) => concepts.flatMap(({ name, pattern }) => { const [first] = find(pattern, content, code); return first ? [{ name, line: lineAt(first.index) }] : []; });
  return {
    id: pack.id, name: pack.name, extensions: [], pack, style, ...(pack.configFiles ? { configFiles: pack.configFiles } : {}),
    inspect(file, original) {
      const whole = pack.extract ? pack.extract(original) : original;
      const content = pack.untrusted ? whole.replace(/^.{500,}$/gm, line => " ".repeat(line.length)) : whole;
      if (pack.readAs) {
        const facts = pack.readAs.inspect(file, content), cells = pack.cells?.(original);
        return { ...facts, ...(cells?.length ? { cells } : {}), ...(pack.broken?.(original) ? { problem: { line: 1, message: `This is not a complete ${pack.name.replace(/s$/, "")} file` } } : {}) };
      }
      const code = mask(content, style), lineAt = lineCounter(content);
      if (pack.reader) {
        const read = pack.reader.inspect(file, content), queries = pack.queries ? queriesIn(content, style) : [], noted = conceptsIn(content, code, lineAt);
        return { ...read, ...(queries.length ? { dataAccess: [...(read.dataAccess ?? []), ...queries] } : {}), ...(noted.length ? { concepts: noted } : {}) };
      }
      const seen = new Set<string>(), definitions: SymbolReference[] = [];
      for (const item of symbols.flatMap(pattern => find(pattern, content, code)).sort((a, b) => a.index - b.index)) if (item.name && !seen.has(item.name)) { seen.add(item.name); definitions.push({ name: item.name, line: lineAt(item.index) }); }
      const references: ImportReference[] = imports.flatMap((pattern, rule) => find(pattern, content, code, pack.imports![rule].comment).filter(item => item.name).map(item => ({ specifier: item.name.replace(/\s+/g, " "), line: lineAt(item.index), rule }))).sort((a, b) => a.line - b.line);
      const routes: RouteReference[] = (pack.routes ?? []).flatMap(({ match, page }) => find(compile(match), content, code).filter(item => item.groups.path).map(item => ({ method: page ? "PAGE" : (item.groups.method ?? "ANY").toUpperCase(), path: `/${item.groups.path!.replace(/^\//, "")}`, line: lineAt(item.index) })));
      const found = conceptsIn(content, code, lineAt);
      const dataAccess = pack.queries ? queriesIn(content, style) : [];
      const documentation = opening(content, pack);
      const facts: SourceFacts = {
        imports: references, symbols: definitions, reexports: [], ...(routes.length ? { routes } : {}), ...(dataAccess.length ? { dataAccess } : {}), ...(found.length ? { concepts: found } : {}), ...(documentation ? { documentation } : {}),
        ...(owner ? { package: find(owner, content, code)[0]?.name ?? "" } : {}), ...(needsUses ? { uses: new Set(code.match(/\b\p{Lu}[\p{L}\p{N}_]*\b/gu) ?? []) } : {})
      };
      return withFingerprints(facts, content, style);
    },
    prepare(project, own = new Set()) {
      if (pack.resolver) return pack.resolver(project, own);
      if (pack.reader) return pack.reader.prepare(project, own);
      if (pack.readAs) return pack.readAs.prepare(project, own);
      const rules = (pack.imports ?? []).map(rule => resolverFor(rule.resolve, pack, project, own));
      return (importer, reference) => rules[reference.rule ?? 0]?.(importer, reference) ?? [];
    }
  };
}

const text = (value: unknown, limit: number): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= limit;
const texts = (value: unknown, count: number, limit: number): value is string[] => Array.isArray(value) && value.length <= count && value.every(item => text(item, limit));
const FIELDS = new Set(["$schema", "id", "name", "files", "type", "comments", "quotes", "tripleQuotes", "ignoreCase", "symbols", "package", "imports", "concepts", "about", "implicit", "limits"]);
/** Checks a pack written by someone else. It is data: it cannot hold code, expressions or paths outside the project. */
export function readPack(json: string): LanguagePack {
  if (json.length > 64 * 1024) throw new Error("A language pack may have at most 64 KB");
  const value = JSON.parse(json) as Record<string, unknown>;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("A language pack is a JSON object");
  const check = (ok: unknown, message: string) => { if (!ok) throw new Error(message); };
  for (const field of Object.keys(value)) check(FIELDS.has(field), `Unknown field "${field}"`);
  check(text(value.id, 40) && /^[a-z][a-z0-9-]*$/.test(value.id), "id needs small letters, digits and dashes");
  check(text(value.name, 60), "name is missing");
  check(texts(value.files, 30, 80) && value.files.length && value.files.every(item => /^[\w.*+/ -]+$/.test(item) && /[\w]/.test(item) && !item.split("/").includes("..") && !item.startsWith("/")), "files must list names such as *.foo");
  check(value.type === undefined || value.type === "code" || value.type === "format", 'type must be "code" or "format"');
  const comments = (value.comments ?? {}) as Record<string, unknown>;
  check(typeof comments === "object" && (comments.line === undefined || texts(comments.line, 5, 10)) && (comments.block === undefined || texts(comments.block, 2, 10) && comments.block.length === 2), "comments needs line marks and a start and end for blocks");
  for (const field of ["quotes", "tripleQuotes"] as const) check(value[field] === undefined || texts(value[field], 5, 5), `${field} must be a list of marks`);
  check(value.ignoreCase === undefined || typeof value.ignoreCase === "boolean", "ignoreCase must be true or false");
  for (const field of ["implicit", "limits"] as const) check(value[field] === undefined || text(value[field], 400), `${field} must be a short text`);
  check(value.symbols === undefined || texts(value.symbols, 40, 200), "symbols must be a list of patterns");
  check(value.package === undefined || text(value.package, 200), "package must be a pattern");
  const imports = (value.imports ?? []) as Array<{ match?: unknown; resolve?: Record<string, unknown> }>;
  check(Array.isArray(imports) && imports.length <= 20, "imports must be a list");
  for (const rule of imports) {
    const how = rule?.resolve;
    check(text(rule?.match, 200) && how && typeof how === "object" && ["path", "module", "declared", "library"].includes(String(how.by)), "Each import needs match, and resolve with by: path, module, declared or library");
    check(how!.extensions === undefined || texts(how!.extensions, 10, 20), "extensions must be a list");
    check(how!.roots === undefined || texts(how!.roots, 10, 60) && how!.roots.every(root => !root.startsWith("/") && !root.split("/").includes("..")), "roots must be folders inside the project");
    check(how!.missing === undefined || ["external", "report", "ignore"].includes(String(how!.missing)), "missing must be external, report or ignore");
    if (how!.by === "module" || how!.by === "declared") check(text(how!.separator, 3), "separator is missing");
    if (how!.by === "module") check(Array.isArray(how!.extensions), "extensions is missing");
  }
  const concepts = value.concepts ?? {};
  check(typeof concepts === "object" && !Array.isArray(concepts) && Object.entries(concepts as object).length <= 20 && Object.entries(concepts as object).every(([name, rule]) => text(name, 40) && text(rule, 200)), "concepts must name a pattern each");
  const about = (value.about ?? {}) as Record<string, unknown>;
  check(typeof about === "object" && (about.paradigms === undefined || texts(about.paradigms, 12, 40)) && ["memory", "concurrency", "runs"].every(field => about[field] === undefined || text(about[field], 200)), "about needs short texts");
  const pack = value as unknown as LanguagePack;
  for (const rule of [...(pack.symbols ?? []), ...(pack.package ? [pack.package] : []), ...(pack.imports ?? []).map(item => item.match)]) compile(rule);
  for (const rule of Object.values(pack.concepts ?? {})) compile(rule, false, false);
  return { ...pack, untrusted: true };
}
