import * as path from "node:path";
import { OWN_TESTS, UNCONNECTED, type RevimClaim, type RevimEvidence, type RevimRelationship } from "@revim/core";
import { TOO_DEEP, digest, normalizeSourcePath, unlessTooDeep, type GeneratedDocument, type LanguageAdapter, type Project, type RevimNode, type RouteReference, type SourceFacts, type SourceInput } from "./facts.js";
import { coverageOf, isCodeImport, standsAlone } from "./coverage.js";
import { addCells } from "./cells.js";
import { addFeatureHierarchy, displayName, fileRole } from "./hierarchy.js";
import { languageSet as makeSet, isGeneratedCode, type LanguageSet } from "./languages.js";
import { fileRoute, nextRoots, workspacePackages } from "./typescript.js";
import { addPurpose, addStarts } from "./starts.js";
import { UseGraph } from "./uses.js";
import type { Asked } from "./outlets.js";

const DEFAULT_SET = makeSet();
/** Facts by path. Pass the same cache again and only files whose text changed are read again. */
export type AnalysisCache = Map<string, { content: string; facts: SourceFacts; version?: string }>;
export interface AnalysisProblem { path: string; line: number; message: string; usedEarlierVersion: boolean }
export interface AnalysisOptions {
  cache?: AnalysisCache;
  /** Receives one entry for each file with a syntax error. */
  problems?: AnalysisProblem[];
  /** Paths of code in languages Revim cannot read, so that the map can say what it lacks. */
  unread?: string[];
  /** Set by a caller that stopped at this many source files, so that the map says it is cut off. */
  limit?: number;
  /** The languages of this project, when it describes some of its own. */
  languages?: LanguageSet;
  /** Receives what uses what, for a caller that wants to follow one definition. */
  uses?: (graph: UseGraph) => void;
}

