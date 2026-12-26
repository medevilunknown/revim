import type { RevimDocument, RevimNode, RevimRelationship } from "./index.js";

/** Read-only lookups over a document. Rebuild after the document changes. */
export class GraphIndex {
  readonly nodes = new Map<string, RevimNode>();
  readonly relationships = new Map<string, RevimRelationship>();
  private readonly childIds = new Map<string | null, RevimNode[]>();
  private readonly outgoingEdges = new Map<string, RevimRelationship[]>();
  private readonly incomingEdges = new Map<string, RevimRelationship[]>();

  constructor(readonly document: RevimDocument) {
    const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => { const list = map.get(key); if (list) list.push(value); else map.set(key, [value]); };
    for (const node of document.nodes) { this.nodes.set(node.id, node); push(this.childIds, node.parentId ?? null, node); }
    for (const edge of document.relationships) {
      this.relationships.set(edge.id, edge);
      push(this.outgoingEdges, edge.source, edge);
      push(this.incomingEdges, edge.target, edge);
    }
  }
  children(id: string | null): RevimNode[] { return this.childIds.get(id) ?? []; }
  outgoing(id: string): RevimRelationship[] { return this.outgoingEdges.get(id) ?? []; }
  incoming(id: string): RevimRelationship[] { return this.incomingEdges.get(id) ?? []; }
  /** The node followed by each containing node, innermost first. */
  lineage(id: string): string[] {
    const chain: string[] = [];
    for (let cursor: string | undefined = id; cursor && this.nodes.has(cursor) && !chain.includes(cursor); cursor = this.nodes.get(cursor)!.parentId) chain.push(cursor);
    return chain;
  }
  /** Nodes reachable against ("in") or along ("out") dependency direction, with their distance. Planned connections are skipped. */
  reach(id: string, direction: "in" | "out"): Map<string, number> {
    const distance = new Map<string, number>([[id, 0]]);
    const queue = [id];
    for (let index = 0; index < queue.length; index += 1) {
      const current = queue[index];
      for (const edge of direction === "out" ? this.outgoing(current) : this.incoming(current)) {
        if (edge.kind === "contains" || edge.certainty === "proposed") continue;
        const next = direction === "out" ? edge.target : edge.source;
        if (!distance.has(next)) { distance.set(next, distance.get(current)! + 1); queue.push(next); }
      }
    }
    distance.delete(id);
    return distance;
  }
}

/** The pair of siblings that represents a cross-boundary relationship at the level where the ends diverge. */
export function divergence(index: GraphIndex, source: string, target: string): { source: string; target: string } | undefined {
  const from = index.lineage(source).reverse();
  const to = index.lineage(target).reverse();
  let depth = 0;
  while (depth < from.length && depth < to.length && from[depth] === to[depth]) depth += 1;
  return from[depth] && to[depth] ? { source: from[depth], target: to[depth] } : undefined;
}

export interface GraphDelta { added: string[]; removed: string[]; modified: string[] }
export interface GraphDiff { nodes: GraphDelta; relationships: GraphDelta }

/** JSON with sorted object keys, so equal content always compares equal. */
export const canonicalJson = (value: unknown): string => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
    : item);
// Moving or restyling a node changes the picture, not the architecture.
const semanticNode = ({ position: _p, size: _s, presentation: _r, descriptionCollapsed: _d, ...rest }: RevimNode) => canonicalJson(rest);

function delta<T extends { id: string }>(before: T[], after: T[], key: (item: T) => string): GraphDelta {
  const previous = new Map(before.map(item => [item.id, item]));
  const current = new Set(after.map(item => item.id));
  return {
    added: after.filter(item => !previous.has(item.id)).map(item => item.id),
    removed: before.filter(item => !current.has(item.id)).map(item => item.id),
    modified: after.filter(item => previous.has(item.id) && key(previous.get(item.id)!) !== key(item)).map(item => item.id)
  };
}
/** Semantic difference between two documents; layout and styling are ignored. */
export function diffGraph(
  before: Pick<RevimDocument, "nodes" | "relationships">, after: Pick<RevimDocument, "nodes" | "relationships">
): GraphDiff {
  return {
    nodes: delta(before.nodes, after.nodes, semanticNode),
    relationships: delta(before.relationships, after.relationships, canonicalJson)
  };
}
export const isEmptyDiff = (diff: GraphDiff): boolean =>
  [diff.nodes, diff.relationships].every(part => !part.added.length && !part.removed.length && !part.modified.length);
