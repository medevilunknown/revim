import * as path from "node:path";
import { GraphIndex, type RevimDocument } from "@revim/core";
import type { GeneratedDocument, RevimNode } from "./facts.js";

const isFile = (node: RevimNode) => node.tags?.includes("source-file") ?? false;
const fileName = (id: string) => path.posix.basename(id).replace(/\.[^.]+$/, "").toLowerCase();

/** What stays recognisable when a file moves: what it exports, what it relies on and who relies on it. */
function traits(document: Pick<RevimDocument, "nodes" | "relationships">, node: RevimNode, index: GraphIndex, ambiguous: (id: string) => boolean): Set<string> {
  const edges = (list: typeof document.relationships, end: "source" | "target", prefix: string) =>
    list.filter(edge => edge.id.startsWith("import:") && !ambiguous(edge[end])).map(edge => `${prefix}${edge[end]}`);
  return new Set([
    ...(node.sources ?? []).flatMap(source => source.symbol ? [`symbol:${source.symbol}`] : []),
    ...edges(index.outgoing(node.id), "target", "uses:"), ...edges(index.incoming(node.id), "source", "used-by:")
  ]);
}

/**
 * Finds files that disappeared and reappeared under a new path, and carries their identity over so that position,
 * group, name, notes and hand-drawn connections survive. A pair must be the clear best match for both sides.
 */
export function findRenames(previous: Pick<RevimDocument, "nodes" | "relationships">, generated: GeneratedDocument): Map<string, string> {
  const before = new Set(previous.nodes.map(node => node.id)), after = new Set(generated.nodes.map(node => node.id));
  const gone = (previous.nodes as RevimNode[]).filter(node => isFile(node) && !after.has(node.id));
  const arrived = generated.nodes.filter(node => isFile(node) && !before.has(node.id));
  const renames = new Map<string, string>();
  if (!gone.length || !arrived.length || gone.length * arrived.length > 250_000) return renames;
  // Files that moved in the same change cannot vouch for each other by path.
  const moving = new Set([...gone, ...arrived].map(node => node.id));
  const oldIndex = new GraphIndex(previous as RevimDocument), newIndex = new GraphIndex(generated);
  const newTraits = new Map(arrived.map(node => [node.id, traits(generated, node, newIndex, id => moving.has(id))]));
  const scores = gone.flatMap(old => {
    const own = traits(previous, old, oldIndex, id => moving.has(id));
    return arrived.flatMap(node => {
      if (path.posix.extname(old.id) !== path.posix.extname(node.id)) return [];
      const other = newTraits.get(node.id)!;
      const shared = [...own].filter(item => other.has(item)).length;
      const union = own.size + other.size - shared;
      const sameName = fileName(old.id) === fileName(node.id) && fileName(node.id) !== "index" && fileName(node.id) !== "__init__";
      const overlap = union ? shared / union : 0;
      const score = overlap + (sameName ? 0.5 : 0);
      // A name alone is enough only when nothing contradicts it; one shared trait alone is not.
      return score >= 0.6 && (sameName || shared >= 2) || sameName && !own.size && !other.size ? [{ from: old.id, to: node.id, score }] : [];
    });
  }).sort((a, b) => b.score - a.score || a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const taken = new Set<string>();
  for (const { from, to, score } of scores) {
    if (renames.has(from) || taken.has(to)) continue;
    if (scores.some(item => item.score === score && (item.from === from) !== (item.to === to) && !renames.has(item.from) && !taken.has(item.to))) continue;
    renames.set(from, to); taken.add(to);
  }
  // A guessed group follows its files, so a name people gave it survives a folder rename.
  const votes = new Map<string, Map<string, number>>();
  const parentOf = new Map(generated.nodes.map(node => [node.id, node.parentId]));
  const members = new Map<string, number>();
  for (const node of previous.nodes) if (isFile(node as RevimNode) && node.parentId) members.set(node.parentId, (members.get(node.parentId) ?? 0) + 1);
  for (const [from, to] of renames) {
    const oldGroup = oldIndex.nodes.get(from)?.parentId, newGroup = parentOf.get(to);
    if (!oldGroup || !newGroup || !oldGroup.startsWith("group:") || after.has(oldGroup) || before.has(newGroup)) continue;
    const group = votes.get(oldGroup) ?? new Map<string, number>();
    votes.set(oldGroup, group.set(newGroup, (group.get(newGroup) ?? 0) + 1));
  }
  for (const [oldGroup, group] of votes) {
    const [newGroup, count] = [...group].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    if (count * 2 > members.get(oldGroup)! && !taken.has(newGroup)) { renames.set(oldGroup, newGroup); taken.add(newGroup); }
  }
  return renames;
}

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
    ...(previous.evidence ? { evidence: previous.evidence.map(item => item.kind === "test" && item.source ? { ...item, source: { ...item.source, path: file(item.source.path) } } : item) } : {}),
    ...(previous.annotations ? { annotations: previous.annotations.map(item => item.nodeId ? { ...item, nodeId: id(item.nodeId) } : item) } : {}),
    ...(previous.views ? { views: previous.views.map(view => ({ ...view, ...(view.scopeId ? { scopeId: id(view.scopeId) } : {}), ...(view.visibleNodeIds ? { visibleNodeIds: view.visibleNodeIds.map(id) } : {}) })) } : {})
  };
}