/** Keeps large modules from flooding the document; the inspector links to the file for the rest. */
const MAX_SYMBOLS = 40;
const MAX_ROUTES = 12;
/** Places shown for one link between two files. */
const MAX_USE_SITES = 6;
const MAX_COLUMNS = 12;
/** Structured facts kept as tags, so that two versions of a map can be compared without reading prose. */
const MAX_FACETS = 200;
/** Express ":id", Next.js "[id]", "{id}" of ASP.NET, Laravel or Spring and an inserted value all stand for one path segment. */
const segmentsOf = (url: string) => url.split("/").filter(Boolean);
const isVariable = (segment: string) => /^:|^\[|^\{|\*/.test(segment);
export function matchesRoute(request: { method: string; path: string }, route: RouteReference): boolean {
  if (route.method === "PAGE" || route.method !== "ANY" && request.method !== "ANY" && route.method !== request.method) return false;
  const wanted = segmentsOf(request.path), offered = segmentsOf(route.path);
  const rest = offered.findIndex(segment => /^\[{1,2}\.\.\./.test(segment));
  if (rest >= 0 ? wanted.length < rest : wanted.length !== offered.length) return false;
  return offered.slice(0, rest >= 0 ? rest : undefined).every((segment, index) => segment === wanted[index] || isVariable(segment));
}
/** Rust keeps the tests of a file in that file, and Vitest can. */
const hasOwnTests = (file: string, content: string) => file.endsWith(".rs") ? /^[ \t]*#\[(?:\w+::)*test\b/m.test(content) : /\.[cm]?[jt]sx?$/.test(file) && content.includes("import.meta.vitest");
const andMore = (items: string[], limit: number) => `${items.slice(0, limit).join(", ")}${items.length > limit ? ` and ${items.length - limit} more` : ""}`;
const routeText = ({ method, path: url }: RouteReference) => `${method} ${url}`;

export function analyzeSources(projectName: string, inputs: SourceInput[], configFiles: SourceInput[] = [], options: AnalysisOptions = {}): GeneratedDocument {
  const set = options.languages ?? DEFAULT_SET, languages = new Map<string, LanguageAdapter>();
  for (const { path: file, message } of set.problems) options.problems?.push({ path: file, line: 1, message, usedEarlierVersion: false });
  const readable = inputs.map(input => ({ ...input, path: normalizeSourcePath(input.path) })).filter(source => { const language = set.of(source.path, source.content); if (language) languages.set(source.path, language); return language; });
  const sources = readable.filter(source => !isGeneratedCode(source.path, source.content))
    .sort((left, right) => left.path.localeCompare(right.path));
  const cache: AnalysisCache = options.cache ?? new Map();
  const facts = new Map<string, SourceFacts>();
  const content = new Map(sources.map(source => [source.path, source.content]));
  for (const { path: file, content } of sources) {
    const earlier = cache.get(file);
    if (earlier?.content === content && (earlier.version ?? "") === set.version && !earlier.facts.problem) { facts.set(file, earlier.facts); continue; }
    const current = unlessTooDeep(() => languages.get(file)!.inspect(file, content), (): SourceFacts => ({ fingerprint: digest(content), imports: [], reexports: [], symbols: [], problem: { line: 1, message: TOO_DEEP } }));
    const usable = current.problem && earlier && !earlier.facts.problem ? earlier.facts : current;
    // While someone is mid-edit the last complete reading is truer than half a file.
    if (current.problem) options.problems?.push({ path: file, ...current.problem, usedEarlierVersion: usable !== current });
    if (usable === current) cache.set(file, { content, facts: current, version: set.version });
    facts.set(file, usable);
  }
  for (const file of cache.keys()) if (!facts.has(file)) cache.delete(file);

  const project: Project = { paths: new Set(facts.keys()), facts, configFiles };
  const used = new Map([...facts.keys()].map(file => [languages.get(file)!.id, languages.get(file)!]));
  const resolvers = new Map([...used.values()].map(language => [language.id, language.prepare(project, new Set([...facts.keys()].filter(file => { const { id } = languages.get(file)!; return id === language.id || language.pack?.family?.includes(id); })))]));
  const webRoots = nextRoots(configFiles);
  const nodeById = new Map<string, RevimNode>();
  const evidenceByEdge = new Map<string, Set<string>>();
  const evidence = new Map<string, RevimEvidence>();
  const unresolved = new Map<string, Array<{ specifier: string; line: number }>>();
  // Evidence has its place in `source`, so summaries do not repeat the path.
  const record = (id: string, summary: string, file: string, line: number) => { evidence.set(id, { id, kind: "source", summary, source: { path: file, line } }); return id; };

  for (const [file, fact] of facts) {
    const id = `file:${file}`;
    const { kind, role } = fileRole(file);
    const symbols = fact.symbols.slice(0, MAX_SYMBOLS);
    const located = fileRoute(file, fact, webRoots), routes = [...(fact.routes ?? []), ...located];
    const language = languages.get(file)!, verb = language.id === "typescript" ? "Exports" : "Defines";
    const defines = routes.length ? `Handles ${andMore(routes.map(routeText), 3)}.`
      : symbols.length ? `${verb} ${andMore(fact.symbols.map(symbol => symbol.name), 4)}.`
      : fact.reexports.length ? `Passes on the exports of ${andMore(fact.reexports.map(item => path.posix.basename(item).replace(/\.[cm]?[jt]sx?$/, "")), 4)}.` : "";
    const claims: RevimClaim[] = [];
    if (role !== "component") claims.push({ plane: "detected", certainty: "inferred", text: `Classified as ${role} from its path.`, evidenceRefs: [] });
    if (routes.length) {
      const refs = routes.slice(0, MAX_ROUTES).map(route => record(`route-site:${file}:${route.line}`, `registers ${routeText(route)}`, file, route.line));
      claims.push({ plane: "detected", certainty: "confirmed", text: `Registers ${andMore(routes.map(routeText), MAX_ROUTES)}. A prefix added by another file is not included.`, evidenceRefs: [...new Set(refs)] });
    }
    if (fact.concepts?.length) claims.push({
      plane: "detected", certainty: "inferred", text: `Recognised by keywords: ${andMore(fact.concepts.map(item => `${item.name} (line ${item.line})`), 6)}.`,
      evidenceRefs: [...new Set(fact.concepts.slice(0, 6).map(item => record(`concept-site:${file}:${item.line}`, item.name, file, item.line)))]
    });
    if (fact.problem) claims.push({ plane: "detected", certainty: "unknown", text: fact.problem.message === TOO_DEEP ? "Not read: nested too deeply." : `Only partly read: syntax error at line ${fact.problem.line}.`, evidenceRefs: [] });
    if (fact.documentation) {
      const ref = record(`doc:${file}:${fact.documentation.line}`, "Comment", file, fact.documentation.line);
      claims.push({ plane: "documented", certainty: "confirmed", text: fact.documentation.text, evidenceRefs: [ref] });
    }
    nodeById.set(id, {
      id, kind: routes.length && (located.length || routes.some(route => route.method !== "PAGE")) && (kind === "component" || kind === "service") ? routes.every(route => route.method === "PAGE") ? "software:screen" : "software:api" : kind, title: displayName(file, located[0]?.path),
      summary: fact.documentation?.text ?? (defines || `${role.charAt(0).toUpperCase()}${role.slice(1)} without named exports.`),
      position: { x: 60, y: 60 },
      sources: [{ path: file, line: 1, fingerprint: fact.fingerprint ?? digest(content.get(file)!), ...(fact.internals && Object.keys(fact.internals).length ? { internals: fact.internals } : {}) }, ...symbols.map(symbol => ({ path: file, line: symbol.line, symbol: symbol.name, ...(symbol.fingerprint ? { fingerprint: symbol.fingerprint } : {}) }))],
      verified: "unknown", ...(claims.length ? { claims } : {}), tags: ["auto-generated", "source-file", ...(hasOwnTests(file, content.get(file)!) ? [OWN_TESTS] : []), ...new Set(routes.slice(0, MAX_FACETS).map(route => `route:${routeText(route)}`))]
    });

    const resolve = resolvers.get(language.id)!;
    for (const reference of fact.imports) {
      const targets = resolve(file, reference);
      if (targets === "skip") continue;
      if (!targets.length && isCodeImport(reference.specifier)) unresolved.set(file, [...(unresolved.get(file) ?? []), reference]);
      for (const target of targets) {
      if ("file" in target && target.file === file) continue;
      const targetId = "file" in target ? `file:${target.file}` : `external:${target.external}`;
      if ("external" in target && !nodeById.has(targetId)) {
        nodeById.set(targetId, { id: targetId, kind: "external", title: target.title, summary: target.summary, position: { x: 60, y: 60 }, verified: "unknown", tags: ["auto-generated", "external"] });
      }
      const edgeId = `import:${id}->${targetId}`;
      const ref = `import-site:${file}:${reference.line}`;
      const summary = evidence.get(ref)?.summary;
      // One line can import several modules.
      if (!summary) record(ref, `imports ${reference.takes?.length ? `${andMore(reference.takes, 6)} from ` : ""}"${reference.specifier}"`, file, reference.line);
      else if (!summary.includes(`"${reference.specifier}"`)) record(ref, `${summary}, "${reference.specifier}"`, file, reference.line);
      evidenceByEdge.set(edgeId, (evidenceByEdge.get(edgeId) ?? new Set()).add(ref));
      }
    }
  }

  const tables = addTables(facts, nodeById, record);
  const linked = new Map<string, RevimRelationship>();
  const link = (prefix: string, source: string, target: string, kind: RevimRelationship["kind"], certainty: RevimRelationship["certainty"], ref: string, label: string) => {
    const id = `${prefix}:${source}->${target}:${kind}`;
    const edge = linked.get(id) ?? { id, source, target, kind, label, certainty, evidenceRefs: [] };
    if (!edge.evidenceRefs!.includes(ref)) edge.evidenceRefs!.push(ref);
    linked.set(id, edge);
  };
  for (const [file, fact] of facts) {
    for (const table of fact.tables ?? []) if (tables.has(table.name)) {
      link("table-definition", `file:${file}`, `table:${table.name}`, "data:defines", "confirmed", record(`table-site:${file}:${table.line}`, `${table.created ? "creates" : "alters"} ${table.name}`, file, table.line), table.created ? "creates" : "alters");
    }
    for (const table of fact.tables ?? []) for (const { table: target, line } of table.references) if (tables.has(target) && target !== table.name) {
      link("table-reference", `table:${table.name}`, `table:${target}`, "data:references", "confirmed", record(`table-site:${file}:${line}:${target}`, `declares a foreign key to ${target}`, file, line), "foreign key");
    }
    // A name in a query that matches a table in the schema files is strong, but the database in use may differ.
    for (const { table, access, line } of fact.dataAccess ?? []) if (tables.has(table)) {
      link("data-access", `file:${file}`, `table:${table}`, access, "inferred", record(`query-site:${file}:${line}:${table}`, `${access} ${table}`, file, line), access);
    }
  }
  const served = [...facts].flatMap(([file, fact]) => [...(fact.routes ?? []), ...fileRoute(file, fact, webRoots)].map(route => ({ file, route })));
  const asked: Asked[] = [];
  for (const [file, fact] of facts) for (const request of fact.requests ?? []) {
    const matches = served.filter(item => item.file !== file && matchesRoute(request, item.route));
    const fixed = matches.filter(item => !segmentsOf(item.route.path).some(isVariable));
    const targets = new Set((fixed.length ? fixed : matches).map(item => item.file));
    // Two files that could answer mean Revim does not know which one does.
    if (targets.size !== 1) continue;
    asked.push({ file, line: request.line, answers: fixed.length ? fixed : matches });
    link("request", `file:${file}`, `file:${[...targets][0]}`, "calls", "inferred", record(`request-site:${file}:${request.line}`, `requests ${request.method === "ANY" ? "" : `${request.method} `}${request.path}`, file, request.line), `${request.method === "ANY" ? "requests" : request.method} ${request.path}`);
  }

  const uses = new UseGraph(facts, (file, reference) => {
    const targets = resolvers.get(languages.get(file)!.id)!(file, reference), first = targets === "skip" ? undefined : targets.find(target => "file" in target);
    return first && "file" in first && first.file !== file ? first.file : undefined;
  }, { served, asked, contentOf: file => content.get(file) ?? "" });
  for (const [file, digest] of uses.relies()) nodeById.get(`file:${file}`)!.sources![0].relies = digest;
  for (const file of facts.keys()) {
    const shown = new Map<string, number>();
    for (const { from, line, target, name } of uses.across(file)) {
      const count = shown.get(target) ?? 0;
      if (count === MAX_USE_SITES || evidenceByEdge.has(`import:file:${file}->file:${target}`)) continue;
      shown.set(target, count + 1);
      link("code-use", `file:${file}`, `file:${target}`, "uses", "confirmed", record(`use-site:${file}:${from}:${target}:${name}`, `${from || "The file"} uses ${name || path.posix.basename(target)}`, file, line), "uses");
    }
  }
  options.uses?.(uses);

  addStarts(content, configFiles, nodeById, evidence);
  addPurpose(configFiles, evidence);
  const nodes = [...nodeById.values()].sort((left, right) => left.id.localeCompare(right.id));
  const relationships: RevimRelationship[] = [...evidenceByEdge.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([id, refs]) => {
    const separator = id.indexOf("->");
    return { id, source: id.slice("import:".length, separator), target: id.slice(separator + 2), kind: "imports", label: "imports", certainty: "confirmed", evidenceRefs: [...refs].sort() };
  });
  for (const edge of [...linked.values()].sort((a, b) => a.id.localeCompare(b.id))) relationships.push(edge);
  const touched = new Set(relationships.flatMap(edge => [edge.source, edge.target]));
  for (const [file, fact] of facts) {
    const node = nodeById.get(`file:${file}`)!, missing = unresolved.get(file) ?? [], claims = node.claims ?? [];
    if (missing.length) claims.push({ plane: "detected", certainty: "unknown", text: `${missing.length === 1 ? "One import was" : `${missing.length} imports were`} not found among the files Revim read: ${andMore([...new Set(missing.map(item => `${item.specifier} (line ${item.line})`))], 5)}.`, evidenceRefs: [] });
    if (!touched.has(node.id)) {
      const { reason, text } = standsAlone(file, languages.get(file)!, node, fact, missing.map(item => item.specifier), tables);
      claims.push({ plane: "detected", certainty: reason === "expected" ? "inferred" : "unknown", text: `${UNCONNECTED} ${text}`, evidenceRefs: [] });
      node.tags.push("unconnected", `unconnected:${reason}`);
    }
    if (claims.length) node.claims = claims;
  }
  const named = (name: string) => configFiles.filter(file => path.posix.basename(file.path).toLowerCase() === name);
  addFeatureHierarchy(nodes, relationships, workspacePackages(named("package.json")), named("readme.md"), evidence);
  addCells(facts, nodes, relationships, file => resolvers.get(languages.get(file)!.id)!, (id, summary, file, line) => evidence.has(id) ? id : record(id, summary, file, line));
  return {
    schema: "https://revim.dev/schemas/revim.schema.json", formatVersion: "1.0", project: { name: projectName }, nodes, relationships,
    evidence: [...evidence.values()].sort((a, b) => a.id.localeCompare(b.id)), views: [], annotations: [],
    ...(options.unread ? { coverage: coverageOf([...facts.keys()].map(file => languages.get(file)!), options.unread, readable.length - sources.length, options.limit) } : {})
  };
}

/** One node for each table, combining every statement about it in path order, which is how migrations run. */
function addTables(facts: Map<string, SourceFacts>, nodes: Map<string, RevimNode>, record: (id: string, summary: string, file: string, line: number) => string): Set<string> {
  const created = new Set([...facts.values()].flatMap(fact => (fact.tables ?? []).filter(table => table.created).map(table => table.name)));
  for (const name of created) {
    const statements = [...facts].flatMap(([file, fact]) => (fact.tables ?? []).filter(table => table.name === name).map(table => ({ file, table })));
    const columns = [...new Set(statements.flatMap(({ table }) => table.columns))];
    const claims: RevimClaim[] = statements.filter(({ table }) => table.created).slice(0, 1).map(({ file, table }) => ({
      plane: "detected", certainty: "confirmed", text: `Created with ${columns.length ? `columns ${andMore(columns, MAX_COLUMNS)}` : "no columns that Revim could read"}. This is what the files say, not what a running database contains.`,
      evidenceRefs: [record(`table-site:${file}:${table.line}`, `creates ${name}`, file, table.line)]
    }));
    const secured = statements.find(({ table }) => table.rowSecurity), policies = statements.flatMap(({ file, table }) => table.policies.map(policy => ({ file, ...policy })));
    if (secured) claims.push({
      plane: "detected", certainty: "confirmed", text: `Row-level security is switched on${policies.length ? ` with ${andMore(policies.map(policy => policy.name), 6)}` : ", and no policy was found, so only privileged roles can read it"}. Whether the rules are right was not checked.`,
      evidenceRefs: [record(`table-site:${secured.file}:${secured.table.rowSecurity}`, `enables row-level security on ${name}`, secured.file, secured.table.rowSecurity!), ...policies.slice(0, 6).map(policy => record(`table-site:${policy.file}:${policy.line}`, `creates the policy ${policy.name}`, policy.file, policy.line))]
    });
    nodes.set(`table:${name}`, {
      id: `table:${name}`, kind: "software:table", title: name, summary: columns.length ? `Stores ${andMore(columns, 5)}.` : "Database table.", position: { x: 60, y: 60 },
      sources: statements.map(({ file, table }) => ({ path: file, line: table.line })), verified: "unknown", claims,
      tags: ["auto-generated", "table", ...columns.slice(0, MAX_FACETS).map(column => `column:${column}`), ...(secured ? ["row-security"] : []), ...new Set(policies.slice(0, MAX_FACETS).map(policy => `policy:${policy.name}`))]
    });
  }
  return created;
}

export { isCompatibleDocument, mergeGeneratedDocument } from "./merge.js";
export { describeCode, findRenames } from "@revim/core";
export * from "./languages.js";
export { codeChanges, settingsChanges, sourceChanges } from "./semantics.js";
export { MAX_DOCUMENTS, MAX_DOCUMENT_BYTES, isDocument, staleDocuments, type DocumentVersions, type FileVersions } from "./documents.js";
export { MAX_SETTINGS_BYTES, MAX_SETTINGS_FILES, isSettingsFile } from "./settings.js";
export { UseGraph } from "./uses.js";
export { inspectCode, type InspectionFinding } from "./inspect.js";
export { compileTemplate, readPack, type LanguagePack } from "./packs.js";
export { DATA, UNREAD } from "./library/index.js";
export type { GeneratedDocument, ImportReference, ImportTarget, LanguageAdapter, Project, SourceFacts, SourceInput } from "./facts.js";
