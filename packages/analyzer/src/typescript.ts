import * as path from "node:path";
import { builtinModules } from "node:module";
import ts from "typescript";
import { tablesInQuery } from "./sql.js";
import { readFlow } from "./uses.js";
import { depthOf, digest, purposeSentence, type DataAccessReference, type RequestReference, type ImportReference, type LanguageAdapter, type RouteReference, type SourceFacts, type SourceInput, type SymbolReference } from "./facts.js";

interface PathAliasConfig {
  directory: string;
  /** Set only when the project states it; plain imports then resolve from here too. */
  baseUrl?: string;
  pathsFrom: string;
  paths: Record<string, string[]>;
}

function scriptKind(fileName: string): ts.ScriptKind {
  if (fileName.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (fileName.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (/\.(?:mjs|cjs|js)$/.test(fileName)) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function moduleDocumentation(content: string): SourceFacts["documentation"] {
  const start = /^(?:#![^\n]*\n)?\s*/.exec(content)![0].length;
  const ranges = ts.getLeadingCommentRanges(content, start) ?? [];
  const parts = ranges.filter((range, index) => index === 0 || range.kind === ts.SyntaxKind.SingleLineCommentTrivia);
  if (!parts.length) return undefined;
  const raw = parts.map(range => content.slice(range.pos, range.end)).join("\n");
  const text = purposeSentence(raw);
  if (!text) return undefined;
  // A block comment directly above a declaration documents that declaration, not the module.
  if (parts.length === 1 && parts[0].kind === ts.SyntaxKind.MultiLineCommentTrivia && /^[ \t]*\n?(?:export|const|let|function|class|interface|type|async)\b/.test(content.slice(parts[0].end))) return undefined;
  return {
    text,
    line: content.slice(0, parts[0].pos).split("\n").length
  };
}

/**
 * Digest of code between two offsets. The parser says where strings, templates, patterns and markup text are, so
 * comments and spacing can be removed from everything else without mistaking one for the other.
 */
function fingerprinter(source: ts.SourceFile, content: string): (from: number, to: number) => string {
  const literals: Array<{ start: number; end: number; text: string }> = [];
  const collect = (node: ts.Node): void => {
    if (ts.isStringLiteral(node)) literals.push({ start: node.getStart(source), end: node.end, text: JSON.stringify(node.text) });
    else if (ts.isLiteralExpression(node) && !ts.isNumericLiteral(node) || node.kind >= ts.SyntaxKind.TemplateHead && node.kind <= ts.SyntaxKind.TemplateTail) literals.push({ start: node.getStart(source), end: node.end, text: content.slice(node.getStart(source), node.end) });
    else if (ts.isJsxText(node)) literals.push({ start: node.pos, end: node.end, text: JSON.stringify(node.text.replace(/\s+/g, " ")) });
    ts.forEachChild(node, collect);
  };
  collect(source);
  literals.sort((a, b) => a.start - b.start);
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, " ").replace(/\s+/g, " ").replace(/ ?([^\w$ ]) ?/g, "$1").replace(/,(?=[)\]}])/g, "").trim();
  const known = new Map<string, string>();
  return (from, to) => {
    const key = `${from}:${to}`, earlier = known.get(key);
    if (earlier !== undefined) return earlier;
    let result = "", at = from, first = 0, last = literals.length;
    while (first < last) { const middle = (first + last) >> 1; if (literals[middle].start < from) first = middle + 1; else last = middle; }
    for (let index = first; index < literals.length && literals[index].start < to; index += 1) { const literal = literals[index]; if (literal.end > to) continue; result += code(content.slice(at, literal.start)) + literal.text; at = literal.end; }
    const value = digest(result + code(content.slice(at, to)));
    known.set(key, value);
    return value;
  };
}

function exportedSymbols(source: ts.SourceFile, print: (from: number, to: number) => string): SymbolReference[] {
  const symbols: SymbolReference[] = [];
  const add = (node: ts.Node, name: string | undefined) => {
    if (name) symbols.push({ name, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, fingerprint: print(node.getStart(source), node.end) });
  };
  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    if (!modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isVariableStatement(statement)) {
      statement.declarationList.declarations.forEach(item => { if (ts.isIdentifier(item.name)) add(item, item.name.text); });
    } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) {
      add(statement, statement.name?.text ?? "default");
    } else if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement)) {
      add(statement, statement.name.text);
    }
  }
  return symbols;
}

