// Visual history: past graphs and their differences. It never touches source code.
import { comparable, diffGraph, isEmptyDiff, type GraphDiff, type RevimDocument, type RevimNode, type RevimRelationship } from "@revim/core";
import type { Snapshot } from "./host.js";

const MAX_SNAPSHOTS = 30;
const MAX_BYTES = 2_000_000;
const WORKING_MS = 120_000;

export const slimNode = ({ id, kind, title, summary, position, parentId, sources, verified, tags }: RevimNode): RevimNode => ({
  id, kind, title, position,
  ...(summary === undefined ? {} : { summary }), ...(parentId === undefined ? {} : { parentId }),
  // Line numbers shift on every edit and would report unrelated files as changed.
  ...(sources?.length ? { sources: sources.map(({ path, symbol, fingerprint, internals }) => ({ path, ...(symbol ? { symbol } : {}), ...(fingerprint ? { fingerprint } : {}), ...(internals ? { internals } : {}) })) } : {}),
  ...(verified === undefined ? {} : { verified }), ...(tags?.length ? { tags } : {})
});
export const slimEdge = ({ id, source, target, kind, certainty }: RevimRelationship): RevimRelationship => ({ id, source, target, kind, ...(certainty ? { certainty } : {}) });
type Graph = Pick<RevimDocument, "nodes" | "relationships">;
export const slimGraph = (graph: Graph): Graph => ({ nodes: graph.nodes.map(slimNode), relationships: graph.relationships.map(slimEdge) });
export const compareGraphs = (before: Graph, after: Graph): GraphDiff => diffGraph(...comparable(slimGraph(before), slimGraph(after)));

export class History {
  snapshots: Snapshot[] = [];

  /** Records a graph when its architecture differs from the latest snapshot, or when forced as a checkpoint. */
  record(document: RevimDocument, reason: string, options: { revision?: string; force?: boolean; now?: Date } = {}): boolean {
    const latest = this.snapshots.at(-1);
    if (latest && !options.force && isEmptyDiff(compareGraphs(latest, document))) return false;
    const now = options.now ?? new Date();
    const diff = latest && compareGraphs(latest, document);
    // Saving a file every few seconds is one stretch of work. Its steps join, unless parts or connections came or went.
    const small = Boolean(diff && !options.force && !diff.nodes.added.length && !diff.nodes.removed.length && isEmptyDiff({ ...diff, nodes: { added: [], removed: [], modified: [] } }));
    if (small && latest?.working && now.getTime() - Date.parse(latest.time) < WORKING_MS) {
      Object.assign(latest, { time: now.toISOString(), ...(options.revision ? { revision: options.revision } : {}), ...slimGraph(document) });
      return true;
    }
    this.snapshots.push({ id: `snapshot-${now.getTime()}-${(latest ? Number(latest.id.split("-")[2]) || 0 : 0) + 1}`, time: now.toISOString(), reason, ...(small ? { working: true } : {}), ...(options.revision ? { revision: options.revision } : {}), ...slimGraph(document) });
    while (this.snapshots.length > MAX_SNAPSHOTS || (this.snapshots.length > 1 && JSON.stringify(this.snapshots).length > MAX_BYTES)) this.snapshots.shift();
    return true;
  }
  /** What changed when snapshot `index` was recorded. */
  change(index: number): GraphDiff | undefined {
    return index > 0 && this.snapshots[index] ? compareGraphs(this.snapshots[index - 1], this.snapshots[index]) : undefined;
  }
}
export function describeDiff(diff: GraphDiff): string {
  const parts = ([["added", "added"], ["removed", "removed"], ["modified", "changed"]] as const)
    .map(([key, word]) => diff.nodes[key].length ? `${diff.nodes[key].length} ${word}` : "").filter(Boolean);
  const edges = diff.relationships.added.length + diff.relationships.removed.length;
  if (edges) parts.push(`${edges} connection${edges === 1 ? "" : "s"}`);
  return parts.join(", ") || "No architectural change";
}
