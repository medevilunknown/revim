import { canonicalJson } from "./graph.js";
import type { RevimDocument } from "./index.js";

const COLLECTIONS = ["nodes", "relationships", "evidence", "annotations", "views", "requirements", "costs", "scenarios", "memory", "setAside"] as const;
type Collection = typeof COLLECTIONS[number];
type Item = { id: string } & Record<string, unknown>;
interface ItemChange { id: string; before?: Item; after?: Item }

/** The difference between two documents, small enough to keep many of them and to replay on a later document. */
export interface DocumentPatch {
  items: Partial<Record<Collection, ItemChange[]>>;
  project?: { before: RevimDocument["project"]; after: RevimDocument["project"] };
  vision?: { before?: RevimDocument["vision"]; after?: RevimDocument["vision"] };
}
const itemsOf = (document: RevimDocument, collection: Collection) => (document[collection] ?? []) as unknown as Item[];
const same = (a: unknown, b: unknown) => a === b || canonicalJson(a) === canonicalJson(b);

export function createPatch(before: RevimDocument, after: RevimDocument): DocumentPatch {
  const items: DocumentPatch["items"] = {};
  for (const collection of COLLECTIONS) {
    const old = new Map(itemsOf(before, collection).map(item => [item.id, item]));
    const now = new Map(itemsOf(after, collection).map(item => [item.id, item]));
    const changes: ItemChange[] = [];
    for (const [id, item] of now) if (!old.has(id) || !same(old.get(id), item)) changes.push({ id, before: old.get(id), after: item });
    for (const [id, item] of old) if (!now.has(id)) changes.push({ id, before: item });
    if (changes.length) items[collection] = changes;
  }
  return { items, ...(same(before.project, after.project) ? {} : { project: { before: before.project, after: after.project } }), ...(same(before.vision, after.vision) ? {} : { vision: { before: before.vision, after: after.vision } }) };
}
export const isEmptyPatch = (patch: DocumentPatch): boolean => !patch.project && !patch.vision && !Object.keys(patch.items).length;

/** Copies only the fields the change touched, so unrelated newer edits to the same item survive. */
function changeFields<T extends object>(current: T, from: object, to: object): T {
  const next = { ...current } as Record<string, unknown>;
  const source = from as Record<string, unknown>, target = to as Record<string, unknown>;
  for (const key of new Set([...Object.keys(source), ...Object.keys(target)])) {
    if (same(source[key], target[key])) continue;
    if (target[key] === undefined) delete next[key]; else next[key] = target[key];
  }
  return next as T;
}

/**
 * Replays a patch on a document that may have moved on since. Items that no longer exist are skipped, and
 * anything left pointing at a missing item is dropped, so the result is always internally consistent.
 */
export function applyPatch(document: RevimDocument, patch: DocumentPatch, direction: "forward" | "backward" = "forward"): RevimDocument {
  const next = { ...document };
  for (const collection of COLLECTIONS) {
    const changes = patch.items[collection];
    if (!changes) continue;
    const items = new Map(itemsOf(document, collection).map(item => [item.id, item]));
    for (const change of changes) {
      const from = direction === "forward" ? change.before : change.after;
      const to = direction === "forward" ? change.after : change.before;
      const current = items.get(change.id);
      if (!to) items.delete(change.id);
      else if (!from) items.set(change.id, current ?? to);
      else if (current) items.set(change.id, changeFields(current, from, to));
    }
    (next as unknown as Record<string, unknown>)[collection] = [...items.values()];
  }
  if (patch.project) {
    const { before, after } = patch.project;
    next.project = direction === "forward" ? changeFields(document.project, before, after) : changeFields(document.project, after, before);
  }
  if (patch.vision) {
    const [from, vision] = direction === "forward" ? [patch.vision.before, patch.vision.after] : [patch.vision.after, patch.vision.before];
    if (!vision) delete next.vision; else next.vision = from && document.vision ? changeFields(document.vision, from, vision) : vision;
  }
  return repairReferences(next);
}

/** Brings two versions together that both started from `base`. Where both changed the same field, `mine` is the later one and counts. */
export function mergeDocuments(base: RevimDocument, mine: RevimDocument, theirs: RevimDocument): RevimDocument {
  const next = applyPatch(theirs, createPatch(base, mine)) as unknown as Record<string, unknown>;
  const from = base as unknown as Record<string, unknown>, to = mine as unknown as Record<string, unknown>;
  for (const key of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (key === "project" || key === "vision" || (COLLECTIONS as readonly string[]).includes(key) || same(from[key], to[key])) continue;
    if (to[key] === undefined) delete next[key]; else next[key] = to[key];
  }
  return next as unknown as RevimDocument;
}

/** Removes references to items that are not in the document. */
export function repairReferences(document: RevimDocument): RevimDocument {
  const nodes = new Set(document.nodes.map(node => node.id));
  const evidence = new Set((document.evidence ?? []).map(item => item.id));
  const known = (refs: string[]) => refs.every(ref => evidence.has(ref)) ? refs : refs.filter(ref => evidence.has(ref));
  return {
    ...document,
    nodes: document.nodes.map(node => {
      const next = { ...node };
      if (next.parentId !== undefined && !nodes.has(next.parentId)) delete next.parentId;
      if (next.evidenceRefs) next.evidenceRefs = known(next.evidenceRefs);
      if (next.claims) next.claims = next.claims.map(claim => {
        const evidenceRefs = known(claim.evidenceRefs);
        return { ...claim, evidenceRefs, certainty: claim.certainty === "confirmed" && !evidenceRefs.length ? "unknown" as const : claim.certainty };
      });
      return next;
    }),
    relationships: document.relationships.filter(edge => nodes.has(edge.source) && nodes.has(edge.target))
      .map(edge => edge.evidenceRefs ? { ...edge, evidenceRefs: known(edge.evidenceRefs) } : edge),
    // A requirement keeps links to parts that are gone, so that the loss can be reported.
    ...(document.requirements ? { requirements: document.requirements.map(item => ({ ...item, criteria: item.criteria.map(criterion => criterion.evidenceRefs ? { ...criterion, evidenceRefs: known(criterion.evidenceRefs) } : criterion) })) } : {}),
    ...(document.annotations ? { annotations: document.annotations.filter(item => !item.nodeId || nodes.has(item.nodeId)) } : {})
  };
}
