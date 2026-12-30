// Turns the difference between two maps into a few statements about the product, instead of a list of files.
import { NOT_COMPARED, codeFact, describeCode, type CodeChange } from "./code.js";
import { rangesText, type ChangedLines, type LineRange } from "./coverage.js";
import { CELL, isCellEdge } from "./follow.js";
import { GraphIndex } from "./graph.js";
import type { RevimCertainty, RevimDocument, RevimNode, RevimRelationship } from "./index.js";
import { OWN_TESTS } from "./outline.js";
import { PROGRAM_FUNCTION, abilityText } from "./programs.js";
import { fileFingerprint, findRenames } from "./renames.js";
import { reviewChanges, type CodeSignal, type ReviewFinding } from "./review.js";
import { sha256 } from "./digest.js";
import { askedOf, beyondScope, type Asked, type TaskScope } from "./scope.js";
import { criterionTests, hash, requirementStatus, type RequirementState } from "./vision.js";

type Graph = Pick<RevimDocument, "nodes" | "relationships">;
/** Ordered by how much a reader usually needs to know about it. */
export const CHANGE_KINDS = {
  contract: { label: "Contract", detail: "What a function promises never to do", weight: 10 },
  effect: { label: "Effects", detail: "What a function can do, itself or through its calls", weight: 9 },
  access: { label: "Access", detail: "Who may do or see something", weight: 8 },
  condition: { label: "Conditions", detail: "A rule that decides what happens", weight: 8 },
  api: { label: "API", detail: "A route was added or removed", weight: 7 },
  data: { label: "Data", detail: "Tables or columns", weight: 7 },
  removed: { label: "Removed", detail: "No longer in the source", weight: 6 },
  weaker: { label: "Weaker tests", detail: "A test file that checks less than it did", weight: 7 },
  value: { label: "Values", detail: "A number, text or setting in the code", weight: 6 },
  dependency: { label: "Package", detail: "Something from outside the project", weight: 5 },
  interface: { label: "Exports", detail: "What other code can use", weight: 5 },
  added: { label: "Added", detail: "New in the source", weight: 4 },
  config: { label: "Configuration", detail: "Settings files", weight: 4 },
  connection: { label: "Connections", detail: "What it relies on", weight: 3 },
  logic: { label: "Logic", detail: "Code inside changed; its exports did not", weight: 3 },
  renamed: { label: "Renamed", detail: "Same part under a new name", weight: 2 },
  moved: { label: "Moved", detail: "Same part in a new place", weight: 1 },
  tests: { label: "Tests", detail: "Test files", weight: 1 },
  plan: { label: "Plan", detail: "Parts of the map that people or agents wrote", weight: 1 }
} as const;
export type ChangeKind = keyof typeof CHANGE_KINDS;
/** Changes to what code does. A test could notice them. */
const TESTABLE = new Set<ChangeKind>(["access", "condition", "api", "value", "interface", "added", "logic"]);
export interface ChangeFact { kind: ChangeKind; text: string; certainty: RevimCertainty }
export interface PartChange {
  nodeId: string;
  title: string;
  path?: string;
  /** Where the part was before it was renamed or moved. */
  previousId?: string;
  state: "added" | "removed" | "changed";
  facts: ChangeFact[];
  /** What is different inside the code, piece by piece. */
  code?: CodeChange[];
}
/** Differences inside files, by path. `fingerprint` is the version of the file they lead to, so that they are not shown for a later one. */
/** A sentence in a document that a change to the code left behind. */
export interface StaleStatement {
  /** What the sentence is about: something that is gone from the code, or a value that is different now. */
  what: "name" | "route" | "option" | "file" | "command" | "value";
  name: string;
  line: number;
  /** The line of the document, without anything that looks secret. */
  text: string;
  /** For a value: how the document states it, and what the code says now. */
  before?: string;
  after?: string;
  /** Where the code had it, or has the new value. */
  path: string;
  codeLine?: number;
  /** The document does not name the value as the code does. It only uses the same words. */
  loose?: true;
  /** Further lines of the document that say the same. */
  more?: number;
}
export type CodeByPath = Record<string, { fingerprint: string; /** What a document still says about the earlier version. */ stale?: StaleStatement[]; /** Digest of both whole texts, comments included. */ version?: string; changes: CodeChange[]; /** What a test file no longer asks for. */ weaker?: string[]; /** What an imported coverage report says about its changed lines. */ ran?: ChangedLines; /** A settings file, which is not on the map, and what happened to it. */ settings?: PartChange["state"]; /** Where the later version refuses less, hides more or checks less. */ signals?: CodeSignal[] }>;
/** A group on the map with changes in it. Groups nest the way the map does. */
export interface ChangeArea { nodeId: string | null; title: string; kinds: ChangeKind[]; files: number; parts: PartChange[]; areas: ChangeArea[] }
export interface RequirementEffect { id: string; title: string; state: RequirementState; effect: "check-again" | "link-lost" | "code-changed" | "relies-on-changed" }
export interface Changeset {
  /** The same difference always gets the same id. */
  id: string;
  headline: string;
  counts: Partial<Record<ChangeKind, number>>;
  files: number;
  areas: ChangeArea[];
  /** Unchanged parts that reach something changed. Reachability, not proof of breakage. */
  affected: string[];
  /** Tests that reach something changed. Revim has not run them. */
  tests: string[];
  /** Changed files with code that no test was found for. Missing in comparisons made by an older Revim. */
  untested?: string[];
  /** What an imported coverage report says about the changed lines. Missing when it knows none of the changed files. */
  ran?: { importedAt: string; files: Array<{ nodeId: string; lines: number; missed: LineRange[] }>; /** Changed again after the report was made. */ outdated: string[] };
  requirements: RequirementEffect[];
  /** What deserves a second look. Missing in comparisons made by an older Revim, or without the code. */
  review?: ReviewFinding[];
  /** What the request was taken to be about. Missing when no request is known. */
  asked?: Asked;
  limits: string[];
}

