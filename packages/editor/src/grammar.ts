// Human wording for node kinds, relationship kinds and truth states.
import type { RevimCertainty, RevimNode, RevimPlane, RevimTone } from "@revim/core";
import { getIcon, iconForKind } from "./icons.js";

export interface RelationMeaning { out: string; in: string; tone: RevimTone; meaning: string }
const RELATIONS: Record<string, RelationMeaning> = {
  imports: { out: "imports", in: "imported by", tone: "blue", meaning: "A static import in source code. It shows a code dependency, not that the code runs." },
  "depends-on": { out: "depends on", in: "used by", tone: "blue", meaning: "Something inside the first group relies on something inside the second." },
  uses: { out: "uses", in: "used by", tone: "teal", meaning: "The first part relies on the second to do its job." },
  contains: { out: "contains", in: "part of", tone: "neutral", meaning: "The second part belongs to the first." },
  calls: { out: "calls", in: "called by", tone: "violet", meaning: "The first part invokes the second." },
  reads: { out: "reads", in: "read by", tone: "amber", meaning: "Data flows from the second part to the first." },
  writes: { out: "writes", in: "written by", tone: "orange", meaning: "The first part changes data held by the second." },
  sends: { out: "sends to", in: "receives from", tone: "cyan", meaning: "The first part sends messages to the second." },
  receives: { out: "receives from", in: "sends to", tone: "cyan", meaning: "The first part receives messages from the second." },
  implements: { out: "implements", in: "implemented by", tone: "green", meaning: "The first part fulfils a contract defined by the second." },
  "data:defines": { out: "defines", in: "defined by", tone: "neutral", meaning: "The file creates or alters the table." },
  "data:references": { out: "points to", in: "pointed to by", tone: "amber", meaning: "Each row of the first table names a row of the second through a foreign key." },
  "harness:next": { out: "then", in: "after", tone: "violet", meaning: "The second step starts when the first one has passed." },
  "harness:retry": { out: "sends back to", in: "gets back from", tone: "orange", meaning: "When this check fails, the work goes back to an earlier step, a limited number of times." },
  tests: { out: "tests", in: "tested by", tone: "pink", meaning: "The first part checks the behaviour of the second." }
};
const words = (kind: string) => kind.slice(kind.indexOf(":") + 1).replace(/[-_.]/g, " ");
export function relation(kind: string): RelationMeaning {
  return RELATIONS[kind] ?? { out: words(kind), in: `${words(kind)} (incoming)`, tone: "neutral", meaning: `A "${words(kind)}" relationship defined by a domain adapter.` };
}

const KINDS: Record<string, string> = {
  product: "Product", application: "Application", system: "System", feature: "Feature", subfeature: "Group", component: "Component",
  "tool:agent": "Coding agent", "tool:model-runtime": "Local models", "tool:mcp-server": "Tool for agents", "tool:instructions": "Instructions", "tool:scanner": "Security scan", "tool:quality": "Quality check", "tool:design-system": "Interface parts",
  "tool:cli": "Command", "tool:script": "Project script", "tool:workflow": "Automation", "harness:flow": "Harness", "harness:step": "Step",
  logic: "Function", source: "File", service: "Service", data: "Data", event: "Event", external: "External"
};
export function kindLabel(kind: string): string {
  const label = KINDS[kind] ?? (kind === "software:api" ? "API" : kind === "software:auth" ? "Access" : words(kind));
  return label.charAt(0).toUpperCase() + label.slice(1);
}
export const nodeIcon = (node: RevimNode): string => iconForKind(node.kind, node.presentation?.icon);
export const nodeTone = (node: RevimNode): RevimTone => node.presentation?.tone ?? (getIcon(nodeIcon(node))?.tone as RevimTone | undefined) ?? "neutral";
export const nodeTitle = (node: RevimNode): string => node.presentation?.title || node.title;
export const nodeSummary = (node: RevimNode): string | undefined => node.presentation?.summary || node.summary;

export const CERTAINTY: Record<RevimCertainty, { label: string; detail: string; dash: string }> = {
  confirmed: { label: "Confirmed", detail: "Backed by a recorded source.", dash: "" },
  inferred: { label: "Inferred", detail: "Worked out from names or structure. Check before relying on it.", dash: "7 5" },
  proposed: { label: "Proposed", detail: "Intended, not detected in the implementation.", dash: "2 5" },
  unknown: { label: "Unknown", detail: "No record says either way.", dash: "10 4 2 4" }
};
export const PLANES: Array<[RevimPlane, string]> = [
  ["desired", "Requested"], ["documented", "Documented"], ["detected", "Implemented"], ["built", "Built"],
  ["deployed", "Deployed"], ["observed", "Seen running"], ["verified", "Verified"]
];

export interface NodeStatus { label: string; state: "planned" | "implemented" | "verified" | "external" | "unknown"; detail: string }
export function nodeStatus(node: RevimNode): NodeStatus {
  const claims = node.claims ?? [];
  if (claims.some(claim => claim.plane === "verified" && claim.certainty === "confirmed")) return { label: "Verified", state: "verified", detail: "A confirmed verification record exists." };
  const detected = claims.some(claim => claim.plane === "detected") || (node.tags ?? []).includes("auto-generated");
  if (node.kind === "external") return { label: "External", state: "external", detail: "Imported from outside this project." };
  if (node.kind.startsWith("harness:")) return { label: "Drawn", state: "planned", detail: "Drawn on the map. It runs only when you start it and agree to its commands." };
  if (node.verified === "proposed" || (!detected && claims.some(claim => claim.plane === "desired"))) return { label: "Planned", state: "planned", detail: "Described but not detected in source." };
  if (node.kind.startsWith("tool:") || node.tags?.includes("tool-group")) return { label: "Set up", state: "implemented", detail: "The project or this computer names it. Revim did not run it or check that it works." };
  if (detected || node.sources?.length) return { label: "Implemented", state: "implemented", detail: "Found in source. Not a statement that it works." };
  return { label: "Unknown", state: "unknown", detail: "No implementation record." };
}
