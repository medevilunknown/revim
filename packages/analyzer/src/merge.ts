import * as path from "node:path";
import type { RevimRelationship, RevimClaim } from "@revim/core";
import type { GeneratedDocument, RevimNode } from "./facts.js";
import { CARD, aggregateDependencies } from "./hierarchy.js";
import { followRenames } from "./renames.js";

type Port = "top" | "right" | "bottom" | "left";

export function isCompatibleDocument(value: unknown): value is Partial<GeneratedDocument> {
  if (!value || typeof value !== "object") return false;
  const document = value as Record<string, unknown>;
  if (
    document.schema !== "https://revim.dev/schemas/revim.schema.json" ||
    document.formatVersion !== "1.0" ||
    !document.project ||
    typeof document.project !== "object" ||
    typeof (document.project as Record<string, unknown>).name !== "string" ||
    !Array.isArray(document.nodes) ||
    !document.nodes.every(isRevimNode) ||
    !Array.isArray(document.relationships) ||
    !document.relationships.every(isRevimRelationship)
  ) {
    return false;
  }
  return (document.annotations === undefined || Array.isArray(document.annotations)) &&
    (document.views === undefined || Array.isArray(document.views));
}

/** A new file joins the part people already assigned most files of its folder to. */
function maintainedNeighbour(previous: RevimNode[], maintained: Set<string>): (node: RevimNode) => { parentId?: string } {
  const folders = new Map<string, Map<string, number>>();
  const folderOf = (node: RevimNode) => node.tags?.includes("source-file") && node.sources?.[0] ? path.posix.dirname(node.sources[0].path) : undefined;
  for (const node of previous) {
    const folder = folderOf(node);
    if (folder === undefined) continue;
    const owners = folders.get(folder) ?? new Map<string, number>();
    owners.set(node.parentId ?? "", (owners.get(node.parentId ?? "") ?? 0) + 1);
    folders.set(folder, owners);
  }
  return node => {
    const owners = folders.get(folderOf(node) ?? "");
    if (!owners) return {};
    const total = [...owners.values()].reduce((sum, count) => sum + count, 0);
    const [parentId, count] = [...owners].sort((a, b) => b[1] - a[1])[0];
    return maintained.has(parentId) && count * 2 > total ? { parentId } : {};
  };
}

/** Saved positions never move, so nodes that arrive later take the nearest free space below their slot. */
function placeNewcomers(nodes: RevimNode[], known: Set<string>): void {
  const scopes = new Map<string | undefined, RevimNode[]>();
  for (const node of nodes) scopes.set(node.parentId, [...(scopes.get(node.parentId) ?? []), node]);
  for (const scope of scopes.values()) {
    const placed = scope.filter(node => known.has(node.id));
    if (!placed.length) continue;
    for (const node of scope.filter(item => !known.has(item.id))) {
      const position = { ...node.position };
      const clash = () => placed.find(other => Math.abs(other.position.x - position.x) < CARD.width + 24 && Math.abs(other.position.y - position.y) < CARD.height + 24);
      for (let other = clash(); other; other = clash()) position.y = other.position.y + CARD.height + 36;
      node.position = position;
      placed.push(node);
    }
  }
}

