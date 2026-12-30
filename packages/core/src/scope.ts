// What a request was about, and which changes nothing connects with it. Fixed rules over the two maps; no AI.
import type { PartChange } from "./changes.js";
import type { GraphIndex } from "./graph.js";
import type { RevimNode } from "./index.js";
import { parseReferences } from "./references.js";

/** What a piece of work was for, as it was known when the work began. */
export interface TaskScope {
  /** Who handed the request to Revim: a person who wrote it there, or an agent that passed it on. */
  by: "person" | "agent";
  /** Empty when the request names nothing that is on the map. */
  parts: Array<{ id: string; /** The word of the request that names it. Missing for a part that the person selected. */ word?: string }>;
  /** Other work went on at the same time, so what does not belong here may belong there. */
  shared?: true;
}
/** What the request was taken to be about, and whether the change could be held against it. */
export interface Asked { by: TaskScope["by"]; state: "compared" | "unnamed" | "untouched"; /** Selected parts, or the words that name some. */ about: string[]; more?: number; selected?: true; shared?: true }
/** Files that changed, hang together, and that nothing connects with what the request names. */
export interface Beyond { parts: PartChange[] }

const MAX_PARTS = 400;
/** Words of a request that say what to do, and not where. */
const COMMON = new Set("able about above add added adding after again against all allow allowed allows also always and another any app are around avoid back because been before being below better between both break bug build but call called calls can cannot case cases change changed changes check clean cleanup code commit correct could create created current currently data default different directly does doing done dont drop during each easier either else empty enable ensure error errors even every example existing expose extra fail failing fails file files first fix fixed fixes fixing follow following for from full function functions general get gets give given good handle handled handling has have helper here how implement implementation improve improved include including inside instead into issue issues its itself just keep kind know last left less let like line lines list longer look made main make makes making many may method methods might minor missing more most move moved much multiple must name names need needed needs never new next not nothing now number object off old once one only option optional options order other our out over own part parts pass passed passing path place please possible prevent previous project proper properly provide public put reduce refactor release remove removed removing rename replace request required return returned returns right run running same second see set sets setting should show simple simplify since single small some something still stop support supported sure take test tested testing tests than that the their them then there these they thing things this those through time too try turn two type types under unused update updated updates upgrade use used user uses using value values variable version very via want was way were what when where whether which while who will with within without work working works would write wrong yes yet you your src lib libs pkg packages package core common shared utils util index init mod base internal docs readme http https www com org github pull merge".split(" "));
const split = (text: string): string[] => text.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** "rates" and "rate", "parsing" and "parser" name the same thing. */
const stem = (word: string): string => { const short = word.replace(/(?:ies)$/, "y").replace(/(?:ings?|ers?|ed|es|s)$/, ""); return short.length >= 3 ? short.replace(/([^aeiou])\1$/, "$1").replace(/e$/, "") : word; };
const isTest = (node: RevimNode) => node.kind === "software:test";

