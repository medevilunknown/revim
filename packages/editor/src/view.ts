// Turns a document and a scope into what one canvas shows.
import { GraphIndex, divergence, isCellEdge, type RevimCertainty, type RevimNode, type RevimRelationship } from "@revim/core";

export interface ViewEdge {
  id: string;
  source: string;
  target: string;
  kind: string;
  certainty: RevimCertainty;
  label?: string;
  /** The recorded relationships this wire stands for. */
  members: RevimRelationship[];
}
/** A neighbour outside the current scope, shown at the edge of the canvas. */
export interface Portal { id: string; node: RevimNode; side: "in" | "out"; count: number }
export interface ScopeView { nodes: RevimNode[]; edges: ViewEdge[]; portals: Portal[] }

export const portalId = (id: string) => `portal:${id}`;
const isSummary = (edge: RevimRelationship) => edge.id.startsWith("group-dependency:");

export function buildView(index: GraphIndex, scopeId: string | null): ScopeView {
  const nodes = index.children(scopeId);
  const inside = new Set(nodes.map(node => node.id));
  const edges = new Map<string, ViewEdge>();
  const direct = new Set<string>();
  const portals = new Map<string, { in: number; out: number }>();
  const pairKey = (source: string, target: string) => JSON.stringify([source, target]);
  const visible = (id: string) => index.lineage(id).find(ancestor => inside.has(ancestor));

  for (const edge of index.document.relationships) {
    if (!inside.has(edge.source) || !inside.has(edge.target)) continue;
    direct.add(pairKey(edge.source, edge.target));
    edges.set(edge.id, { id: edge.id, source: edge.source, target: edge.target, kind: edge.kind, certainty: edge.certainty ?? "unknown", label: edge.label, members: [edge] });
  }
  for (const edge of index.document.relationships) {
    if (inside.has(edge.source) && inside.has(edge.target)) continue;
    // Seen from outside, a notebook is one file, and its file has these connections too.
    if (isCellEdge(edge) && !inside.has(edge.source)) continue;
    let source = visible(edge.source);
    let target = visible(edge.target);
    if (!source && !target) continue;
    if (source && target) {
      if (source === target || direct.has(pairKey(source, target))) continue;
    } else {
      // The summary edges already stand for these imports one level up.
      if (isSummary(edge)) continue;
      const pair = divergence(index, edge.source, edge.target);
      if (!pair) continue;
      const outside = source ? pair.target : pair.source;
      if (outside === scopeId || index.lineage(scopeId ?? "").includes(outside)) continue;
      const totals = portals.get(outside) ?? { in: 0, out: 0 };
      totals[source ? "out" : "in"] += 1;
      portals.set(outside, totals);
      if (source) target = portalId(outside); else source = portalId(outside);
    }
    const id = `view:${edge.kind}:${source}->${target}`;
    const current = edges.get(id);
    if (current) {
      current.members.push(edge);
      if (edge.certainty !== current.certainty) current.certainty = "inferred";
    } else {
      edges.set(id, { id, source: source!, target: target!, kind: edge.kind, certainty: edge.certainty ?? "unknown", label: edge.label, members: [edge] });
    }
  }
  return {
    nodes, edges: [...edges.values()],
    portals: [...portals].map(([id, totals]) => ({ id: portalId(id), node: index.nodes.get(id)!, side: totals.in > totals.out ? "in" as const : "out" as const, count: totals.in + totals.out }))
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id))
  };
}
