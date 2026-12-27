import type { RevimDocument, RevimCertainty } from "./index.js";

export type VisualAction =
  | { type: "highlight-nodes" | "focus" | "reveal" | "dim-others" | "number-steps" | "highlight-impact"; nodeIds: string[] }
  | { type: "highlight-relationships"; relationshipIds: string[] }
  | { type: "show-evidence"; evidenceIds: string[] }
  | { type: "annotate"; nodeId: string; text: string };
/** One fact behind a statement, with the place in the code that shows it. */
export interface WorkItem { text: string; source?: { path: string; line?: number } }
export interface WorkSection { title: string; items: WorkItem[] }
export interface ExplanationStep {
  id: string;
  text: string;
  certainty: RevimCertainty;
  evidenceRefs: string[];
  actions: VisualAction[];
  /** The facts the text follows from. */
  work?: WorkSection[];
}
export interface RevimExplanation {
  protocolVersion: "1.0";
  title: string;
  steps: ExplanationStep[];
}
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 4000): value is string => typeof value === "string" && value.length > 0 && value.length <= max;

/** Validates untrusted data. Consumers must render text literally, never as HTML. */
export function validateExplanation(value: unknown, document: RevimDocument): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const nodes = new Set(document.nodes.map(node => node.id));
  const edges = new Set(document.relationships.map(edge => edge.id));
  const evidence = new Set((document.evidence ?? []).map(item => item.id));
  const paths = new Set([...document.nodes.flatMap(node => (node.sources ?? []).map(source => source.path)), ...(document.evidence ?? []).flatMap(item => item.source?.path ?? [])]);
  const keys = (item: Record<string, unknown>, allowed: string[], path: string) => {
    for (const key of Object.keys(item)) if (!allowed.includes(key)) errors.push(`${path}: unexpected field ${key}`);
  };
  const refs = (items: unknown, known: Set<string>, path: string, allowEmpty = false) => {
    if (!Array.isArray(items) || items.length > 1000 || (!allowEmpty && items.length === 0)) {
      errors.push(`${path}: expected ${allowEmpty ? "0" : "1"}–1000 identity references`);
      return;
    }
    for (const id of items) if (typeof id !== "string" || !known.has(id)) errors.push(`${path}: unknown identity ${String(id)}`);
  };
  if (!record(value)) return { valid: false, errors: ["Explanation must be an object"] };
  keys(value, ["protocolVersion", "title", "steps"], "explanation");
  if (value.protocolVersion !== "1.0") errors.push("Unsupported explanation protocolVersion");
  if (!text(value.title, 200)) errors.push("title must contain 1–200 characters");
  if (!Array.isArray(value.steps) || value.steps.length === 0 || value.steps.length > 100) {
    errors.push("steps must contain 1–100 steps");
  } else {
    const ids = new Set<string>();
    value.steps.forEach((step, index) => {
      const path = `steps[${index}]`;
      if (!record(step)) { errors.push(`${path}: expected object`); return; }
      keys(step, ["id", "text", "certainty", "evidenceRefs", "actions", "work"], path);
      if (!text(step.id, 200) || ids.has(step.id)) errors.push(`${path}: invalid or duplicate id`);
      else ids.add(step.id);
      if (!text(step.text)) errors.push(`${path}: text must contain 1–4000 characters`);
      if (!["confirmed", "inferred", "proposed", "unknown"].includes(String(step.certainty))) errors.push(`${path}: invalid certainty`);
      refs(step.evidenceRefs, evidence, `${path}.evidenceRefs`, true);
      if (step.certainty === "confirmed" && Array.isArray(step.evidenceRefs) && step.evidenceRefs.length === 0) errors.push(`${path}: confirmed statements require evidence`);
      if (step.work !== undefined) {
        if (!Array.isArray(step.work) || step.work.length > 60) errors.push(`${path}.work: expected at most 60 sections`);
        else step.work.forEach((section, si) => {
          const sp = `${path}.work[${si}]`;
          if (!record(section) || !text(section.title, 300) || !Array.isArray(section.items) || !section.items.length || section.items.length > 100) { errors.push(`${sp}: expected a title and 1–100 items`); return; }
          keys(section, ["title", "items"], sp);
          section.items.forEach((item: unknown, ii: number) => {
            const ip = `${sp}.items[${ii}]`;
            if (!record(item) || !text(item.text, 2000)) { errors.push(`${ip}: text must contain 1–2000 characters`); return; }
            keys(item, ["text", "source"], ip);
            if (item.source === undefined) return;
            if (!record(item.source) || !text(item.source.path, 1000) || item.source.line !== undefined && !(Number.isInteger(item.source.line) && Number(item.source.line) > 0)) { errors.push(`${ip}: invalid source`); return; }
            keys(item.source, ["path", "line"], ip);
            if (!paths.has(item.source.path)) errors.push(`${ip}: ${item.source.path} is not a file of this map`);
          });
        });
      }
      if (!Array.isArray(step.actions) || step.actions.length > 100) { errors.push(`${path}: actions must be an array of at most 100 actions`); return; }
      step.actions.forEach((action, ai) => {
        const ap = `${path}.actions[${ai}]`;
        if (!record(action)) { errors.push(`${ap}: expected object`); return; }
        switch (action.type) {
          case "highlight-nodes": case "focus": case "reveal": case "dim-others": case "number-steps": case "highlight-impact":
            keys(action, ["type", "nodeIds"], ap); refs(action.nodeIds, nodes, ap); break;
          case "highlight-relationships":
            keys(action, ["type", "relationshipIds"], ap); refs(action.relationshipIds, edges, ap); break;
          case "show-evidence":
            keys(action, ["type", "evidenceIds"], ap); refs(action.evidenceIds, evidence, ap); break;
          case "annotate":
            keys(action, ["type", "nodeId", "text"], ap); refs([action.nodeId], nodes, ap);
            if (!text(action.text, 1000)) errors.push(`${ap}: annotation must contain 1–1000 characters`);
            break;
          default: errors.push(`${ap}: unsupported visual action`);
        }
      });
    });
  }
  return { valid: errors.length === 0, errors };
}
