import { findRenames } from "@revim/core";
import type { GeneratedDocument } from "./facts.js";

/** Rewrites every reference to a renamed file in the earlier document. */
export function followRenames(previous: Partial<GeneratedDocument>, generated: GeneratedDocument): Partial<GeneratedDocument> {
  const relationships = previous.relationships ?? [];
  const renames = findRenames({ nodes: previous.nodes!, relationships }, generated);
  if (!renames.size) return previous;
  const id = <T extends string | undefined>(value: T): T => (value !== undefined && renames.get(value) as T) || value;
  const file = (value: string) => { const moved = renames.get(`file:${value}`); return moved ? moved.slice("file:".length) : value; };
  return {
    ...previous,
    nodes: previous.nodes!.map(node => ({
      ...node, id: id(node.id), ...(node.parentId ? { parentId: id(node.parentId) } : {}),
      ...(node.sources ? { sources: node.sources.map(source => ({ ...source, path: file(source.path) })) } : {})
    })),
    relationships: relationships.map(edge => ({ ...edge, source: id(edge.source), target: id(edge.target) })),
    ...(previous.requirements ? { requirements: previous.requirements.map(item => item.nodeIds ? { ...item, nodeIds: item.nodeIds.map(id) } : item) } : {}),
    ...(previous.costs ? { costs: previous.costs.map(item => item.nodeIds ? { ...item, nodeIds: item.nodeIds.map(id) } : item) } : {}),
    ...(previous.memory ? { memory: previous.memory.map(item => item.nodeIds ? { ...item, nodeIds: item.nodeIds.map(id) } : item) } : {}),
    ...(previous.evidence ? { evidence: previous.evidence.map(item => item.kind === "test" && item.source ? { ...item, source: { ...item.source, path: file(item.source.path) } } : item) } : {}),
    ...(previous.annotations ? { annotations: previous.annotations.map(item => item.nodeId ? { ...item, nodeId: id(item.nodeId) } : item) } : {}),
    ...(previous.views ? { views: previous.views.map(view => ({ ...view, ...(view.scopeId ? { scopeId: id(view.scopeId) } : {}), ...(view.visibleNodeIds ? { visibleNodeIds: view.visibleNodeIds.map(id) } : {}) })) } : {})
  };
}