export function mergeGeneratedDocument(
  generated: GeneratedDocument,
  previous: Partial<GeneratedDocument> | undefined
): GeneratedDocument {
  if (!previous || !Array.isArray(previous.nodes)) return generated;
  previous = followRenames(previous, generated);

  const previousNodes = previous.nodes!.filter(isRevimNode);
  const generatedIds = new Set(generated.nodes.map(node => node.id));
  const retainedNodes = previousNodes
    .filter(node => !node.tags?.includes("auto-generated"))
    .filter(node => !generatedIds.has(node.id))
    .filter(node => typeof node.id === "string");
  const retainedIds = new Set(retainedNodes.map(node => node.id));
  // Every place the analyzer notes in the code is "<what>-site:", so a new kind needs no change here.
  const isGeneratedEvidence = (id: string) => /^(?:[a-z]+-site|doc|setup-file):/.test(id);
  const manualEvidence = (Array.isArray(previous.evidence) ? previous.evidence : [])
    .filter(item => typeof item?.id === "string" && !isGeneratedEvidence(item.id));
  const evidence = [...generated.evidence, ...manualEvidence];
  const evidenceIds = new Set(evidence.map(item => item.id));
  // A reference to evidence that no longer exists must not keep supporting a claim.
  const refreshClaims = (node: RevimNode): RevimNode => ({
    ...node,
    ...(node.evidenceRefs ? { evidenceRefs: node.evidenceRefs.filter(id => evidenceIds.has(id)) } : {}),
    ...(node.claims ? { claims: node.claims.map(claim => {
      const evidenceRefs = claim.evidenceRefs.filter(id => evidenceIds.has(id));
      return { ...claim, evidenceRefs, certainty: claim.certainty === "confirmed" && !evidenceRefs.length ? "unknown" as const : claim.certainty };
    }) } : {})
  });
  const positions = new Map(
    previousNodes
      .filter(node => node.tags?.includes("auto-generated"))
      .map(node => [node.id, node.position])
  );
  const previousById = new Map(previousNodes.map(node => [node.id, node]));
  const adopt = maintainedNeighbour(previousNodes, retainedIds);
  const generatedNodes = generated.nodes.map(node => {
    const { claims: oldClaims = [], ...old } = previousById.get(node.id) ?? {} as Partial<RevimNode>;
    // The analyzer owns what it detects and quotes; other planes belong to people and tools.
    const claims = [...(node.claims ?? []), ...oldClaims.filter(claim => claim.plane !== "detected" && claim.plane !== "documented")];
    return {
      ...old,
      ...node,
      ...(claims.length ? { claims } : {}),
      // Keep user presentation metadata and explicit manual ownership while refreshing analysis.
      ...(old.parentId && retainedIds.has(old.parentId) ? { parentId: old.parentId } : previousById.has(node.id) ? {} : adopt(node)),
      position: validPosition(positions.get(node.id)) ?? node.position
    };
  });
  const validNodeIds = new Set([...generatedIds, ...retainedIds]);
  const sourceReferenceRelationships: RevimRelationship[] = retainedNodes.flatMap(node =>
    (node.sources ?? []).flatMap(source => {
      if (typeof source.path !== "string" || source.path.startsWith("/") || /^[A-Za-z]:/.test(source.path)) {
        return [];
      }
      const sourcePath = path.posix.normalize(source.path.replace(/\\/g, "/"));
      if (sourcePath === ".." || sourcePath.startsWith("../")) return [];
      const targetId = `file:${sourcePath}`;
      if (!generatedIds.has(targetId) || node.id === targetId) return [];
      return [{
        id: `source-ref:${node.id}->${targetId}`,
        source: node.id,
        target: targetId,
        kind: "uses" as const,
        evidence: [`Declared source reference: ${sourcePath}${source.line ? `:${source.line}` : ""}`]
      }];
    })
  );
  const retainedRelationships = Array.isArray(previous.relationships)
    ? previous.relationships.filter(relationship =>
        typeof relationship?.id === "string" &&
        typeof relationship.source === "string" &&
        typeof relationship.target === "string" &&
        !/^(?:import|code-use|source-ref|group-dependency|request|data-access|table-reference|table-definition|setup|cell-import|cell-use):/.test(relationship.id) &&
        validNodeIds.has(relationship.source) &&
        validNodeIds.has(relationship.target)
      )
    : [];
  const annotations = Array.isArray(previous.annotations)
    ? previous.annotations.filter(annotation =>
        typeof annotation?.id === "string" &&
        typeof annotation.text === "string" &&
        (!annotation.nodeId || validNodeIds.has(annotation.nodeId))
      )
    : [];

  // Regrouping files under manual features can empty an inferred group; an empty group explains nothing.
  let mergedNodes = [...generatedNodes, ...retainedNodes].map(refreshClaims);
  for (let previousCount = -1; previousCount !== mergedNodes.length;) {
    previousCount = mergedNodes.length;
    const parents = new Set(mergedNodes.map(node => node.parentId));
    mergedNodes = mergedNodes.filter(node => !node.tags?.includes("feature-group") || parents.has(node.id));
  }
  placeNewcomers(mergedNodes, new Set(previousNodes.map(node => node.id)));
  const mergedIds = new Set(mergedNodes.map(node => node.id));
  // Aggregate ownership must follow user-maintained hierarchy, not yesterday's inferred groups.
  const refreshedRelationships = [
    ...generated.relationships.filter(edge => !edge.id.startsWith("group-dependency:")),
    ...aggregateDependencies(mergedNodes, generated.relationships)
  ];
  return {
    ...previous,
    ...generated,
    // A name or description someone wrote outranks the folder name.
    project: { ...generated.project, ...previous.project },
    nodes: mergedNodes,
    relationships: [
      ...refreshedRelationships,
      ...sourceReferenceRelationships,
      ...retainedRelationships
    ].filter(edge => mergedIds.has(edge.source) && mergedIds.has(edge.target)).map(edge => edge.evidenceRefs
      ? { ...edge, evidenceRefs: edge.evidenceRefs.filter(id => evidenceIds.has(id)) } : edge),
    evidence,
    views: Array.isArray(previous.views) ? previous.views : generated.views,
    annotations
  };
}