const MAX_INTERNALS = 80;
/** Top-level functions that are not exported, and the methods of every class, so that a change can be named. */
function internalFunctions(source: ts.SourceFile, print: (from: number, to: number) => string): Record<string, string> {
  const found: Array<[string, string]> = [];
  const add = (name: string, node: ts.Node) => found.push([name, print(node.getStart(source), node.end)]);
  for (const statement of source.statements) {
    const exported = ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword);
    if (ts.isClassDeclaration(statement)) {
      for (const member of statement.members) {
        const name = ts.isConstructorDeclaration(member) ? "constructor" : member.name && (ts.isIdentifier(member.name) || ts.isPrivateIdentifier(member.name)) ? member.name.text : undefined;
        if (name && (ts.isFunctionLike(member) || ts.isPropertyDeclaration(member) && member.initializer && ts.isFunctionLike(member.initializer))) add(`${statement.name?.text ?? "default"}.${name}`, member);
      }
    } else if (exported) continue;
    else if (ts.isFunctionDeclaration(statement) && statement.name) add(statement.name.text, statement);
    else if (ts.isVariableStatement(statement)) for (const item of statement.declarationList.declarations) if (ts.isIdentifier(item.name) && item.initializer && ts.isFunctionLike(item.initializer)) add(item.name.text, item);
  }
  // A prototype name such as "constructor" on a plain object would shadow the real one.
  return Object.fromEntries(found.filter(([name]) => name !== "__proto__").slice(0, MAX_INTERNALS));
}

/** Names that a piece of code speaks of, with what they belong to: `users`, `users.create`. */
function namesIn(nodes: readonly ts.Node[]): string[] {
  const found = new Set<string>(), chain = (node: ts.Node): string | undefined => ts.isIdentifier(node) ? node.text : ts.isPropertyAccessExpression(node) ? (before => before && `${before}.${node.name.text}`)(chain(node.expression)) : undefined;
  const visit = (node: ts.Node): void => {
    const name = chain(node);
    if (name) { found.add(name); if (ts.isPropertyAccessExpression(node)) visit(node.expression); return; }
    ts.forEachChild(node, child => { if (!(ts.isPropertyAccessExpression(node) && child === node.name) && !(ts.isPropertyAssignment(node) && child === node.name)) visit(child); });
  };
  nodes.forEach(visit);
  return [...found];
}
const HOOK = /^(?:app|server|fastify|hono|routes?)$|router$|app$/i;
/** Express, Fastify, Koa and Hono style registrations: router.get("/path", handler). HTTP clients pass no handler. */
function routeOf(call: ts.CallExpression): { method: string; path: string } | undefined {
  const { expression } = call;
  if (!ts.isPropertyAccessExpression(expression)) return undefined;
  // `router.route("/path").get(first).post(second)` names the path once.
  if (ts.isCallExpression(expression.expression) && /^(?:get|post|put|patch|delete|all)$/.test(expression.name.text) && call.arguments.length) {
    let at: ts.Expression = expression.expression;
    while (ts.isCallExpression(at) && ts.isPropertyAccessExpression(at.expression) && /^(?:get|post|put|patch|delete|all)$/.test(at.expression.name.text)) at = at.expression.expression;
    const path = ts.isCallExpression(at) && ts.isPropertyAccessExpression(at.expression) && at.expression.name.text === "route" && ts.isIdentifier(at.expression.expression) && HOOK.test(at.expression.expression.text) ? at.arguments[0] : undefined;
    return path && ts.isStringLiteralLike(path) && path.text.startsWith("/") ? { method: expression.name.text === "all" ? "ANY" : expression.name.text.toUpperCase(), path: path.text } : undefined;
  }
  if (!ts.isIdentifier(expression.expression)) return undefined;
  if (!/^(?:get|post|put|patch|delete|all)$/.test(expression.name.text) || !HOOK.test(expression.expression.text)) return undefined;
  const first = call.arguments[0], last = call.arguments[call.arguments.length - 1];
  if (!ts.isStringLiteralLike(first) || !first.text.startsWith("/") || ts.isObjectLiteralExpression(last) || ts.isStringLiteralLike(last)) return undefined;
  return { method: expression.name.text === "all" ? "ANY" : expression.name.text.toUpperCase(), path: first.text };
}

