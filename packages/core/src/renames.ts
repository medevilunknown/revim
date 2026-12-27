// Recognises files that moved or were renamed between two versions of a map.
import { CELL } from "./follow.js";
import { GraphIndex } from "./graph.js";
import type { RevimDocument, RevimNode } from "./index.js";

type Graph = Pick<RevimDocument, "nodes" | "relationships">;
const baseName = (value: string) => value.slice(value.lastIndexOf("/") + 1);
const extension = (value: string) => /[^.](\.[^.]+)$/.exec(baseName(value))?.[1] ?? "";
/** Fingerprint of a whole file, stated on the source that names no symbol. */
export const fileFingerprint = (node: RevimNode | undefined): string | undefined => node?.sources?.find(source => !source.symbol)?.fingerprint;

const isFile = (node: RevimNode) => node.tags?.includes("source-file") ?? false;
const fileName = (id: string) => baseName(id).replace(/\.[^.]+$/, "").toLowerCase();

/** What stays recognisable when a file moves: what it exports, what it relies on and who relies on it. */
function traits(document: Graph, node: RevimNode, index: GraphIndex, ambiguous: (id: string) => boolean): Set<string> {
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
export function findRenames(previous: Graph, generated: Graph): Map<string, string> {
  const before = new Set(previous.nodes.map(node => node.id)), after = new Set(generated.nodes.map(node => node.id));
  const gone = previous.nodes.filter(node => isFile(node) && !after.has(node.id));
  const arrived = generated.nodes.filter(node => isFile(node) && !before.has(node.id));
  const renames = new Map<string, string>();
  if (!gone.length || !arrived.length || gone.length * arrived.length > 250_000) return renames;
  // Files that moved in the same change cannot vouch for each other by path.
  const moving = new Set([...gone, ...arrived].map(node => node.id));
  const oldIndex = new GraphIndex(previous as RevimDocument), newIndex = new GraphIndex(generated as RevimDocument);
  const newTraits = new Map(arrived.map(node => [node.id, traits(generated, node, newIndex, id => moving.has(id))]));
  const scores = gone.flatMap(old => {
    const own = traits(previous, old, oldIndex, id => moving.has(id));
    return arrived.flatMap(node => {
      if (extension(old.id) !== extension(node.id)) return [];
      // Unchanged content under a new path is the strongest sign there is.
      const print = fileFingerprint(old), identical = print !== undefined && print === fileFingerprint(node);
      const other = newTraits.get(node.id)!;
      const shared = [...own].filter(item => other.has(item)).length;
      const union = own.size + other.size - shared;
      const sameName = fileName(old.id) === fileName(node.id) && fileName(node.id) !== "index" && fileName(node.id) !== "__init__";
      const overlap = union ? shared / union : 0;
      const score = overlap + (sameName ? 0.5 : 0) + (identical ? 1 : 0);
      // A name alone is enough only when nothing contradicts it; one shared trait alone is not.
      return identical || score >= 0.6 && (sameName || shared >= 2) || sameName && !own.size && !other.size ? [{ from: old.id, to: node.id, score }] : [];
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
  for (const node of previous.nodes) if (isFile(node) && node.parentId) members.set(node.parentId, (members.get(node.parentId) ?? 0) + 1);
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
  // The cells of a notebook go where the notebook goes.
  for (const node of previous.nodes) {
    const to = node.kind === CELL && node.parentId ? renames.get(node.parentId) : undefined, moved = to && `cell:${to.slice("file:".length)}${node.id.slice(node.id.lastIndexOf("#"))}`;
    if (moved && after.has(moved) && !before.has(moved)) renames.set(node.id, moved);
  }
  return renames;
}
