import { costProblems, scenarioProblems, memoryProblems, setAsideProblems, signatureProblem, type RevimDocument } from "@revim/core";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateRevim(value: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { valid: false, errors: ["Document must be a JSON object"] };
  if (value.formatVersion !== "1.0") errors.push("formatVersion must be \"1.0\"");
  if (value.schema !== "https://revim.dev/schemas/revim.schema.json") {
    errors.push("schema must identify the Revim 1.0 schema");
  }
  if (!isRecord(value.project) || typeof value.project.name !== "string") {
    errors.push("project.name must be a string");
  }
  if (!Array.isArray(value.nodes)) errors.push("nodes must be an array");
  if (!Array.isArray(value.relationships)) errors.push("relationships must be an array");

  // Readers use these fields without looking twice, so a wrong type has to stop here.
  const optional = (item: Record<string, unknown>, path: string, fields: Record<string, "string" | "number" | "boolean">) => {
    for (const [key, type] of Object.entries(fields)) if (item[key] !== undefined && (typeof item[key] !== type || type === "number" && !Number.isFinite(item[key]))) errors.push(`${path}.${key} must be a ${type}`);
  };
  const texts = (items: unknown) => Array.isArray(items) && items.every(item => typeof item === "string");
  const source = (item: unknown, path: string) => {
    if (!isRecord(item)) { errors.push(`${path} must be an object`); return; }
    if (typeof item.path !== "string") errors.push(`${path}.path must be a string`);
    optional(item, path, { line: "number", symbol: "string", fingerprint: "string", relies: "string" });
    if (item.internals !== undefined && (!isRecord(item.internals) || !texts(Object.values(item.internals)))) errors.push(`${path}.internals must map names to text`);
  };
  if (isRecord(value.project)) optional(value.project, "project", { description: "string", map: "string" });
  if (value.annotations !== undefined && !Array.isArray(value.annotations)) errors.push("annotations must be an array");
  if (Array.isArray(value.annotations)) value.annotations.forEach((note, index) => {
    if (!isRecord(note)) { errors.push(`annotations[${index}] must be an object`); return; }
    if (typeof note.id !== "string" || typeof note.text !== "string") errors.push(`annotations[${index}] must have an id and a text`);
    optional(note, `annotations[${index}]`, { nodeId: "string" });
  });

  // The editor and the command line show these counts, so their shape has to hold.
  if (value.coverage !== undefined) {
    const counts = (list: unknown) => Array.isArray(list) && list.every(item => isRecord(item) && typeof item.language === "string" && Number.isInteger(item.files) && Number(item.files) >= 0 && (item.links === undefined || typeof item.links === "boolean"));
    const { coverage } = value;
    if (!isRecord(coverage) || !counts(coverage.read) || !counts(coverage.notRead) || [coverage.generated, coverage.limit].some(count => count !== undefined && !Number.isInteger(count))) errors.push("coverage must list languages with a number of files");
  }
  const nodeIds = new Set<string>();
  const evidenceIds = new Set<string>();
  const kinds = ["product", "feature", "component", "service", "data", "event", "external", "application", "system", "subfeature", "logic", "source"];
  const relationKinds = ["uses", "contains", "depends-on", "reads", "writes", "sends", "receives", "imports", "calls", "implements", "tests"];
  const certainty = ["confirmed", "inferred", "proposed", "unknown"];
  const tones = ["violet", "blue", "green", "teal", "cyan", "amber", "orange", "pink", "neutral"];
  const typed = (kind: unknown, known: string[]) => typeof kind === "string" && (known.includes(kind) || /^[a-z][a-z0-9.-]*:[a-z][a-z0-9.-]*$/i.test(kind));
  if (value.evidence !== undefined && !Array.isArray(value.evidence)) errors.push("evidence must be an array");
  if (Array.isArray(value.evidence)) value.evidence.forEach((item, index) => {
    if (!isRecord(item)) { errors.push(`evidence[${index}] must be an object`); return; }
    if (typeof item.id !== "string" || !item.id || evidenceIds.has(item.id)) errors.push(`evidence[${index}].id must be non-empty and unique`);
    else evidenceIds.add(item.id);
    if (!typed(item.kind, ["source", "test", "runtime", "revision", "annotation", "agent-report", "artifact"])) errors.push(`evidence[${index}].kind is invalid`);
    if (typeof item.summary !== "string") errors.push(`evidence[${index}].summary must be a string`);
    if (item.source !== undefined) source(item.source, `evidence[${index}].source`);
    optional(item, `evidence[${index}]`, { revision: "string", capturedAt: "string" });
  });
  const evidenceRefs = (refs: unknown, path: string) => {
    if (!Array.isArray(refs) || refs.some(id => typeof id !== "string" || !evidenceIds.has(id))) errors.push(`${path} must reference known evidence identities`);
  };
  if (Array.isArray(value.nodes)) {
    value.nodes.forEach((node, index) => {
      if (!isRecord(node)) {
        errors.push(`nodes[${index}] must be an object`);
        return;
      }
      if (typeof node.id !== "string" || node.id.length === 0) {
        errors.push(`nodes[${index}].id must be a non-empty string`);
      } else if (nodeIds.has(node.id)) {
        errors.push(`Duplicate node id: ${node.id}`);
      } else {
        nodeIds.add(node.id);
      }
      if (!typed(node.kind, kinds)) errors.push(`nodes[${index}].kind is invalid`);
      if (node.evidenceRefs !== undefined) evidenceRefs(node.evidenceRefs, `nodes[${index}].evidenceRefs`);
      if (node.claims !== undefined) {
        if (!Array.isArray(node.claims)) errors.push(`nodes[${index}].claims must be an array`);
        else node.claims.forEach((claim, ci) => {
          const path = `nodes[${index}].claims[${ci}]`;
          if (!isRecord(claim)) { errors.push(`${path} must be an object`); return; }
          if (!["desired", "documented", "detected", "built", "deployed", "observed", "verified"].includes(String(claim.plane))) errors.push(`${path}.plane is invalid`);
          if (!certainty.includes(String(claim.certainty))) errors.push(`${path}.certainty is invalid`);
          if (typeof claim.text !== "string") errors.push(`${path}.text must be a string`);
          evidenceRefs(claim.evidenceRefs, `${path}.evidenceRefs`);
          if (claim.certainty === "confirmed" && Array.isArray(claim.evidenceRefs) && !claim.evidenceRefs.length) errors.push(`${path}: confirmed claims require evidence`);
        });
      }
      optional(node, `nodes[${index}]`, { summary: "string", verified: "string", domain: "string" });
      if (node.tags !== undefined && !texts(node.tags)) errors.push(`nodes[${index}].tags must contain strings`);
      if (node.sources !== undefined && !Array.isArray(node.sources)) errors.push(`nodes[${index}].sources must be an array`);
      if (Array.isArray(node.sources)) node.sources.forEach((item, at) => source(item, `nodes[${index}].sources[${at}]`));
      if (typeof node.title !== "string") errors.push(`nodes[${index}].title must be a string`);
      if (!isRecord(node.position) ||
          typeof node.position.x !== "number" || !Number.isFinite(node.position.x) ||
          typeof node.position.y !== "number" || !Number.isFinite(node.position.y)) {
        errors.push(`nodes[${index}].position must contain numeric x and y values`);
      }
      if (node.presentation !== undefined) {
        const style = node.presentation;
        const path = `nodes[${index}].presentation`;
        if (!isRecord(style)) errors.push(`${path} must be an object`);
        else {
          for (const key of ["title", "summary", "icon"]) if (style[key] !== undefined && typeof style[key] !== "string") errors.push(`${path}.${key} must be a string`);
          if (style.tone !== undefined && !tones.includes(String(style.tone))) errors.push(`${path}.tone is invalid`);
        }
      }
    });
  }
  if (Array.isArray(value.nodes)) {
    const parents = new Map<string, string>();
    value.nodes.forEach((node, index) => {
      if (!isRecord(node) || node.parentId === undefined) return;
      if (typeof node.parentId !== "string" || !nodeIds.has(node.parentId) || node.parentId === node.id) errors.push(`nodes[${index}].parentId must reference a different known node`);
      else if (typeof node.id === "string") parents.set(node.id, node.parentId);
    });
    for (const id of parents.keys()) {
      const seen = new Set<string>();
      let cursor: string | undefined = id;
      while (cursor !== undefined) {
        if (seen.has(cursor)) { errors.push(`Containment cycle involving ${id}`); break; }
        seen.add(cursor); cursor = parents.get(cursor);
      }
    }
  }
  const relationshipIds = new Set<string>();
  if (Array.isArray(value.relationships)) {
    value.relationships.forEach((relationship, index) => {
      if (!isRecord(relationship)) {
        errors.push(`relationships[${index}] must be an object`);
        return;
      }
      if (typeof relationship.id !== "string" || !relationship.id || relationshipIds.has(relationship.id)) errors.push(`relationships[${index}].id must be non-empty and unique`);
      else relationshipIds.add(relationship.id);
      if (!typed(relationship.kind, relationKinds)) errors.push(`relationships[${index}].kind is invalid`);
      optional(relationship, `relationships[${index}]`, { label: "string" });
      if (relationship.certainty !== undefined && !certainty.includes(String(relationship.certainty))) errors.push(`relationships[${index}].certainty is invalid`);
      if (relationship.evidenceRefs !== undefined) evidenceRefs(relationship.evidenceRefs, `relationships[${index}].evidenceRefs`);
      if (typeof relationship.source !== "string" || !nodeIds.has(relationship.source)) {
        errors.push(`relationships[${index}].source references an unknown node`);
      }
      if (typeof relationship.target !== "string" || !nodeIds.has(relationship.target)) {
        errors.push(`relationships[${index}].target references an unknown node`);
      }
    });
  }
  if (value.vision !== undefined) {
    const { vision } = value;
    if (!isRecord(vision)) errors.push("vision must be an object");
    else {
      if (typeof vision.statement !== "string" || !vision.statement) errors.push("vision.statement must be a non-empty string");
      if (!["approved", "suggested"].includes(String(vision.approval))) errors.push("vision.approval is invalid");
      if (typeof vision.statedBy !== "string") errors.push("vision.statedBy must be a string");
      if (vision.budget !== undefined && typeof vision.budget !== "string") errors.push("vision.budget must be a string");
      if (vision.resources !== undefined && !texts(vision.resources)) errors.push("vision.resources must contain strings");
      if (signatureProblem(vision.signature)) errors.push(`vision.${signatureProblem(vision.signature)}`);
    }
  }
  if (value.requirements !== undefined && !Array.isArray(value.requirements)) errors.push("requirements must be an array");
  if (Array.isArray(value.requirements)) {
    const ids = new Set(value.requirements.map(item => isRecord(item) ? item.id : undefined));
    const seen = new Set<unknown>();
    value.requirements.forEach((item, index) => {
      const path = `requirements[${index}]`;
      if (!isRecord(item)) { errors.push(`${path} must be an object`); return; }
      if (typeof item.id !== "string" || !item.id || seen.has(item.id)) errors.push(`${path}.id must be non-empty and unique`);
      seen.add(item.id);
      if (typeof item.title !== "string" || !item.title) errors.push(`${path}.title must be a non-empty string`);
      if (!["approved", "suggested"].includes(String(item.approval))) errors.push(`${path}.approval is invalid`);
      if (typeof item.requestedBy !== "string") errors.push(`${path}.requestedBy must be a string`);
      if (item.priority !== undefined && !["must", "should", "could"].includes(String(item.priority))) errors.push(`${path}.priority is invalid`);
      for (const key of ["purpose", "budget"]) if (item[key] !== undefined && typeof item[key] !== "string") errors.push(`${path}.${key} must be a string`);
      // Links may outlive the parts they name; a reader is told when one is lost.
      for (const key of ["nodeIds", "questions"]) if (item[key] !== undefined && !texts(item[key])) errors.push(`${path}.${key} must contain strings`);
      if (item.dependsOn !== undefined && (!Array.isArray(item.dependsOn) || item.dependsOn.some(id => !ids.has(id) || id === item.id))) errors.push(`${path}.dependsOn must reference other known requirements`);
      if (item.history !== undefined && (!Array.isArray(item.history) || !item.history.every(entry => isRecord(entry) && [entry.at, entry.by, entry.change].every(field => typeof field === "string")))) errors.push(`${path}.history is invalid`);
      if (signatureProblem(item.signature)) errors.push(`${path}.${signatureProblem(item.signature)}`);
      if (!Array.isArray(item.criteria)) { errors.push(`${path}.criteria must be an array`); return; }
      const criteria = new Set<unknown>();
      item.criteria.forEach((criterion, position) => {
        const at = `${path}.criteria[${position}]`;
        if (!isRecord(criterion)) { errors.push(`${at} must be an object`); return; }
        if (typeof criterion.id !== "string" || !criterion.id || criteria.has(criterion.id)) errors.push(`${at}.id must be non-empty and unique`);
        criteria.add(criterion.id);
        if (typeof criterion.text !== "string" || !criterion.text) errors.push(`${at}.text must be a non-empty string`);
        if (criterion.evidenceRefs !== undefined) evidenceRefs(criterion.evidenceRefs, `${at}.evidenceRefs`);
        if (criterion.result !== undefined && (!["passed", "failed"].includes(String(criterion.result)) || typeof criterion.checkedBy !== "string" || typeof criterion.checkedAt !== "string")) errors.push(`${at}.result must be passed or failed and say who checked it and when`);
        if (criterion.basis !== undefined && typeof criterion.basis !== "string") errors.push(`${at}.basis must be a string`);
        if (signatureProblem(criterion.signature)) errors.push(`${at}.${signatureProblem(criterion.signature)}`);
      });
    });
  }
  for (const [name, problemsOf] of [["costs", costProblems], ["scenarios", scenarioProblems], ["memory", memoryProblems], ["setAside", setAsideProblems]] as const) {
    const records = value[name], seen = new Set<unknown>();
    if (records !== undefined && !Array.isArray(records)) errors.push(`${name} must be an array`);
    if (Array.isArray(records)) records.forEach((item: unknown, index) => {
      errors.push(...problemsOf(item).map(problem => `${name}[${index}]: ${problem}`));
      if (!isRecord(item)) return;
      if (typeof item.id !== "string" || !item.id || seen.has(item.id)) errors.push(`${name}[${index}].id must be non-empty and unique`);
      seen.add(item.id);
    });
  }
  if (value.views !== undefined && !Array.isArray(value.views)) errors.push("views must be an array");
  if (Array.isArray(value.views)) {
    const viewIds = new Set<string>();
    value.views.forEach((view, index) => {
      if (!isRecord(view)) { errors.push(`views[${index}] must be an object`); return; }
      if (typeof view.id !== "string" || !view.id || viewIds.has(view.id)) errors.push(`views[${index}].id must be non-empty and unique`);
      else viewIds.add(view.id);
      if (typeof view.name !== "string") errors.push(`views[${index}].name must be a string`);
      // A view may outlive the node it pointed at, so a missing scope is tolerated and handled by hosts.
      if (view.scopeId !== undefined && typeof view.scopeId !== "string") errors.push(`views[${index}].scopeId must be a string`);
    });
  }
  return { valid: errors.length === 0, errors };
}