const nameOf = (node: RevimNode) => node.presentation?.title || node.title;
const isFile = (node: RevimNode) => node.tags?.includes("source-file") ?? false;
const isGenerated = (node: RevimNode) => node.tags?.includes("auto-generated") ?? false;
const some = (items: string[], limit = 4) => `${items.slice(0, limit).join(", ")}${items.length > limit ? ` and ${items.length - limit} more` : ""}`;
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const facets = (node: RevimNode | undefined, prefix: string) => (node?.tags ?? []).filter(tag => tag.startsWith(prefix)).map(tag => tag.slice(prefix.length));
const minus = (left: string[], right: string[]) => { const other = new Set(right); return left.filter(item => !other.has(item)); };
/** The analyzer lists at most this many exports, so a full list may hide others. */
const EXPORT_LIMIT = 40;

/** Structural facts that older maps lack. A map without them must not make every file look changed. */
const hasFingerprints = (graph: Graph) => graph.nodes.some(node => fileFingerprint(node) !== undefined);
const FACET = /^(?:route|column|policy):|^row-security$/;
/** Both graphs, reduced to the detail that both of them carry. */
export function comparable<T extends Graph>(before: T, after: T): [T, T] {
  if (hasFingerprints(before) === hasFingerprints(after)) return [before, after];
  const plain = (graph: T): T => ({ ...graph, nodes: graph.nodes.map(node => ({
    ...node, ...(node.tags ? { tags: node.tags.filter(tag => !FACET.test(tag)) } : {}),
    ...(node.sources ? { sources: node.sources.map(({ fingerprint: _omitted, internals: _internals, relies: _relies, ...source }) => source) } : {})
  })) });
  return [plain(before), plain(after)];
}

const withoutCells = (graph: Graph): Graph => graph.nodes.some(node => node.kind === CELL) ? { nodes: graph.nodes.filter(node => node.kind !== CELL), relationships: graph.relationships.filter(edge => !isCellEdge(edge)) } : graph;

