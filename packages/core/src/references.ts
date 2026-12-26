// Stable names for things on the map, so that a person can point and an agent can find the same thing.
import { GraphIndex } from "./graph.js";
import type { RevimDocument } from "./index.js";

export type ReferenceType = "part" | "connection" | "requirement" | "change";
export interface Reference { type: ReferenceType; id: string }
const PATTERN = /revim:(part|connection|requirement|change)\/([^\s"'`<>()[\]]+)/g;

/** For example `revim:part/file:src/orders.ts`. Brackets and spaces are encoded, so it survives being pasted into prose. */
export const formatReference = ({ type, id }: Reference): string => `revim:${type}/${encodeURI(id).replace(/[()'[\]]/g, character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)}`;

/** Every reference in a piece of text, in order and without repeats. Punctuation that ends a sentence is not part of one. */
export function parseReferences(text: string): Reference[] {
  const found = new Map<string, Reference>();
  for (const [, type, raw] of text.matchAll(PATTERN)) {
    let id = raw.replace(/[.,;:!?]+$/, "");
    try { id = decodeURIComponent(id); } catch { /* A stray percent sign is taken as written. */ }
    found.set(`${type}/${id}`, { type: type as ReferenceType, id });
  }
  return [...found.values()];
}

export interface Resolved { reference?: Reference; candidates: string[] }
/**
 * Finds what someone meant: a reference, an id, a file path or a name. When several parts share a name none is
 * chosen, because acting on the wrong one is worse than asking.
 */
export function resolveReference(document: RevimDocument, text: string): Resolved {
  const index = new GraphIndex(document);
  const wanted = text.trim();
  const [parsed] = parseReferences(wanted);
  const known = ({ type, id }: Reference) => type === "part" ? index.nodes.has(id) : type === "connection" ? index.relationships.has(id) : type === "requirement" ? Boolean(document.requirements?.some(item => item.id === id)) : true;
  if (parsed) return known(parsed) ? { reference: parsed, candidates: [] } : { candidates: [] };
  for (const type of ["part", "connection", "requirement"] as const) if (known({ type, id: wanted })) return { reference: { type, id: wanted }, candidates: [] };
  if (index.nodes.has(`file:${wanted}`)) return { reference: { type: "part", id: `file:${wanted}` }, candidates: [] };
  const matches = document.nodes.filter(node => [node.title, node.presentation?.title].some(title => title?.toLowerCase() === wanted.toLowerCase())).map(node => node.id);
  // A function or class name leads to the file that defines it.
  if (!matches.length) for (const node of document.nodes) if (node.sources?.some(source => source.symbol === wanted || Object.hasOwn(source.internals ?? {}, wanted))) matches.push(node.id);
  return matches.length === 1 ? { reference: { type: "part", id: matches[0] }, candidates: [] } : { candidates: matches.slice(0, 20) };
}
