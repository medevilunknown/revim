// Follows an effect from one part to the next along the most exact connections the map has.
import { GraphIndex } from "./graph.js";
import type { RevimRelationship } from "./index.js";

/** How an effect gets to a part: over `edge`, coming from `from`, which is one step nearer to the start. */
export interface Hop { distance: number; from: string; edge: RevimRelationship }

/** One cell of a notebook. */
export const CELL = "notebook:cell";
const isCell = (index: GraphIndex, id: string) => index.nodes.get(id)?.kind === CELL;
/** Drawn between a cell and what it needs. The notebook has the same connections as a file, so only a cell counts these. */
export const isCellEdge = (edge: Pick<RevimRelationship, "id">): boolean => /^cell-(?:import|use):/.test(edge.id);
/** The connections that end or start at one part, at the level of detail of that part. */
export function connectionsOf(index: GraphIndex, id: string, direction: "in" | "out"): RevimRelationship[] {
  const edges = direction === "in" ? index.incoming(id) : index.outgoing(id);
  return isCell(index, id) ? edges : edges.filter(edge => !isCellEdge(edge));
}

/** The part and everything inside it. */
export function insideOf(index: GraphIndex, id: string): string[] {
  const inside = [id];
  for (const item of inside) for (const child of index.children(item)) if (!inside.includes(child.id)) inside.push(child.id);
  return inside;
}

const exact = new WeakMap<GraphIndex, Set<RevimRelationship>>();
/**
 * Real connections without the summaries between groups. "A uses B" and "B uses C" as groups does not mean that the
 * file of A that uses B gets anywhere near C, so a summary is left out wherever the map has the connections behind it.
 */
export function exactConnections(index: GraphIndex): Set<RevimRelationship> {
  const known = exact.get(index);
  if (known) return known;
  const real = index.document.relationships.filter(edge => edge.kind !== "contains" && edge.certainty !== "proposed"), covered = new Set<string>();
  const key = (source: string, target: string) => `${source}\n${target}`;
  for (const edge of real) {
    const from = index.lineage(edge.source), to = index.lineage(edge.target);
    for (const source of from) for (const target of to) if ((source !== edge.source || target !== edge.target) && !to.includes(source) && !from.includes(target)) covered.add(key(source, target));
  }
  const result = new Set(real.filter(edge => edge.kind !== "depends-on" || !covered.has(key(edge.source, edge.target))));
  exact.set(index, result);
  return result;
}

/** Everything outside a part that an effect can get to, nearest first: against the dependencies ("in") or along them ("out"). */
export function follow(index: GraphIndex, id: string, direction: "in" | "out", starts = insideOf(index, id)): Map<string, Hop> {
  const edges = exactConnections(index), cells = isCell(index, id), closed = new Set([...insideOf(index, id), ...index.lineage(id)]), found = new Map<string, Hop>(), queue = [...starts];
  for (const near of starts) closed.add(near);
  for (let at = 0; at < queue.length; at += 1) {
    const near = queue[at], hop = found.get(near);
    // A connection drawn to or from a whole group does not say which of its files is meant, so any of them can be.
    const places = hop ? [...insideOf(index, near), ...index.lineage(near).slice(1).filter(parent => !index.lineage(id).includes(parent))] : [near];
    for (const place of places) for (const edge of direction === "in" ? index.incoming(place) : index.outgoing(place)) {
      const next = direction === "in" ? edge.source : edge.target;
      if (!edges.has(edge) || !cells && isCellEdge(edge) || closed.has(next) || found.has(next)) continue;
      found.set(next, { distance: (hop?.distance ?? 0) + 1, from: near, edge });
      queue.push(next);
    }
  }
  return found;
}