function describe(old: RevimNode | undefined, now: RevimNode | undefined, links: { gained: string[]; lost: string[] }): ChangeFact[] {
  const node = (now ?? old)!;
  const facts: ChangeFact[] = [];
  const add = (kind: ChangeKind, text: string, certainty: RevimCertainty = "confirmed") => facts.push({ kind, text, certainty });
  const list = (kind: ChangeKind, prefix: string, gained: (items: string) => string, lost: (items: string) => string) => {
    const plus = minus(facets(now, prefix), facets(old, prefix)), less = minus(facets(old, prefix), facets(now, prefix));
    if (plus.length) add(kind, gained(some(plus)));
    if (less.length) add(kind, lost(some(less)));
  };
  if (!isGenerated(node)) {
    if (!old) add("plan", now!.verified === "proposed" ? "Planned, not in the code yet" : "Added to the map by hand or by an agent");
    else if (!now) add("plan", "Taken off the map");
    else if (old.verified === "proposed" && now.verified !== "proposed") add("plan", "No longer marked as planned");
    else add("plan", "Description or place on the map changed");
    return facts;
  }
  if (node.kind === "external") { if (!old || !now) add("dependency", old ? "No longer used by any file Revim read" : "Newly used"); return facts; }
  if (node.tags?.includes("table")) {
    if (!old || !now) add("data", now ? "New table" : "Table is no longer created by the SQL files");
    list("data", "column:", items => `Adds the column${items.includes(",") || items.includes(" and ") ? "s" : ""} ${items}`, items => `Drops ${items}`);
    list("access", "policy:", items => `Adds the access rule ${items}`, items => `Removes the access rule ${items}`);
    const secured = [old, now].map(item => item?.tags?.includes("row-security") ?? false);
    if (secured[0] !== secured[1]) add("access", secured[1] ? "Switches row-level security on" : "Row-level security is no longer switched on");
    return facts;
  }
  if (node.kind === PROGRAM_FUNCTION) {
    const has = (item: RevimNode | undefined, prefix: string) => new Set(facets(item, prefix)), promised = [has(old, "promise:"), has(now, "promise:")], broken = [has(old, "broken-promise:"), has(now, "broken-promise:")];
    for (const effect of new Set([...promised[0], ...promised[1], ...broken[0], ...broken[1]])) {
      const made = [0, 1].map(at => promised[at].has(effect) || broken[at].has(effect));
      if (broken[1].has(effect) && !broken[0].has(effect)) add("contract", made[0] ? `The promise of no ${effect} is now broken` : `Promises no ${effect}, and breaks it`);
      else if (!made[1] && now) add("contract", `No longer promises no ${effect}`);
      else if (made[1] && !made[0]) add("contract", `Promises no ${effect}`);
      else if (made[1] && broken[0].has(effect) && !broken[1].has(effect)) add("contract", `The promise of no ${effect} holds again`);
    }
    if (!old || !now) { facts.push({ kind: now ? "added" : "removed", text: now ? "New function" : "Function removed", certainty: "confirmed" }); return facts; }
    const able = (gained: string[]) => some(gained.map(abilityText));
    const plus = minus(facets(now, "effect:"), facets(old, "effect:")), less = minus(facets(old, "effect:"), facets(now, "effect:"));
    if (plus.length) add("effect", `Can now ${able(plus)}`);
    if (less.length) add("effect", `Can no longer ${able(less)}`);
    const code = [old, now].map(item => item.sources?.[0]?.fingerprint);
    if (code[0] && code[1] && code[0] !== code[1]) add("logic", "Its own code changed");
    if (links.gained.length) add("connection", `Now relies on ${some(links.gained)}`);
    if (links.lost.length) add("connection", `No longer relies on ${some(links.lost)}`);
    return facts;
  }
  const test = node.kind === "software:test";
  list("api", "route:", items => `Adds ${items}`, items => `Removes ${items}`);
  const symbols = (item: RevimNode | undefined) => new Map((item?.sources ?? []).flatMap(source => source.symbol ? [[source.symbol, source.fingerprint] as const] : []));
  const had = symbols(old), has = symbols(now);
  if (!old) add(test ? "tests" : "added", test ? "New test file" : has.size ? `New file with ${some([...has.keys()])}` : "New file");
  else if (!now) add(test ? "tests" : "removed", test ? "Test file removed" : had.size ? `File removed, with ${some([...had.keys()])}` : "File removed");
  else {
    const certainty = had.size >= EXPORT_LIMIT || has.size >= EXPORT_LIMIT ? "inferred" : "confirmed";
    const gained = minus([...has.keys()], [...had.keys()]), lost = minus([...had.keys()], [...has.keys()]);
    if (gained.length) add("interface", `Now offers ${some(gained)}`, certainty);
    if (lost.length) add("interface", `No longer offers ${some(lost)}`, certainty);
    const internals = (item: RevimNode) => item.sources?.find(source => !source.symbol)?.internals ?? {};
    const privately = [internals(old), internals(now)];
    const moreInside = minus(Object.keys(privately[1]), [...Object.keys(privately[0]), ...lost]), lessInside = minus(Object.keys(privately[0]), [...Object.keys(privately[1]), ...gained]);
    const methods = Object.keys(privately[1]).filter(name => Object.hasOwn(privately[0], name) && privately[0][name] !== privately[1][name]);
    const kind = test ? "tests" : "logic";
    // A class changed because a method did, so the method says more.
    const inside = [...[...has].filter(([name, print]) => print && had.get(name) && had.get(name) !== print).map(([name]) => name).filter(name => ![...methods, ...moreInside, ...lessInside].some(method => method.startsWith(`${name}.`))), ...methods];
    if (inside.length) add(kind, `Code changed inside ${some(inside)}`);
    if (moreInside.length) add(kind, `Adds ${some(moreInside)}`);
    if (lessInside.length) add(kind, `Removes ${some(lessInside)}`);
    if (!inside.length && !moreInside.length && !lessInside.length && fileFingerprint(old) !== fileFingerprint(now) && fileFingerprint(old) && !gained.length && !lost.length && !links.gained.length && !links.lost.length && !facts.length) add(kind, test ? "Test code changed" : "Code changed outside its exports");
  }
  if (old && now) {
    if (links.gained.length) add("connection", `Now relies on ${some(links.gained)}`);
    if (links.lost.length) add("connection", `No longer relies on ${some(links.lost)}`);
  }
  if (node.kind === "software:auth" && facts.length) facts.unshift({ kind: "access", text: "Identity and access code, judging by its path", certainty: "inferred" });
  if (node.kind === "software:config" && facts.length) facts.unshift({ kind: "config", text: "Configuration, judging by its name", certainty: "inferred" });
  return facts;
}

