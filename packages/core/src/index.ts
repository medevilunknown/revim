import type { RevimStep } from "./harness.js";
import type { RevimRequirement, RevimVision } from "./vision.js";
import type { RevimCost } from "./costs.js";
import type { RevimScenario } from "./scenarios.js";
import type { RevimSetAside } from "./setaside.js";
import type { RevimMemory } from "./memory.js";

export type RevimKind =
  | "product"
  | "feature"
  | "component"
  | "service"
  | "data"
  | "event"
  | "external"
  | "application" | "system" | "subfeature" | "logic" | "source"
  | `${string}:${string}`;

export interface SourceReference {
  path: string;
  line?: number;
  symbol?: string;
  /** Digest of the code itself, without comments or spacing. It tells that code changed, never what it does. */
  fingerprint?: string;
  /** On a whole file: digests of functions and methods that other files cannot use directly, by name. */
  internals?: Record<string, string>;
  /** On a whole file: digest of the code in other files that it uses, directly or through others. */
  relies?: string;
}

export interface RevimPosition {
  x: number;
  y: number;
}

export interface RevimNode {
  id: string;
  kind: RevimKind;
  title: string;
  summary?: string;
  position: RevimPosition;
  size?: { width: number; height: number };
  sources?: SourceReference[];
  verified?: "verified" | "proposed" | "unknown";
  tags?: string[];
  /** Containment only; dependency relationships remain separate. */
  parentId?: string;
  domain?: string;
  evidenceRefs?: string[];
  claims?: RevimClaim[];
  descriptionCollapsed?: boolean;
  /** Names and styling chosen by a person, or by an agent acting for one. Analyzers leave it untouched; it never describes implementation. */
  presentation?: RevimPresentation;
  /** What a step of a harness runs. Map edits cannot set it, and it runs only after someone has seen and approved the exact commands. */
  step?: RevimStep;
}

export type RevimTone = "violet" | "blue" | "green" | "teal" | "cyan" | "amber" | "orange" | "pink" | "neutral";
export interface RevimPresentation {
  title?: string;
  summary?: string;
  tone?: RevimTone;
  icon?: string;
}

export interface RevimRelationship {
  id: string;
  source: string;
  target: string;
  kind: "uses" | "contains" | "depends-on" | "reads" | "writes" | "sends" | "receives" | "imports" | "calls" | "implements" | "tests" | `${string}:${string}`;
  sourcePort?: "top" | "right" | "bottom" | "left";
  targetPort?: "top" | "right" | "bottom" | "left";
  label?: string;
  /** Legacy human-readable evidence descriptions, not evidence identities. */
  evidence?: string[];
  evidenceRefs?: string[];
  certainty?: RevimCertainty;
}

export interface RevimView {
  id: string;
  name: string;
  zoom?: number;
  center?: RevimPosition;
  visibleNodeIds?: string[];
  /** Containing node shown by this view; omitted for the overview. */
  scopeId?: string;
}

export interface RevimDocument {
  schema: "https://revim.dev/schemas/revim.schema.json";
  formatVersion: "1.0";
  project: {
    name: string;
    description?: string;
    /** "engineering" for a map of the tools around the code. Left out for a map of the product itself. */
    map?: string;
  };
  /** What the product should become. Stated by people; never inferred from code. */
  vision?: RevimVision;
  requirements?: RevimRequirement[];
  /** What the project costs. Each amount carries its source and date. */
  costs?: RevimCost[];
  /** Quantities to try out against the recorded prices. */
  scenarios?: RevimScenario[];
  /** What people decided and learned. Each note carries its author, its date and what it rests on. */
  memory?: RevimMemory[];
  /** Findings of a review that a person set aside, each with the reason. */
  setAside?: RevimSetAside[];
  nodes: RevimNode[];
  relationships: RevimRelationship[];
  evidence?: RevimEvidence[];
  views?: RevimView[];
  /** What the last scan could and could not read. */
  coverage?: RevimCoverage;
  annotations?: Array<{
    id: string;
    nodeId?: string;
    text: string;
  }>;
}

export interface RevimCoverage {
  /** `links` is false for a language whose files are listed without the links between them. */
  read: Array<{ language: string; files: number; links?: boolean }>;
  /** Code in languages Revim cannot read. It is missing from the map. */
  notRead: Array<{ language: string; files: number }>;
  /** Files written by tools, left out on purpose. */
  generated?: number;
  /** Set when the project has more source files than this, and the rest were not read. */
  limit?: number;
}

/** Truth is scoped to a plane; implementation does not imply deployment or verification. */
export type RevimPlane = "desired" | "documented" | "detected" | "built" | "deployed" | "observed" | "verified";
export type RevimCertainty = "confirmed" | "inferred" | "proposed" | "unknown";
export interface RevimClaim {
  plane: RevimPlane;
  certainty: RevimCertainty;
  text: string;
  evidenceRefs: string[];
}
export interface RevimEvidence {
  id: string;
  kind: "source" | "test" | "runtime" | "revision" | "annotation" | "agent-report" | "artifact" | `${string}:${string}`;
  summary: string;
  source?: SourceReference;
  revision?: string;
  capturedAt?: string;
}

/** Hosts supply I/O; adapters must never implicitly execute analyzed artifacts. */
export interface RevimHost {
  readText(path: string): Promise<string>;
  openSource(reference: SourceReference): Promise<void>;
  readonly trusted: boolean;
}
export interface AnalysisContext {
  readonly host: RevimHost;
  readonly previous?: RevimDocument;
  readonly signal?: AbortSignal;
}
export interface RevimDomainAdapter {
  readonly id: string;
  readonly domain: string;
  analyze(context: AnalysisContext): Promise<RevimDocument>;
}
export interface RevimGraphChange {
  added: string[];
  removed: string[];
  modified: string[];
}
export function diffNodes(before: RevimDocument, after: RevimDocument): RevimGraphChange {
  const previous = new Map(before.nodes.map(node => [node.id, node]));
  const current = new Set(after.nodes.map(node => node.id));
  return {
    added: after.nodes.filter(node => !previous.has(node.id)).map(node => node.id),
    removed: before.nodes.filter(node => !current.has(node.id)).map(node => node.id),
    modified: after.nodes.filter(node => previous.has(node.id) && JSON.stringify(previous.get(node.id)) !== JSON.stringify(node)).map(node => node.id)
  };
}
export * from "./explanation.js";
export * from "./project.js";
export * from "./digest.js";
export * from "./review.js";
export * from "./setaside.js";
export * from "./scope.js";
export * from "./layout.js";
export * from "./graph.js";
export * from "./follow.js";
export * from "./explain.js";
export * from "./contradictions.js";
export * from "./patch.js";
export * from "./approvals.js";
export * from "./vision.js";
export * from "./costs.js";
export * from "./scenarios.js";
export * from "./memory.js";
export * from "./edit.js";
export * from "./assistant.js";
export * from "./renames.js";
export * from "./code.js";
export * from "./changes.js";
export * from "./references.js";
export * from "./context.js";
export * from "./redact.js";
export * from "./trace.js";
export * from "./findings.js";
export * from "./coverage.js";
export * from "./tools.js";
export * from "./harness.js";
export * from "./outline.js";
export * from "./programs.js";