/** The parts that a request names: by reference, path, name in the code, or a word that stands in the name of a file or folder. */
export function readScope(index: GraphIndex, request: string, by: TaskScope["by"], selected?: string): TaskScope {
  const found = new Map<string, TaskScope["parts"][number]>(), add = (node: RevimNode, word: string) => { if (!found.has(node.id)) found.set(node.id, { id: node.id, word }); };
  if (selected !== undefined && index.nodes.has(selected)) found.set(selected, { id: selected });
  const text = request.slice(0, 20_000), files = [...index.nodes.values()].filter(node => node.id.startsWith("file:") && node.sources?.[0]?.path);
  for (const { type, id } of parseReferences(text)) { const node = type === "part" ? index.nodes.get(id) : undefined; if (node) add(node, node.title); }
  const paths = new Map<string, RevimNode[]>(), symbols = new Map<string, RevimNode[]>(), words = new Map<string, Set<RevimNode>>();
  const put = (map: Map<string, RevimNode[]>, key: string, node: RevimNode) => { const list = map.get(key); if (list) { if (!list.includes(node)) list.push(node); } else map.set(key, [node]); };
  for (const node of files) {
    const path = node.sources![0].path, parts = path.split("/");
    for (let at = 0; at < parts.length; at += 1) { put(paths, parts.slice(at).join("/"), node); if (at) put(paths, parts.slice(0, at).join("/"), node); }
    for (const source of node.sources!) { if (source.symbol) put(symbols, source.symbol, node); for (const name of Object.keys(source.internals ?? {})) { put(symbols, name, node); const last = name.split(".").at(-1)!; if (last !== name) put(symbols, last, node); } }
    if (!isTest(node)) for (const word of split(path.replace(/\.[^./]+$/, ""))) { const key = stem(word), set = words.get(key); if (set) set.add(node); else words.set(key, new Set([node])); }
  }
  const spoken = new Map<string, RevimNode[]>();
  for (const [name, list] of symbols) for (const node of list) if (!isTest(node)) put(spoken, name.toLowerCase(), node);
  let rest = text;
  // Written as code: a path, or a name with a sign or a capital inside it.
  for (const [raw] of text.matchAll(/[\p{L}\p{N}_$@./#:-]+/gu)) {
    const token = raw.replace(/^[./:#@-]+|[./:#-]+$/g, "");
    // The words inside a path say no more than the path.
    if (/[./]/.test(token) && paths.has(token)) { for (const node of paths.get(token)!) add(node, token); rest = rest.replace(raw, " "); continue; }
    const quoted = text.includes(`\`${token}\``) || text.includes(`\`${token}(`), name = token.split(/\.|::|#/).at(-1)!;
    if (quoted || /[a-z\d][A-Z]|\p{L}_\p{L}|\./u.test(token) || text.includes(`${token}(`)) { const list = symbols.get(token) ?? symbols.get(name) ?? []; if (list.length <= 8) for (const node of list) add(node, token); }
  }
  // A word that stands in the names of many files says nothing about where.
  const rare = Math.max(4, files.length * .08);
  for (const word of new Set(split(rest))) {
    if (word.length < 3 || COMMON.has(word) || /^\d+$/.test(word)) continue;
    const list = words.get(stem(word)); if (list && list.size <= rare) for (const node of list) add(node, word);
    // People write the name of a function or class as a plain word.
    const named = word.length > 3 ? spoken.get(word) : undefined; if (named && named.length <= 3) for (const node of named) add(node, word);
  }
  return { by, parts: [...found.values()].slice(0, MAX_PARTS) };
}

const NAME = /[A-Za-z_$][\w$]{3,}/g;
/** Names in code that are no ordinary word: with a sign or a capital inside. */
const namesIn = (part: PartChange): string[] => [...new Set((part.code ?? []).flatMap(item => [item.name, item.in, item.before, item.after]).flatMap(text => text?.match(NAME) ?? []).filter(name => /[a-z\d][A-Z]|[A-Za-z]_[A-Za-z]/.test(name)))];

/**
 * Changed parts that neither belong to what the request names, nor connect with it directly or through other changed parts.
 * Undefined when nothing that changed belongs to it either: then the request was read wrongly, or was not done, and nothing can be said.
 */
export function beyondScope(before: GraphIndex, after: GraphIndex, changed: PartChange[], scope: TaskScope): Beyond[] | undefined {
  const own = new Set(scope.parts.map(part => part.id)), alias = new Map(changed.flatMap(part => part.previousId ? [[part.previousId, part.nodeId] as const] : []));
  const now = (id: string) => alias.get(id) ?? id, parts = new Map(changed.map(part => [part.nodeId, part]));
  const inScope = (id: string) => own.has(id) || [after, before].some(index => index.lineage(id).some(item => own.has(item)));
  const next = (id: string): string[] => { const ids = new Set<string>(); for (const index of [before, after]) for (const at of [id, ...(parts.get(id)?.previousId ? [parts.get(id)!.previousId!] : [])]) for (const edge of [...index.outgoing(at), ...index.incoming(at)]) {
    if (edge.kind === "contains" || edge.certainty === "proposed" || edge.id.startsWith("group-dependency:")) continue;
    const other = now(edge.source === at ? edge.target : edge.source), node = index.nodes.get(other); if (node?.kind === "external" || other.startsWith("external:")) continue; ids.add(other);
  } return [...ids]; };
  const known = new Set<string>([...own].map(now)), names = new Set<string>();
  for (const id of new Set([...parts.keys(), ...after.nodes.keys(), ...before.nodes.keys()])) if (inScope(id)) known.add(id);
  let queue = [...known];
  /** Files that are new in the same folder were made for each other. */
  const folder = (part: PartChange) => part.path?.slice(0, part.path.lastIndexOf("/") + 1), isNew = (part: PartChange) => part.state === "added" && part.path?.includes("/");
  for (;;) {
    for (let at = 0; at < queue.length; at += 1) for (const id of next(queue[at])) if (!known.has(id) && parts.has(id)) { known.add(id); queue.push(id); }
    // The same name in the changed code of two files is a connection too, in any language and also across them.
    for (const id of queue) for (const name of parts.has(id) ? namesIn(parts.get(id)!) : []) names.add(name);
    const made = new Set(changed.filter(part => known.has(part.nodeId) && isNew(part)).map(folder));
    queue = changed.filter(part => !known.has(part.nodeId) && (isNew(part) && made.has(folder(part)) || namesIn(part).some(name => names.has(name)))).map(part => part.nodeId);
    if (!queue.length) break;
    for (const id of queue) known.add(id);
  }
  if (!changed.some(part => known.has(part.nodeId))) return undefined;
  const left = new Map(changed.filter(part => !known.has(part.nodeId)).map(part => [part.nodeId, part])), islands: Beyond[] = [];
  for (const [id, part] of left) {
    left.delete(id); const island = [part], open = [id];
    for (let at = 0; at < open.length; at += 1) for (const other of next(open[at])) { const found = left.get(other); if (found) { left.delete(other); island.push(found); open.push(other); } }
    islands.push({ parts: island });
  }
  // A test, a table of settings or a text often has no link in the code. That alone says nothing.
  const says = (part: PartChange) => { const node = after.nodes.get(part.nodeId) ?? before.nodes.get(part.nodeId); return part.path !== undefined && part.nodeId.startsWith("file:") && node !== undefined && !isTest(node) && node.kind !== "software:config"; };
  return islands.filter(island => island.parts.some(says)).map(island => ({ parts: island.parts.filter(part => part.path !== undefined) }));
}

const list = (items: string[], more = 0): string => `${items.join(", ")}${more ? ` and ${more} more` : ""}`;
/** What the finding calls the subject of the request. */
export const askedAbout = (asked: Asked): string => asked.selected ? `${list(asked.about, asked.more)}, which was selected for this work` : `what the request names (${list(asked.about, asked.more)})`;
export function askedOf(index: GraphIndex, scope: TaskScope, compared: boolean): Asked {
  const picked = scope.parts.filter(part => part.word === undefined), nameOf = (id: string) => { const node = index.nodes.get(id); return node?.sources?.[0]?.path ?? node?.presentation?.title ?? node?.title ?? id.replace(/^file:/, ""); };
  const all = picked.length ? picked.map(part => nameOf(part.id)) : [...new Set(scope.parts.map(part => part.word!))], about = all.slice(0, 4);
  return { by: scope.by, state: !scope.parts.length ? "unnamed" : compared ? "compared" : "untouched", about, ...(all.length > about.length ? { more: all.length - about.length } : {}), ...(picked.length ? { selected: true } : {}), ...(scope.shared ? { shared: true } : {}) };
}
/** Said with every review of work that has a request, so that a request read wrongly can be seen. */
export function askedText(asked: Asked): string {
  const from = asked.by === "agent" ? " The agent passed the request on, so the words may not be the person's own." : "";
  if (asked.state === "unnamed") return `The request names no part of the map that Revim recognises, so it cannot say what goes beyond it.${from}`;
  if (asked.state === "untouched") return `Nothing that changed belongs to ${askedAbout(asked)}, or connects with it. So Revim cannot say what goes beyond the request.${from}`;
  return `Held against ${askedAbout(asked)}. The request only adds findings; it never takes one away.${from}`;
}