const weigh = (kinds: Iterable<ChangeKind>) => Math.max(0, ...[...kinds].map(kind => CHANGE_KINDS[kind].weight));
const kindsOf = (parts: PartChange[]) => [...new Set(parts.flatMap(part => part.facts.map(fact => fact.kind)))].sort((a, b) => CHANGE_KINDS[b].weight - CHANGE_KINDS[a].weight || a.localeCompare(b));

/**
 * Compares two versions of a map. `after` may carry requirements and evidence, which are then used to say which
 * confirmations no longer hold. Everything stated comes from the two maps; nothing here says why a change was made.
 */
export function compareMaps(before: Graph, after: Graph & Partial<RevimDocument>, options: { code?: CodeByPath; /** What the work was for. */ scope?: TaskScope } = {}): Changeset {
  // A cell is a detail of its notebook, whose own entry already says what changed in it.
  const [old, now] = comparable<Graph>(before, after).map(withoutCells);
  const oldIndex = new GraphIndex(old as RevimDocument), index = new GraphIndex(now as RevimDocument);
  const renames = findRenames(old, now);
  const origin = new Map([...renames].map(([from, to]) => [to, from]));
  const label = (id: string) => { const node = index.nodes.get(id) ?? oldIndex.nodes.get(id); return node ? nameOf(node) : id; };
  const relies = (graph: GraphIndex, id: string, follow: boolean) => new Map(graph.outgoing(id).filter((edge: RevimRelationship) => edge.kind !== "contains" && !/^(?:group-dependency|table-definition|source-ref):/.test(edge.id))
    .map(edge => { const target = follow ? renames.get(edge.target) ?? edge.target : edge.target; return [`${edge.kind} ${target}`, target]; }));
  const parts: PartChange[] = [];
  let outdated = 0;
  const measured = new Map<string, ChangedLines>();
  const visit = (previous: RevimNode | undefined, node: RevimNode | undefined) => {
    const item = (node ?? previous)!;
    // Folder groups are Revim's own guess at an outline. Their contents are what changed.
    if (item.tags?.includes("feature-group") || item.id.startsWith("group:")) return;
    const had = previous ? relies(oldIndex, previous.id, true) : new Map<string, string>(), has = node ? relies(index, node.id, false) : new Map<string, string>();
    const links = { gained: [...new Set([...has].filter(([key]) => !had.has(key)).map(([, id]) => label(id)))], lost: [...new Set([...had].filter(([key]) => !has.has(key)).map(([, id]) => label(id)))] };
    const facts: ChangeFact[] = [];
    if (previous && node) {
      const same = (["kind", "title", "summary", "verified", "parentId"] as const).every(key => previous[key] === node[key]);
      const moved = previous.id !== node.id;
      if (moved) {
        const [from, to] = [previous.id, node.id].map(id => id.replace(/^file:/, ""));
        const renamed = from.slice(from.lastIndexOf("/") + 1) !== to.slice(to.lastIndexOf("/") + 1);
        facts.push({ kind: renamed ? "renamed" : "moved", text: `${renamed ? "Was" : "Moved from"} ${from}`, certainty: fileFingerprint(previous) !== undefined && fileFingerprint(previous) === fileFingerprint(node) ? "confirmed" : "inferred" });
      }
      if (isGenerated(node) || !same) facts.push(...describe(previous, node, links));
    } else facts.push(...describe(previous, node, links));
    const path = node && isFile(node) ? node.sources?.[0]?.path : undefined, inside = path !== undefined && Object.hasOwn(options.code ?? {}, path) ? options.code![path] : undefined;
    const code = inside && inside.fingerprint === fileFingerprint(node) ? inside.changes : [];
    if (inside?.changes.length && !code.length && facts.length) outdated += 1;
    if (facts.length && node?.kind !== "software:test") facts.push(...codeFact(code));
    else if (facts.length && inside?.weaker?.length && inside.fingerprint === fileFingerprint(node)) facts.unshift({ kind: "weaker", text: `Checks less than before: ${inside.weaker.join(", ")}`, certainty: "inferred" });
    if (facts.length && inside?.ran && node && node.kind !== "software:test") measured.set(node.id, inside.fingerprint === fileFingerprint(node) ? inside.ran : { ...inside.ran, outdated: true });
    if (facts.length) parts.push({ nodeId: item.id, title: nameOf(item), ...(item.sources?.[0] ? { path: item.sources[0].path } : {}), ...(previous && node && previous.id !== node.id ? { previousId: previous.id } : {}), state: !previous ? "added" : !node ? "removed" : "changed", facts, ...(code.length ? { code } : {}) });
  };
  for (const node of now.nodes) visit(oldIndex.nodes.get(origin.get(node.id) ?? node.id), node);
  for (const node of old.nodes) if (!index.nodes.has(node.id) && !renames.has(node.id)) visit(node, undefined);

  const settings: PartChange[] = Object.entries(options.code ?? {}).filter(([path, item]) => item.settings && !index.nodes.has(`file:${path}`)).map(([path, { settings: state, changes }]) => ({
    nodeId: `file:${path}`, title: path.slice(path.lastIndexOf("/") + 1), path, state: state!, ...(changes.length ? { code: changes } : {}),
    facts: [...codeFact(changes), ...(state === "changed" && changes.some(item => item.kind === "value") ? [] : [{ kind: "config" as const, text: state === "added" ? "New file" : state === "removed" ? "File removed" : "Entries changed", certainty: "confirmed" as const }])]
  }));

  const area = (nodeId: string | null, own: Array<{ part: PartChange; trail: string[] }>, depth: number): ChangeArea => {
    const direct = own.filter(item => item.trail.length === depth).map(item => item.part);
    const below = new Map<string, typeof own>();
    for (const item of own) if (item.trail.length > depth) below.set(item.trail[depth], [...(below.get(item.trail[depth]) ?? []), item]);
    const all = own.map(item => item.part);
    return {
      nodeId, title: nodeId === null ? "Project" : label(nodeId), kinds: kindsOf(all), files: new Set(all.flatMap(part => part.path ? [part.path] : [])).size,
      parts: direct.sort((a, b) => weigh(kindsOf([b])) - weigh(kindsOf([a])) || a.nodeId.localeCompare(b.nodeId)),
      areas: [...below].map(([id, items]) => area(id, items, depth + 1)).sort((a, b) => weigh(b.kinds) - weigh(a.kinds) || b.files - a.files || a.title.localeCompare(b.title))
    };
  };
  const trailOf = (part: PartChange) => (part.state === "removed" ? oldIndex : index).lineage(part.nodeId).slice(1).reverse();
  let root = area(null, parts.map(part => ({ part, trail: trailOf(part) })), 0);
  // One group holding everything says little, so start where the changes differ.
  while (root.areas.length === 1 && !root.parts.length && root.areas[0].areas.length) root = root.areas[0];
  const areas = [...root.areas, ...(root.parts.length ? [{ ...root, areas: [], kinds: kindsOf(root.parts), files: new Set(root.parts.flatMap(part => part.path ? [part.path] : [])).size }] : [])];

  if (settings.length) areas.push({ nodeId: null, title: "Settings and data files", kinds: kindsOf(settings), files: settings.length, areas: [], parts: settings.sort((a, b) => weigh(kindsOf([b])) - weigh(kindsOf([a])) || a.nodeId.localeCompare(b.nodeId)) });

  const changed = new Set(parts.filter(part => part.state !== "removed").map(part => part.nodeId));
  const removedUsers = parts.filter(part => part.state === "removed").flatMap(part => oldIndex.incoming(part.nodeId).map(edge => renames.get(edge.source) ?? edge.source)).filter(id => index.nodes.has(id));
  const reached = new Set<string>();
  const queue = [...changed, ...removedUsers];
  for (const id of removedUsers) reached.add(id);
  for (let at = 0; at < queue.length; at += 1) for (const edge of index.incoming(queue[at])) {
    if (edge.kind === "contains" || edge.certainty === "proposed" || edge.id.startsWith("group-dependency:") || reached.has(edge.source)) continue;
    reached.add(edge.source); queue.push(edge.source);
  }
  const isTest = (id: string) => index.nodes.get(id)?.kind === "software:test";
  // A file that holds its own tests is not without one. Asked of the whole map: the compared one leaves out what only one side knows. Tables and settings are not code that a test runs. A script may define nothing by name and still do something.
  const holdsCode = new Set(after.nodes.filter(node => node.kind !== "software:config" && !node.tags?.includes(OWN_TESTS) && node.sources?.some(source => !/\.sql$/i.test(source.path) && (source.symbol || Object.keys(source.internals ?? {}).length || /\.(?:[cm]?[jt]sx?|py|rb|php)$/i.test(source.path)))).map(node => node.id));
  // A test that only changed itself does not reach anything because of that.
  const tests = [...reached].filter(isTest).sort();
  // The other way round: everything that some test reaches. What changed and is not among it has no test that Revim can find.
  const covered = new Set<string>(after.nodes.filter(node => isTest(node.id)).map(node => node.id));
  const toCover = [...covered];
  for (let at = 0; at < toCover.length; at += 1) for (const edge of index.outgoing(toCover[at])) {
    if (edge.kind === "contains" || edge.certainty === "proposed" || edge.id.startsWith("group-dependency:") || covered.has(edge.target)) continue;
    covered.add(edge.target); toCover.push(edge.target);
  }
  const untested = parts.filter(part => part.state !== "removed" && part.nodeId.startsWith("file:") && holdsCode.has(part.nodeId) && !isTest(part.nodeId) && !covered.has(part.nodeId) && !(measured.get(part.nodeId)?.reached && !measured.get(part.nodeId)!.outdated) && part.facts.some(fact => TESTABLE.has(fact.kind))).map(part => part.nodeId).sort();
  const told = [...measured].sort(([a], [b]) => a.localeCompare(b)), current = told.filter(([, item]) => !item.outdated && item.lines);
  const ran: Changeset["ran"] = told.length ? { importedAt: told.map(([, item]) => item.importedAt).sort()[0], files: current.map(([nodeId, { lines, missed }]) => ({ nodeId, lines, missed })), outdated: told.filter(([, item]) => item.outdated).map(([nodeId]) => nodeId) } : undefined;
  const affected = [...reached].filter(id => !changed.has(id) && !isTest(id) && !id.startsWith("group:")).sort();

  const full = { ...after, relationships: after.relationships } as RevimDocument;
  const fullIndex = new GraphIndex(full);
  const inside = (part: string, ids: Set<string>) => { const cell = fullIndex.nodes.get(part), id = cell?.kind === CELL ? cell.parentId ?? part : part, found = (at: string): boolean => ids.has(at) || index.children(at).some(child => found(child.id)); return found(id); };
  const reachedSet = new Set(affected);
  const requirements: RequirementEffect[] = (after.requirements ?? []).flatMap(requirement => {
    const { state, criteria, lostNodeIds } = requirementStatus(fullIndex, requirement);
    const ids = requirement.nodeIds ?? [];
    const testChanged = requirement.criteria.some(criterion => criterionTests(full, criterion).some(path => changed.has(`file:${path}`)));
    const effect: RequirementEffect["effect"] | undefined = lostNodeIds.some(id => oldIndex.nodes.has(id)) ? "link-lost"
      : ids.some(id => inside(id, changed)) || testChanged ? criteria.some(item => item.state === "recheck") ? "check-again" : "code-changed"
      : ids.some(id => inside(id, reachedSet)) ? criteria.some(item => item.state === "recheck") ? "check-again" : "relies-on-changed" : undefined;
    return effect ? [{ id: requirement.id, title: requirement.title, state, effect }] : [];
  });

  parts.push(...settings);
  // What was read in a file counts only for that version of it.
  const currentCode: CodeByPath = Object.fromEntries(Object.entries(options.code ?? {}).filter(([path, item]) => item.settings || !index.nodes.has(`file:${path}`) || item.fingerprint === fileFingerprint(index.nodes.get(`file:${path}`)!)));
  const counts: Changeset["counts"] = {};
  for (const part of parts) for (const kind of new Set(part.facts.map(fact => fact.kind))) counts[kind] = (counts[kind] ?? 0) + 1;
  const limits = [
    ...(hasFingerprints(before) !== hasFingerprints(after) ? ["One of the two maps was written by an older Revim, so changes inside functions cannot be compared."] : []),
    ...(outdated ? [`${plural(outdated, "file")} changed again after this comparison was made. Compare again to see what is different inside.`] : []),
    ...(parts.some(part => part.code?.some(item => item.note === NOT_COMPARED)) ? [`${some(parts.filter(part => part.code?.some(item => item.note === NOT_COMPARED)).map(part => part.path ?? part.title))}: nested too deeply to be read, so nothing is known about what changed inside.`] : []),
    ...(parts.some(part => part.code?.some(item => item.users?.length)) ? ["Uses were followed by name through functions, methods and imports. A value passed along at run time, or chosen by a name built in code, is not followed. \"Could\" means that a whole file was handed on as one value, or that a name was not found."] : []),
    ...(parts.some(part => part.code?.some(item => item.outlets?.length)) || Object.values(options.code ?? {}).some(item => item.signals?.some(signal => signal.outlets?.length)) ? ["Routes and pages were found by following certain uses to the code that answers them, and requests to an address on the same server. An address that another file completes is shown without that part. Code that a framework connects by itself, for example for every request, is not seen."] : []),
    ...(settings.length ? ["Settings and data files are not on the map. Revim does not know which code reads them, and compared them once, when you asked."] : []),
    ...(Object.values(options.code ?? {}).some(item => item.stale?.length) ? ["Documents were compared once, when you asked. Revim looks in them for names, routes, options, files, commands and plain values that this change took away. It does not understand their sentences."] : []),
    ...(ran?.files.length ? [`Which lines ran comes from a coverage report imported on ${ran.importedAt.slice(0, 10)}. These files are as they were then; others may have changed. That a line ran does not mean that a test checks it.`] : []),
    ...(tests.length ? ["Tests were found by following imports. Revim has not run them."] : [])
  ];
  let request: Parameters<typeof reviewChanges>[3];
  if (options.scope && options.code) {
    const { scope } = options, beyond = scope.parts.length ? beyondScope(oldIndex, index, parts.filter(part => !settings.includes(part)), scope) : undefined, print = (part: PartChange) => [part.nodeId, fileFingerprint(oldIndex.nodes.get(part.previousId ?? part.nodeId)) ?? null, fileFingerprint(index.nodes.get(part.nodeId)) ?? null];
    request = { asked: askedOf(oldIndex, scope, beyond !== undefined), beyond: (beyond ?? []).map(item => ({ ...item, basis: sha256(JSON.stringify(item.parts.map(print).sort((a, b) => a[0]!.localeCompare(b[0]!)))) })) };
  }
  const files = new Set(parts.flatMap(part => part.path ? [part.path] : [])).size;
  return { id: `changes-${hash(JSON.stringify(parts))}`, headline: headline(areas, files, parts.length), counts, files, areas, affected, tests, untested, ...(ran ? { ran } : {}), requirements, ...(options.code ? { review: reviewChanges({ areas, requirements }, currentCode, index, request) } : {}), ...(request ? { asked: request.asked } : {}), limits };
}