/** One wrong field can repeat in thousands of parts. */
const listed = (errors: string[], limit = 20) => [...errors.slice(0, limit), ...(errors.length > limit ? [`and ${errors.length - limit} more`] : [])].join("\n- ");

export function parseRevim(text: string): RevimDocument {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON: ${(error as Error).message}`);
  }
  const result = validateRevim(value);
  if (!result.valid) throw new Error(`Invalid Revim document:\n- ${listed(result.errors)}`);
  return value as RevimDocument;
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (isRecord(value)) {
    return Object.keys(value).sort().reduce<Record<string, unknown>>((result, key) => {
      result[key] = stable(value[key]);
      return result;
    }, {});
  }
  return value;
}

const LINE = 140;
/** Values that fit on one line stay on one line, which keeps files small and version-control diffs readable. */
function print(value: unknown, indent: string): string {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  if (!Object.keys(value).length) return Array.isArray(value) ? "[]" : "{}";
  if (indent.length >= 4) { const flat = JSON.stringify(value); if (flat.length + indent.length <= LINE) return flat; }
  const inner = `${indent}  `;
  const parts = Array.isArray(value) ? value.map(item => inner + print(item, inner))
    : Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => `${inner}${JSON.stringify(key)}: ${print(item, inner)}`);
  return Array.isArray(value) ? `[\n${parts.join(",\n")}\n${indent}]` : `{\n${parts.join(",\n")}\n${indent}}`;
}

export function serializeRevim(document: RevimDocument): string {
  const result = validateRevim(document);
  if (!result.valid) throw new Error(`Invalid Revim document:\n- ${listed(result.errors)}`);
  return `${print(stable(document), "")}\n`;
}

export function createEmptyRevim(projectName: string): RevimDocument {
  return {
    schema: "https://revim.dev/schemas/revim.schema.json",
    formatVersion: "1.0",
    project: { name: projectName },
    nodes: [],
    relationships: [],
    views: []
  };
}