function validPosition(value: unknown): { x: number; y: number } | undefined {
  if (!value || typeof value !== "object") return undefined;
  const position = value as { x?: unknown; y?: unknown };
  return typeof position.x === "number" && Number.isFinite(position.x) &&
    typeof position.y === "number" && Number.isFinite(position.y)
    ? { x: position.x, y: position.y }
    : undefined;
}

const NODE_KINDS = ["product", "feature", "component", "service", "data", "event", "external", "application", "system", "subfeature", "logic", "source"];
const RELATIONSHIP_KINDS = ["uses", "contains", "depends-on", "reads", "writes", "sends", "receives", "imports", "calls", "implements", "tests"];
function isKind(value: unknown, known: string[]): boolean {
  return typeof value === "string" && (known.includes(value) || /^[a-z][a-z0-9.-]*:[a-z][a-z0-9.-]*$/i.test(value));
}

function isRevimNode(value: unknown): value is RevimNode {
  if (!value || typeof value !== "object") return false;
  const node = value as Partial<RevimNode>;
  return typeof node.id === "string" &&
    typeof node.title === "string" &&
    isKind(node.kind, NODE_KINDS) &&
    validPosition(node.position) !== undefined &&
    (node.tags === undefined || (
      Array.isArray(node.tags) &&
      node.tags.every((tag: unknown) => typeof tag === "string")
    )) &&
    (node.sources === undefined || (
      Array.isArray(node.sources) &&
      node.sources.every(isSourceReference)
    ));
}

function isSourceReference(value: unknown): value is { path: string; line?: number } {
  if (!value || typeof value !== "object") return false;
  const source = value as { path?: unknown; line?: unknown };
  return typeof source.path === "string" &&
    (source.line === undefined || (Number.isInteger(source.line) && Number(source.line) > 0));
}

function isRevimRelationship(value: unknown): value is RevimRelationship {
  if (!value || typeof value !== "object") return false;
  const relationship = value as Partial<RevimRelationship>;
  return typeof relationship.id === "string" &&
    typeof relationship.source === "string" &&
    typeof relationship.target === "string" &&
    isKind(relationship.kind, RELATIONSHIP_KINDS) &&
    (relationship.sourcePort === undefined || isPort(relationship.sourcePort)) &&
    (relationship.targetPort === undefined || isPort(relationship.targetPort));
}

function isPort(value: unknown): value is Port {
  return value === "top" || value === "right" || value === "bottom" || value === "left";
}