function headline(areas: ChangeArea[], files: number, parts: number): string {
  if (!parts) return "Nothing changed that Revim can see.";
  // A map of one program has no files or groups to count.
  const all = areas.flatMap(area => area.parts);
  if (all.length === parts && all.every(part => part.nodeId.startsWith("function:"))) return `${plural(parts, "function")} changed: ${kindsOf(all).map(kind => CHANGE_KINDS[kind].label.toLowerCase()).join(", ")}.`;
  const where = areas.slice(0, 3).map(area => `${area.title} (${area.kinds.slice(0, 3).map(kind => CHANGE_KINDS[kind].label.toLowerCase()).join(", ")})`);
  return `${plural(files || parts, files ? "file" : "part")} changed in ${plural(areas.length, "area")}: ${where.join("; ")}${areas.length > 3 ? `; and ${areas.length - 3} more` : ""}.`;
}

const EFFECTS: Record<RequirementEffect["effect"], string> = {
  "check-again": "was marked as confirmed; the code, something it uses or its test changed since, so check it again", "link-lost": "lost the part it was linked to",
  "code-changed": "its code changed", "relies-on-changed": "relies on something that changed"
};
export const requirementEffectText = (effect: RequirementEffect): string => EFFECTS[effect.effect];

const sameUsers = (one: CodeChange, other: CodeChange): boolean => one.users?.length === other.users?.length && (one.users ?? []).every((user, at) => user.path === other.users![at].path && user.maybe === other.users![at].maybe && user.symbol === other.users![at].symbol) && JSON.stringify(one.outlets) === JSON.stringify(other.outlets);
/** The changed lines that ran and those that did not, in as few lines as possible. */
export function ranText(ran: NonNullable<Changeset["ran"]>, name: (id: string) => string, limit = 8): string[] {
  const size = (ranges: LineRange[]) => ranges.reduce((sum, [from, to]) => sum + to - from + 1, 0);
  const all = ran.files.reduce((sum, file) => sum + file.lines, 0), idle = ran.files.reduce((sum, file) => sum + size(file.missed), 0), open = ran.files.filter(file => file.missed.length);
  return [
    ...(all ? [`Changed lines that ran in the imported test run: ${all - idle} of ${all}.${open.length ? " Not run:" : ""}`] : []),
    ...open.slice(0, limit).map(file => `  ${name(file.nodeId)}, line${size(file.missed) === 1 ? "" : "s"} ${rangesText(file.missed)}`), ...(open.length > limit ? [`  and ${open.length - limit} more files`] : []),
    ...(ran.outdated.length ? [`The coverage report is out of date for ${some(ran.outdated.map(name), limit)}. Run the tests and import it again.`] : [])
  ];
}
/** Plain text for a terminal, a pull request or an agent. `limit` caps the parts listed in each area. */
export function describeChangeset(changeset: Changeset, options: { limit?: number; nameOf?: (id: string) => string; /** Leave out pieces of code, for a text that may hold none. */ code?: boolean } = {}): string {
  const { limit = 8, code = true, nameOf: name = id => id.replace(/^(?:file|function):/, "") } = options;
  const lines = [changeset.headline];
  const write = (area: ChangeArea, indent: string) => {
    lines.push("", `${indent}${area.title}: ${area.kinds.map(kind => CHANGE_KINDS[kind].label.toLowerCase()).join(", ")}`);
    for (const part of area.parts.slice(0, limit)) lines.push(`${indent}  ${part.nodeId.startsWith("function:") ? part.title : part.path ?? part.title}: ${part.facts.map(fact => `${fact.text}${fact.certainty === "inferred" ? " (inferred)" : ""}`).join(". ")}.`, ...(code ? part.code ?? [] : []).slice(0, limit).map((item, at, all) => `${indent}    ${describeCode(item, { users: !all.slice(0, at).some(other => sameUsers(other, item)) })}`), ...(code && (part.code?.length ?? 0) > limit ? [`${indent}    and ${part.code!.length - limit} more inside`] : []));
    if (area.parts.length > limit) lines.push(`${indent}  and ${area.parts.length - limit} more`);
    for (const inner of area.areas) write(inner, `${indent}  `);
  };
  changeset.areas.forEach(area => write(area, ""));
  if (changeset.requirements.length) lines.push("", "Requirements:", ...changeset.requirements.map(item => `  ${item.title}: ${requirementEffectText(item)}.`));
  if (changeset.affected.length) lines.push("", `Could be affected: ${some(changeset.affected.map(name), limit)}. This follows recorded connections; it is not proof of breakage.`);
  if (changeset.tests.length) lines.push("", `Tests that reach the change: ${some(changeset.tests.map(name), limit)}.`);
  if (changeset.ran) lines.push("", ...ranText(changeset.ran, name, limit));
  if (changeset.untested?.length) lines.push("", `No test found for: ${some(changeset.untested.map(name), limit)}. A test that starts the program instead of importing its code is not seen.`);
  if (changeset.limits.length) lines.push("", ...changeset.limits);
  return lines.join("\n");
}