/** Text of a string or template, with `*` for each inserted value. */
function literalText(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  return ts.isTemplateExpression(node) ? node.head.text + node.templateSpans.map(span => `*${span.literal.text}`).join("") : undefined;
}
/** fetch("/api/x") and axios.get("/api/x"). Only paths on the same server can be matched to a route. */
function requestOf(call: ts.CallExpression): Omit<RequestReference, "line"> | undefined {
  const { expression } = call;
  const url = literalText(call.arguments[0]);
  if (!url?.startsWith("/") || url.startsWith("//")) return undefined;
  const target = url.replace(/[?#].*$/, "");
  if (ts.isPropertyAccessExpression(expression)) {
    const client = ts.isIdentifier(expression.expression) ? expression.expression.text : "";
    if (/^(?:window|globalThis)$/.test(client) && expression.name.text === "fetch") return { method: methodOption(call.arguments[1]), path: target };
    return /^(?:axios|ky|http|\$?api|apiClient|httpClient|client)$/i.test(client) && /^(?:get|post|put|patch|delete)$/.test(expression.name.text) && !routeOf(call) ? { method: expression.name.text.toUpperCase(), path: target } : undefined;
  }
  return ts.isIdentifier(expression) && /^(?:fetch|\$fetch|useSWR|axios)$/.test(expression.text) ? { method: methodOption(call.arguments[1]), path: target } : undefined;
}
/** "ANY" when the method is not written down as a plain string. */
function methodOption(options: ts.Expression | undefined): string {
  if (!options || !ts.isObjectLiteralExpression(options)) return options && !ts.isFunctionLike(options) && !ts.isIdentifier(options) ? "ANY" : "GET";
  const property = options.properties.find(item => item.name && (ts.isIdentifier(item.name) || ts.isStringLiteral(item.name)) && item.name.text === "method");
  if (!property) return options.properties.some(ts.isSpreadAssignment) ? "ANY" : "GET";
  return ts.isPropertyAssignment(property) && ts.isStringLiteralLike(property.initializer) ? property.initializer.text.toUpperCase() : "ANY";
}
/** supabase.from("posts").insert(...) and knex("posts") style builders that name the table as a string. */
function builderAccess(call: ts.CallExpression): Omit<DataAccessReference, "line"> | undefined {
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== "from" || call.arguments.length !== 1 || !ts.isStringLiteralLike(call.arguments[0])) return undefined;
  if (/^(?:Array|Buffer|Object|Readable|Observable|Uint8Array)$/.test(call.expression.expression.getText())|| /\.storage$/.test(call.expression.expression.getText())) return undefined;
  const next = ts.isPropertyAccessExpression(call.parent) ? call.parent.name.text : "";
  return { table: call.arguments[0].text.toLowerCase(), access: /^(?:insert|update|upsert|delete)$/.test(next) ? "writes" : "reads" };
}

/** The names an import, a re-export or `const { a } = require("x")` takes, as the module calls them. */
function takenBy(node: ts.ImportDeclaration | ts.ExportDeclaration | ts.CallExpression): string[] {
  if (ts.isCallExpression(node)) {
    const holder = ts.isAwaitExpression(node.parent) ? node.parent.parent : node.parent;
    if (ts.isPropertyAccessExpression(holder)) return [holder.name.text];
    if (!ts.isVariableDeclaration(holder)) return [];
    return ts.isObjectBindingPattern(holder.name) ? holder.name.elements.flatMap(item => { const name = item.propertyName ?? item.name; return !item.dotDotDotToken && ts.isIdentifier(name) ? [name.text] : []; }) : [];
  }
  if (ts.isExportDeclaration(node)) return node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements.map(item => (item.propertyName ?? item.name).text) : [];
  const clause = node.importClause, bindings = clause?.namedBindings;
  return [...(clause?.name ? [clause.name.text] : []), ...(bindings && ts.isNamedImports(bindings) ? bindings.elements.map(item => (item.propertyName ?? item.name).text) : [])];
}

function inspectSource(fileName: string, content: string): SourceFacts {
  const source = ts.createSourceFile(
    fileName,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind(fileName)
  );
  const diagnostics = (source as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] }).parseDiagnostics ?? [];
  const problem = diagnostics.length
    ? { line: source.getLineAndCharacterOfPosition(diagnostics[0].start ?? 0).line + 1, message: ts.flattenDiagnosticMessageText(diagnostics[0].messageText, " ") }
    : undefined;
  const imports: ImportReference[] = [];
  const add = (specifierNode: ts.Expression | undefined, takes: string[] = []) => {
    if (!specifierNode || !ts.isStringLiteralLike(specifierNode)) return;
    imports.push({
      ...(takes.length ? { takes } : {}),
      specifier: specifierNode.text,
      line: source.getLineAndCharacterOfPosition(specifierNode.getStart(source)).line + 1
    });
  };

  const reexports: string[] = [];
  const routes: RouteReference[] = [];
  const requests: RequestReference[] = [];
  const dataAccess: DataAccessReference[] = [];
  const lineOf = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.arguments.length) {
      const request = requestOf(node), access = builderAccess(node);
      if (request) requests.push({ ...request, line: lineOf(node) });
      if (access) dataAccess.push({ ...access, line: lineOf(node.arguments[0]) });
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) for (const access of tablesInQuery(literalText(node)!)) dataAccess.push({ ...access, line: lineOf(node) });
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) reexports.push(node.moduleSpecifier.text);
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      add(node.moduleSpecifier, takenBy(node));
    } else if (ts.isCallExpression(node) && node.arguments.length > (ts.isPropertyAccessExpression(node.expression) && ts.isCallExpression(node.expression.expression) ? 0 : 1)) {
      const route = routeOf(node);
      if (route) routes.push({ ...route, line: source.getLineAndCharacterOfPosition(node.expression.getEnd()).line + 1, names: namesIn(node.arguments) });
    } else if (ts.isCallExpression(node) && node.arguments.length === 1) {
      const argument = node.arguments[0];
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        add(argument, takenBy(node));
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === "require"
      ) {
        add(argument, takenBy(node));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const print = fingerprinter(source, content);
  return { fingerprint: print(0, content.length), imports, reexports: [...new Set(reexports)], symbols: exportedSymbols(source, print), internals: internalFunctions(source, print), flow: readFlow(source, print), documentation: moduleDocumentation(content), routes, ...(requests.length ? { requests } : {}), ...(dataAccess.length ? { dataAccess } : {}), ...(problem ? { problem } : {}) };
}

const extensions = [".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts"];

export function resolveSourcePath(base: string, knownPaths: Set<string>): string | undefined {
  // The top folder itself, as in require("..") from a folder of tests.
  if (base === "." || base === "./") base = "index";
  const candidates = [base];
  const extension = path.posix.extname(base);
  if (extension === ".js" || extension === ".mjs" || extension === ".cjs") {
    const stem = base.slice(0, -extension.length);
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  } else if (extension === ".jsx") {
    candidates.push(`${base.slice(0, -extension.length)}.tsx`);
  }
  // "./user.service" has a dot and no extension, so what follows a dot does not end the search.
  candidates.push(...extensions.map(extension => `${base}${extension}`), ...extensions.map(extension => `${base}/index${extension}`));
  return candidates.find(candidate => knownPaths.has(candidate));
}

/** Reads every config, following `extends` through relative paths and workspace packages. */
function parsePathAliasConfigs(files: SourceInput[], packages: WorkspacePackage[]): PathAliasConfig[] {
  const raw = new Map<string, { extends?: unknown; compilerOptions?: Record<string, unknown> }>();
  for (const file of files) {
    const parsed = ts.parseConfigFileTextToJson(file.path, file.content);
    if (parsed.error) throw new Error(`Could not parse ${file.path}: ${ts.flattenDiagnosticMessageText(parsed.error.messageText, "\n")}`);
    if (parsed.config && typeof parsed.config === "object") raw.set(file.path, parsed.config);
  }
  const locate = (from: string, specifier: string): string | undefined => {
    const owner = specifier.startsWith(".") ? undefined : packages.find(item => specifier === item.name || specifier.startsWith(`${item.name}/`));
    if (!specifier.startsWith(".") && !owner) return undefined;
    const base = path.posix.normalize(owner ? path.posix.join(owner.directory, specifier.slice(owner.name.length + 1)) : path.posix.join(path.posix.dirname(from), specifier));
    return [base, `${base}.json`, path.posix.join(base, "tsconfig.json")].find(item => raw.has(item));
  };
  type Options = Omit<PathAliasConfig, "directory" | "pathsFrom"> & { pathsFrom?: string };
  const options = (file: string, seen: Set<string>): Options => {
    const config = raw.get(file);
    if (!config || seen.has(file)) return { paths: {} };
    const directory = path.posix.dirname(file);
    let result: Options = { paths: {} };
    for (const parent of [config.extends].flat()) {
      const target = typeof parent === "string" ? locate(file, parent) : undefined;
      if (!target) continue;
      const inherited = options(target, new Set([...seen, file]));
      result = { baseUrl: inherited.baseUrl ?? result.baseUrl, ...(inherited.pathsFrom === undefined ? { paths: result.paths, pathsFrom: result.pathsFrom } : { paths: inherited.paths, pathsFrom: inherited.pathsFrom }) };
    }
    const own = config.compilerOptions && typeof config.compilerOptions === "object" ? config.compilerOptions : {};
    if (typeof own.baseUrl === "string") result.baseUrl = path.posix.normalize(path.posix.join(directory, own.baseUrl));
    if (own.paths && typeof own.paths === "object" && !Array.isArray(own.paths)) {
      result.paths = Object.fromEntries(Object.entries(own.paths).filter((entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every(item => typeof item === "string")));
      result.pathsFrom = directory;
    }
    return result;
  };
  return [...raw.keys()].sort().flatMap(file => {
    const { baseUrl, paths, pathsFrom } = options(file, new Set());
    const directory = path.posix.dirname(file);
    return baseUrl === undefined && !Object.keys(paths).length ? [] : [{ directory, baseUrl, paths, pathsFrom: baseUrl ?? pathsFrom ?? directory }];
  }).sort((left, right) => right.directory.length - left.directory.length);
}

function pathAliasTarget(
  importer: string,
  specifier: string,
  knownPaths: Set<string>,
  configs: PathAliasConfig[]
): string | undefined {
  const applicableConfigs = configs.filter(candidate =>
    candidate.directory === "." ||
    importer.startsWith(`${candidate.directory}/`)
  );
  for (const config of applicableConfigs) {
    const patterns = Object.keys(config.paths).sort((left, right) => {
      const leftPrefix = left.split("*", 1)[0].length;
      const rightPrefix = right.split("*", 1)[0].length;
      return rightPrefix - leftPrefix;
    });
    for (const pattern of patterns) {
      const wildcard = pattern.indexOf("*");
      let capture: string | undefined;
      if (wildcard < 0) {
        if (specifier !== pattern) continue;
        capture = "";
      } else {
        const prefix = pattern.slice(0, wildcard);
        const suffix = pattern.slice(wildcard + 1);
        if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
        const end = suffix.length ? specifier.length - suffix.length : specifier.length;
        capture = specifier.slice(prefix.length, end);
      }
      for (const target of config.paths[pattern]) {
        const substituted = wildcard < 0 ? target : target.replace("*", capture);
        const resolved = path.posix.normalize(path.posix.join(config.pathsFrom, substituted));
        if (resolved === ".." || resolved.startsWith("../") || path.posix.isAbsolute(resolved)) continue;
        const match = resolveSourcePath(resolved, knownPaths);
        if (match) return match;
      }
    }
    if (config.baseUrl !== undefined) {
      const match = resolveSourcePath(path.posix.normalize(path.posix.join(config.baseUrl, specifier)), knownPaths);
      if (match) return match;
    }
  }
  return undefined;
}

export interface WorkspacePackage { name: string; directory: string; main?: string; description?: string; path: string; line: number }

export function workspacePackages(files: SourceInput[]): WorkspacePackage[] {
  return files.flatMap(file => {
    let value: unknown;
    try { value = JSON.parse(file.content); } catch { return []; }
    if (!value || typeof value !== "object") return [];
    const { name, main, description } = value as Record<string, unknown>;
    if (typeof name !== "string" || !name) return [];
    const line = Math.max(1, file.content.split("\n").findIndex(text => text.includes('"description"')) + 1);
    return [{
      name, path: file.path, line, directory: path.posix.dirname(file.path),
      main: typeof main === "string" ? main : undefined,
      description: typeof description === "string" && description.trim() ? description.trim() : undefined
    }];
  }).sort((a, b) => b.name.length - a.name.length || depthOf(a.directory) - depthOf(b.directory));
}

/** Resolves imports of sibling workspace packages to their source rather than reporting them as external. */
function workspaceTarget(specifier: string, packages: WorkspacePackage[], knownPaths: Set<string>): string | undefined {
  const match = packages.find(item => specifier === item.name || specifier.startsWith(`${item.name}/`));
  if (!match) return undefined;
  const subpath = specifier.slice(match.name.length + 1);
  const candidates = subpath
    ? [subpath, subpath.replace(/^(?:out|dist|lib|build)\//, "src/"), `src/${subpath}`]
    : [match.main?.replace(/^\.\//, "").replace(/^(?:out|dist|lib|build)\//, "src/"), match.main, "src/index", "index"];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const resolved = path.posix.normalize(path.posix.join(match.directory, candidate));
    if (resolved.startsWith("../")) continue;
    const found = resolveSourcePath(resolved, knownPaths);
    if (found) return found;
  }
  return undefined;
}

/** Tests often import the built file. Build folders are not read, so the source it was built from stands for it. */
function builtFrom(file: string, knownPaths: Set<string>): string | undefined {
  const parts = file.split("/"), at = parts.findIndex(part => /^(?:out|dist|lib|build)$/.test(part));
  return at < 0 ? undefined : resolveSourcePath([...parts.slice(0, at), "src", ...parts.slice(at + 1)].join("/"), knownPaths);
}

function externalPackageName(specifier: string): string {
  if (specifier.startsWith("node:")) return specifier;
  if (builtinModules.includes(specifier)) return `node:${specifier}`;
  const segments = specifier.split("/");
  return specifier.startsWith("@")
    ? segments.slice(0, 2).join("/")
    : segments[0];
}


export const typescript: LanguageAdapter = {
  id: "typescript", name: "TypeScript and JavaScript", extensions, configFiles: /^(?:[tj]sconfig[\w.-]*|package)\.json$/,
  inspect: inspectSource,
  prepare({ paths, configFiles }) {
    const isManifest = (file: SourceInput) => path.posix.basename(file.path) === "package.json";
    const packages = workspacePackages(configFiles.filter(isManifest));
    const aliases = parsePathAliasConfigs(configFiles.filter(file => /^[tj]sconfig[\w.-]*\.json$/.test(path.posix.basename(file.path))), packages);
    return (importer, { specifier }) => {
      // "./" and "../" name a folder, and a path that ends in a slash matches no file.
      const beside = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier)).replace(/(?<=.)\/$/, "");
      const file = specifier.startsWith(".")
        ? resolveSourcePath(beside, paths) ?? builtFrom(beside, paths)
        : pathAliasTarget(importer, specifier, paths, aliases) ?? workspaceTarget(specifier, packages, paths);
      if (file) return [{ file }];
      if (/^(?:\.|@\/|~\/)/.test(specifier)) return [];
      const name = externalPackageName(specifier);
      return [{ external: name, title: name, summary: name.startsWith("node:") ? "Node.js runtime module." : "External package." }];
    };
  }
};

/** Next.js derives routes from file locations, so they are read from the path. */
export function fileRoute(file: string, facts: SourceFacts, nextRoots: string[]): RouteReference[] {
  const root = nextRoots.find(item => item === "." || file.startsWith(`${item}/`));
  if (root === undefined) return [];
  const local = (root === "." ? file : file.slice(root.length + 1)).replace(/^src\//, "");
  const url = (value: string) => `/${value.split("/").filter(part => part && part !== "index" && !/^\(.*\)$|^@/.test(part)).join("/")}`;
  const app = /^app\/(.*\/)?(page|route)\.[jt]sx?$/.exec(local);
  if (app?.[2] === "page") return [{ method: "PAGE", path: url(app[1] ?? ""), line: 1 }];
  if (app) return facts.symbols.filter(symbol => /^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(symbol.name)).map(symbol => ({ method: symbol.name, path: url(app[1] ?? ""), line: symbol.line }));
  const page = /^pages\/(.+)\.[jt]sx?$/.exec(local);
  if (!page || /^_|\/_/.test(page[1]) || /\.(?:test|spec)$/.test(page[1])) return [];
  return [{ method: page[1].startsWith("api/") ? "ANY" : "PAGE", path: url(page[1]), line: 1 }];
}
export const nextRoots = (configFiles: SourceInput[]): string[] => configFiles.filter(file => path.posix.basename(file.path) === "package.json").flatMap(file => {
  try { const { dependencies, devDependencies } = JSON.parse(file.content); return dependencies?.next || devDependencies?.next ? [path.posix.dirname(file.path)] : []; } catch { return []; }
}).sort((a, b) => b.length - a.length);
