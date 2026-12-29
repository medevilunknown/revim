// Edits to the map requested by a coding agent, a connected model or a script. Input is untrusted.
import { GraphIndex } from "./graph.js";
import { layeredLayout } from "./layout.js";
import { repairReferences } from "./patch.js";
import { AMOUNT_FIELDS, newCostProblems, type CostKind, type RevimCost } from "./costs.js";
import { MAX_SCENARIOS, MAX_USES, newScenarioProblems, plainNumber, type RevimScenario, type ScenarioUse } from "./scenarios.js";
import { memoryStatus, newMemoryProblems, type MemoryKind, type RevimMemory } from "./memory.js";
import { newSetAsideProblems, type RevimSetAside } from "./setaside.js";
import { criterionTests, isInCode, requirementBasis, type RevimPriority, type RevimRequirement } from "./vision.js";
import type { RevimCertainty, RevimClaim, RevimDocument, RevimKind, RevimNode, RevimPlane, RevimRelationship, RevimTone, SourceReference } from "./index.js";

/** The complete set of changes. There is deliberately no operation that touches source code or runs anything. */
export type GraphEdit =
  | { op: "add_node"; id?: string; title: string; kind?: RevimKind; summary?: string; parentId?: string; sources?: SourceReference[]; planned?: boolean }
  | { op: "update_node"; id: string; title?: string; summary?: string; kind?: RevimKind; parentId?: string | null; tone?: RevimTone; planned?: boolean }
  | { op: "remove_node"; id: string }
  | { op: "connect"; source: string; target: string; kind?: RevimRelationship["kind"]; label?: string; planned?: boolean; evidenceRefs?: string[] }
  | { op: "disconnect"; id: string }
  | { op: "set_claim"; id: string; plane: RevimPlane; certainty: RevimCertainty; text: string; evidenceRefs?: string[] }
  | { op: "annotate"; id?: string; text: string }
  | { op: "remove_annotation"; id: string }
  | { op: "describe_project"; name?: string; description?: string }
  | { op: "arrange"; scopeId?: string | null }
  | { op: "set_vision"; text: string; budget?: string; resources?: string[] }
  | { op: "add_requirement"; id?: string; title: string; text?: string; priority?: RevimPriority; criteria?: string[]; nodeIds?: string[]; dependsOn?: string[]; budget?: string; questions?: string[] }
  | { op: "update_requirement"; id: string; title?: string; text?: string; priority?: RevimPriority; criteria?: string[]; dependsOn?: string[]; budget?: string; questions?: string[]; approved?: boolean }
  | { op: "remove_requirement"; id: string }
  | { op: "link_requirement"; id: string; nodeIds: string[]; unlink?: boolean }
  | { op: "check_criterion"; id: string; criterionId: string; result?: "passed" | "failed" | "unchecked"; sources?: SourceReference[] }
  | ({ op: "add_cost"; id?: string; title: string; kind: CostKind; nodeIds?: string[] } & CostFields)
  | ({ op: "update_cost"; id: string; title?: string; kind?: CostKind; nodeIds?: string[]; approved?: boolean } & CostFields)
  | { op: "remove_cost"; id: string }
  | { op: "add_scenario"; id?: string; title: string; text?: string; people?: string; uses?: ScenarioUse[]; without?: string[] }
  | { op: "update_scenario"; id: string; title?: string; text?: string; people?: string; uses?: ScenarioUse[]; without?: string[]; approved?: boolean }
  | { op: "remove_scenario"; id: string }
  | ({ op: "add_memory"; id?: string; kind: MemoryKind; text: string } & MemoryFields)
  | ({ op: "update_memory"; id: string; kind?: MemoryKind; text?: string; approved?: boolean; stillTrue?: boolean } & MemoryFields)
  | { op: "remove_memory"; id: string }
  | { op: "set_aside"; id: string; kind: string; path?: string; basis?: string; why: string }
  | { op: "reopen"; id: string };
interface MemoryFields { why?: string; source?: string; nodeIds?: string[]; replaces?: string[] }
/** `text` says how a share, an estimate or a forecast was worked out. */
interface CostFields { provider?: string; amount?: string; currency?: string; per?: string; region?: string; allowance?: string; minimum?: string; source?: string; checkedAt?: string; text?: string }

export interface EditOptions {
  /** A person can approve requirements and confirm results. Everyone else can only suggest. Defaults to "agent". */
  actor?: "person" | "agent";
  /** Who asked for the change, for example "Claude Code". Shown to the reader. */
  author: string;
  reason: string;
  now?: Date;
}
export interface EditResult {
  document?: RevimDocument;
  /** One plain sentence for each applied edit, in order. */
  changes: string[];
  errors: string[];
}

/** JSON Schema for one edit, shared by every surface that accepts edits from a model. */
const text = (description: string, maxLength: number) => ({ type: "string", description, maxLength });
const list = (description: string) => ({ type: "array", description, items: { type: "string", maxLength: 500 } });
const KINDS = ["feature", "subfeature", "component", "service", "data", "event", "external", "application", "system", "logic"];
export const GRAPH_EDIT_SCHEMA = {
  type: "object",
  required: ["op"],
  additionalProperties: false,
  properties: {
    op: { type: "string", enum: ["add_node", "update_node", "remove_node", "connect", "disconnect", "set_claim", "annotate", "remove_annotation", "describe_project", "arrange", "set_vision", "add_requirement", "update_requirement", "remove_requirement", "link_requirement", "check_criterion", "add_cost", "update_cost", "remove_cost", "add_scenario", "update_scenario", "remove_scenario", "add_memory", "update_memory", "remove_memory"] },
    id: text("Node id (add_node: optional new id; update_node, remove_node, set_claim, annotate), connection id (disconnect) or annotation id (remove_annotation), requirement id (requirement operations) cost id (cost operations), scenario id (scenario operations) or note id (memory operations)", 300),
    title: text("Short name", 120),
    summary: text("One or two plain sentences on what it does", 1000),
    kind: text(`Node kind, one of: ${KINDS.join(", ")}. For connect: uses, depends-on, reads, writes, sends, receives, calls, implements, tests. For add_cost: recorded (from an invoice), price (what a provider asks for one unit), allocated, estimated, forecast, or unknown (no amount). For add_memory: decision, rule, fact (learned about this code) or failed (tried and did not work)`, 80),
    parentId: { type: ["string", "null"], description: "Containing node id. null moves the node to the top level" },
    sources: { type: "array", maxItems: 50, description: "Source files, relative to the project", items: { type: "object", required: ["path"], additionalProperties: false, properties: { path: { type: "string", maxLength: 500 }, line: { type: "integer", minimum: 1 }, symbol: { type: "string", maxLength: 200 } } } },
    planned: { type: "boolean", description: "true when this does not exist in the code yet" },
    tone: { type: "string", enum: ["violet", "blue", "green", "teal", "cyan", "amber", "orange", "pink", "neutral"] },
    source: text("connect: id of the node that depends, calls or sends. add_cost: where you read the amount, as an https address or the name of an invoice. Never from memory. add_memory: where this was learned, such as a test run or a commit", 300),
    target: text("connect: id of the node it depends on, calls or sends to", 300),
    label: text("Short text shown with the connection", 120),
    evidenceRefs: { type: "array", maxItems: 100, items: { type: "string" }, description: "Existing evidence ids" },
    plane: { type: "string", enum: ["desired", "documented", "built", "deployed", "observed", "verified"] },
    certainty: { type: "string", enum: ["confirmed", "inferred", "proposed", "unknown"] },
    text: text("Claim or note text; set_vision: what the product should do and for whom; requirements: why it matters; costs: how a share, estimate or forecast was worked out; add_memory: the decision, rule, fact or failed attempt in one or two sentences", 4000),
    why: text("add_memory: the reason, in a sentence", 1000),
    name: text("Project name", 120),
    description: text("What the project is for", 1000),
    priority: { type: "string", enum: ["must", "should", "could"] },
    criteria: { ...list("Acceptance criteria. Each is one observable result, for example: a signed-out reader sees the sign-in page"), maxItems: 30 },
    dependsOn: { ...list("Ids of requirements that must be met first"), maxItems: 50 },
    questions: { ...list("What is still undecided"), maxItems: 30 },
    budget: text("Limit in the person's own words", 300),
    resources: { ...list("Tools, subscriptions, hardware and skills the person said they have"), maxItems: 50 },
    nodeIds: { ...list("Parts of the map that fulfil the requirement, that the cost pays for, or that the note is about. A fact or failed attempt needs at least one"), maxItems: 100 },
    unlink: { type: "boolean", description: "link_requirement: true removes the links instead" },
    criterionId: text("check_criterion: id of the criterion", 300),
    result: { type: "string", enum: ["passed", "failed", "unchecked"], description: "check_criterion: only a person can record passed" },
    approved: { type: "boolean", description: "update_requirement, update_cost, update_scenario and update_memory: only a person can approve" },
    stillTrue: { type: "boolean", description: "update_memory: a person looked again after the code changed and the note still holds" },
    replaces: { ...list("add_memory: ids of notes that this one contradicts. They keep counting until a person approves this one"), maxItems: 20 },
    provider: text("Who charges for it", 120),
    amount: text("Exact amount as text, such as \"25.00\". Leave it out when the cost is unknown", 24),
    currency: text("Three-letter code, such as USD", 3),
    per: text("What the amount buys: month, year, once, 1,000 minutes", 60),
    region: text("Where the price applies", 80),
    allowance: text("What is free before charges start", 200),
    minimum: text("Smallest charge", 200),
    people: text("add_scenario: how many people use it, as a whole number", 20),
    uses: { type: "array", maxItems: MAX_USES, description: "add_scenario: how much of each recorded price is used in a month. Quantities are assumptions, so say in why where each comes from", items: { type: "object", required: ["costId", "units"], additionalProperties: false, properties: { costId: { type: "string", maxLength: 300, description: "Id of a cost of kind price" }, units: { type: "string", maxLength: 24, description: "Units a month in the unit of the price, such as \"40000\" for a price per 1,000 minutes" }, upTo: { type: "string", maxLength: 24, description: "The most it could be" }, each: { type: "boolean", description: "true when units are for each person" }, why: { type: "string", maxLength: 500 } } } },
    without: { ...list("add_scenario: ids of recorded costs that would not exist in this scenario"), maxItems: 100 },
    checkedAt: text("Day you read the amount from its source, as YYYY-MM-DD", 10),
    scopeId: { type: ["string", "null"], description: "arrange: the group whose contents to lay out; null or omitted for the top level" }
  }
} as const;

/** What only a person can do in Revim itself. Agents are not offered these. */
const PERSON_OPS = ["set_aside", "reopen"], PERSON_FIELDS = { path: text("Path of the file", 1000), basis: text("Version of the file", 100) };
export const MAX_EDITS = 200;
const GENERATED_EDGE = /^(?:import|code-use|group-dependency|source-ref|request|data-access|table-reference|table-definition):/;
const PLANES = ["desired", "documented", "built", "deployed", "observed", "verified"];
const CERTAINTIES = GRAPH_EDIT_SCHEMA.properties.certainty.enum as readonly string[];
const NODE_KINDS = [...KINDS, "product", "source"];
const EDGE_KINDS = ["uses", "contains", "depends-on", "reads", "writes", "sends", "receives", "imports", "calls", "implements", "tests"];
const CARD = { width: 264, height: 196 };
const namespaced = (kind: string) => /^[a-z][a-z0-9.-]*:[a-z][a-z0-9.-]*$/i.test(kind);
const slug = (title: string) => title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "part";

/** Rejects wrong types, unknown fields and oversized text before an edit is interpreted. */
function shapeErrors(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return ["expected an object"];
  const errors: string[] = [];
  const known: Record<string, unknown> = PERSON_OPS.includes(String((value as { op?: unknown }).op)) ? { ...GRAPH_EDIT_SCHEMA.properties, ...PERSON_FIELDS, op: { type: "string" } } : GRAPH_EDIT_SCHEMA.properties;
  const properties = known as Record<string, { type: string | string[]; enum?: string[]; maxLength?: number; maxItems?: number }>;
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    const rule = Object.hasOwn(properties, key) ? properties[key] : undefined;
    if (!rule) { errors.push(`unknown field ${key}`); continue; }
    const actual = item === null ? "null" : Array.isArray(item) ? "array" : typeof item;
    if (![rule.type].flat().includes(actual)) errors.push(`${key} must be ${[rule.type].flat().join(" or ")}`);
    else if (rule.enum && !rule.enum.includes(item as string)) errors.push(`${key} must be one of ${rule.enum.join(", ")}`);
    else if (rule.maxLength && (item as string).length > rule.maxLength) errors.push(`${key} is longer than ${rule.maxLength} characters`);
    else if (rule.maxItems && (item as unknown[]).length > rule.maxItems) errors.push(`${key} has more than ${rule.maxItems} items`);
  }
  const { sources, evidenceRefs } = value as { sources?: unknown; evidenceRefs?: unknown };
  if (Array.isArray(evidenceRefs) && evidenceRefs.some(ref => typeof ref !== "string")) errors.push("evidenceRefs must contain strings");
  for (const key of ["criteria", "dependsOn", "questions", "resources", "nodeIds", "replaces", "without"]) {
    const items = (value as Record<string, unknown>)[key];
    if (Array.isArray(items) && items.some(item => typeof item !== "string" || !item.trim() || item.length > 500)) errors.push(`${key} must contain text of 1 to 500 characters`);
  }
  const { uses } = value as { uses?: unknown };
  if (Array.isArray(uses)) for (const use of uses) {
    const rules = GRAPH_EDIT_SCHEMA.properties.uses.items.properties as Record<string, { type: string; maxLength?: number }>;
    if (typeof use !== "object" || use === null || Array.isArray(use)) { errors.push("each quantity must be an object"); continue; }
    for (const [key, item] of Object.entries(use)) {
      const rule = Object.hasOwn(rules, key) ? rules[key] : undefined;
      if (!rule) errors.push(`unknown field ${key} in uses`);
      else if (item !== undefined && (typeof item !== rule.type || (rule.maxLength && (item as string).length > rule.maxLength))) errors.push(`${key} must be a ${rule.type}${rule.maxLength ? ` of at most ${rule.maxLength} characters` : ""}`);
    }
    for (const key of ["costId", "units"]) if (typeof (use as Record<string, unknown>)[key] !== "string") errors.push(`each quantity needs ${key}`);
  }
  if (Array.isArray(sources)) for (const source of sources) {
    const { path, line, symbol } = (source ?? {}) as SourceReference;
    if (typeof path !== "string" || !path || path.length > 500 || /^(?:[\\/]|[a-z]:)/i.test(path) || path.split(/[\\/]/).includes("..") || path.includes("\0")) errors.push("each source needs a path inside the project");
    if (line !== undefined && (!Number.isInteger(line) || line < 1)) errors.push("source line must be a positive integer");
    if (symbol !== undefined && typeof symbol !== "string") errors.push("source symbol must be text");
  }
  return errors;
}

/**
 * Applies a batch of edits, or none of them. What the analyzer detected stays authoritative: detected parts can be
 * renamed, described and regrouped, but not deleted, and nobody can mark a statement confirmed without evidence.
 */
export function applyEdits(document: RevimDocument, edits: unknown, options: EditOptions): EditResult {
  if (!Array.isArray(edits) || !edits.length) return { changes: [], errors: ["edits must be a non-empty array"] };
  if (edits.length > MAX_EDITS) return { changes: [], errors: [`at most ${MAX_EDITS} edits are allowed at once`] };
  const next = JSON.parse(JSON.stringify(document)) as RevimDocument;
  const errors: string[] = [];
  const changes: string[] = [];
  const nodes = new Map(next.nodes.map(node => [node.id, node]));
  const existing = new Map((next.evidence ?? []).map(item => [item.id, item]));
  const generated = (node: RevimNode) => node.tags?.includes("auto-generated") ?? false;
  const nameOf = (node: RevimNode) => node.presentation?.title ?? node.title;
  const now = options.now ?? new Date();
  const author = options.author.trim().slice(0, 80) || "An AI agent";
  let reportId = `agent-report:${now.getTime()}`;
  for (let suffix = 2; existing.has(reportId); suffix += 1) reportId = `agent-report:${now.getTime()}-${suffix}`;
  let reported = false;
  const report = () => { reported = true; return reportId; };
  /** Reports by an agent are not proof, so they cannot support a confirmed statement on their own. */
  const evidenceProblem = (refs: string[] | undefined, certainty: string): string | undefined => {
    const missing = (refs ?? []).find(ref => !existing.has(ref));
    if (missing) return `unknown evidence ${missing}`;
    if (certainty === "confirmed" && !(refs ?? []).some(ref => existing.get(ref)!.kind !== "agent-report")) return "a confirmed claim needs evidenceRefs from source, a test or a run; use inferred instead";
    return undefined;
  };
  const newcomers: RevimNode[] = [];
  const person = options.actor === "person";
  const requirements = new Map((next.requirements ?? []).map(item => [item.id, item]));
  const costs = new Map((next.costs ?? []).map(item => [item.id, item]));
  const scenarios = new Map((next.scenarios ?? []).map(item => [item.id, item]));
  const memory = new Map((next.memory ?? []).map(item => [item.id, item]));
  const setAside = new Map((next.setAside ?? []).map(item => [item.id, item]));
  const log = (requirement: RevimRequirement, change: string) => { requirement.history = [...(requirement.history ?? []), { at: now.toISOString(), by: author, change: change.slice(0, 300) }].slice(-50); };
  /** Criteria keep their identity and result while their wording is unchanged. */
  const criteriaFrom = (texts: string[], current: RevimRequirement["criteria"]): RevimRequirement["criteria"] => {
    const left = [...current];
    const used = new Set(current.map(item => item.id));
    return [...new Set(texts.map(item => item.trim()))].map(item => {
      const at = left.findIndex(old => old.text === item);
      if (at >= 0) return left.splice(at, 1)[0];
      let number = 1;
      while (used.has(`criterion-${number}`)) number += 1;
      used.add(`criterion-${number}`);
      return { id: `criterion-${number}`, text: item };
    });
  };

  edits.forEach((raw, position) => {
    const fail = (message: string) => { errors.push(`edits[${position}]: ${message}`); };
    const problems = shapeErrors(raw);
    if (problems.length) { problems.forEach(fail); return; }
    const edit = raw as GraphEdit;
    const need = (id: string | undefined, field = "id"): RevimNode | undefined => {
      const node = id === undefined ? undefined : nodes.get(id);
      if (!node) fail(id === undefined ? `${field} is required` : `no node has the id ${id}`);
      return node;
    };
    const validParent = (id: string, child?: RevimNode): boolean => {
      if (!nodes.has(id)) { fail(`no node has the id ${id}`); return false; }
      const seen = new Set<string>();
      for (let cursor: string | undefined = id; cursor && !seen.has(cursor); cursor = nodes.get(cursor)?.parentId) {
        if (cursor === child?.id) { fail(`${child.id} cannot be placed inside itself`); return false; }
        seen.add(cursor);
      }
      return true;
    };
    const needRequirement = (id: string | undefined): RevimRequirement | undefined => {
      const requirement = id === undefined ? undefined : requirements.get(id);
      if (!requirement) fail(id === undefined ? "id is required" : `no requirement has the id ${id}`);
      return requirement;
    };
    /** What a person approved stays as they approved it. */
    const settled = (requirement: RevimRequirement) => !person && requirement.approval === "approved" && (fail(`a person approved "${requirement.title}", so it cannot be reworded or removed here. Add a question, or suggest a new requirement`), true);
    const knownRequirements = (ids: string[], own?: string) => {
      const wrong = ids.find(id => !requirements.has(id) || id === own);
      if (wrong !== undefined) fail(wrong === own ? "a requirement cannot depend on itself" : `no requirement has the id ${wrong}`);
      return wrong === undefined;
    };
    const needCost = (id: string | undefined): RevimCost | undefined => {
      const cost = id === undefined ? undefined : costs.get(id);
      if (!cost) fail(id === undefined ? "id is required" : `no cost has the id ${id}`);
      else if (!person && cost.approval === "approved") fail(`a person approved the cost "${cost.title}", so it cannot be changed here. Suggest a new one instead`);
      else return cost;
      return undefined;
    };
    /** Writes the given fields into a cost, and reports what is wrong with the result. An empty field is cleared. */
    const fillCost = (cost: RevimCost, from: CostFields & { title?: string; kind?: CostKind; nodeIds?: string[] }): boolean => {
      const { op: _op, id: _id, approved: _approved, text: workedOut, nodeIds, ...fields } = from as typeof from & { op?: string; id?: string; approved?: boolean };
      const stray = Object.keys(fields).find(key => key !== "title" && key !== "kind" && key !== "provider" && !(AMOUNT_FIELDS as readonly string[]).includes(key));
      if (stray) { fail(`${stray} does not belong to a cost`); return false; }
      const target = cost as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries({ ...fields, workedOut })) if (value !== undefined) { if (value.trim()) target[key] = value.trim(); else delete target[key]; }
      if (nodeIds) { if (nodeIds.length) cost.nodeIds = [...new Set(nodeIds)]; else delete cost.nodeIds; }
      const missing = nodeIds?.find(id => !nodes.has(id)), problems = newCostProblems(cost, now);
      if (missing) problems.push(`no node has the id ${missing}`);
      problems.forEach(fail);
      return !problems.length;
    };
    const needScenario = (id: string | undefined): RevimScenario | undefined => {
      const scenario = id === undefined ? undefined : scenarios.get(id);
      if (!scenario) fail(id === undefined ? "id is required" : `no scenario has the id ${id}`);
      else if (!person && scenario.approval === "approved") fail(`a person approved the scenario "${scenario.title}", so it cannot be changed here. Suggest a new one instead`);
      else return scenario;
      return undefined;
    };
    /** Writes the given fields into a scenario, and reports what is wrong with the result. An empty field is cleared. */
    const fillScenario = (scenario: RevimScenario, from: { title?: string; text?: string; people?: string; uses?: ScenarioUse[]; without?: string[] }): boolean => {
      const number = (text: string) => plainNumber(text) ?? "not a number";
      for (const key of ["title", "text"] as const) if (from[key] !== undefined) { if (from[key].trim() || key === "title") scenario[key] = from[key].trim(); else delete scenario[key]; }
      if (from.people !== undefined) { if (from.people.trim()) scenario.people = number(from.people); else delete scenario.people; }
      if (from.uses) scenario.uses = from.uses.map(use => ({ costId: use.costId, units: number(use.units), ...(use.upTo?.trim() ? { upTo: number(use.upTo) } : {}), ...(use.each ? { each: true } : {}), ...(use.why?.trim() ? { why: use.why.trim() } : {}) }));
      if (from.without) { if (from.without.length) scenario.without = [...new Set(from.without)]; else delete scenario.without; }
      // A price that was removed since is reported beside the result. It must not block other changes.
      const known = new Map(costs);
      if (!from.uses && !from.without) for (const id of [...scenario.uses.map(use => use.costId), ...(scenario.without ?? [])]) if (!known.has(id)) known.set(id, { id, title: id, kind: "price", approval: "suggested", statedBy: "" });
      const problems = newScenarioProblems(scenario, known);
      problems.forEach(fail);
      return !problems.length;
    };
    const needNote = (id: string | undefined): RevimMemory | undefined => {
      const note = id === undefined ? undefined : memory.get(id);
      if (!note) fail(id === undefined ? "id is required" : `no note has the id ${id}`);
      else if (!person && note.approval === "approved") fail("a person approved this note, so it cannot be changed here. If it is wrong, suggest a new one with replaces");
      else return note;
      return undefined;
    };
    /** Writes the given fields into a note, and reports what is wrong with the result. An empty field is cleared. */
    const fillNote = (note: RevimMemory, from: MemoryFields & { kind?: MemoryKind; text?: string }): boolean => {
      const { op: _op, id: _id, approved: _approved, stillTrue: _still, nodeIds, replaces, ...fields } = from as typeof from & { op?: string; id?: string; approved?: boolean; stillTrue?: boolean };
      const stray = Object.keys(fields).find(key => !["kind", "text", "why", "source"].includes(key));
      if (stray) { fail(`${stray} does not belong to a note`); return false; }
      const target = note as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(fields)) if (value !== undefined) { if (value.trim()) target[key] = value.trim(); else delete target[key]; }
      for (const [key, value] of [["nodeIds", nodeIds], ["replaces", replaces]] as const) if (value) { if (value.length) note[key] = [...new Set(value)]; else delete note[key]; }
      const missing = nodeIds?.find(id => !nodes.has(id)), unknown = replaces?.find(id => id === note.id || !memory.has(id)), problems = newMemoryProblems(note);
      if (missing) problems.push(`no node has the id ${missing}`);
      if (unknown) problems.push(unknown === note.id ? "a note cannot replace itself" : `no note has the id ${unknown}`);
      problems.forEach(fail);
      return !problems.length;
    };
    /** Ties a note to its parts as they are now. */
    const settleNote = (note: RevimMemory) => { if (note.nodeIds) note.basis = requirementBasis(new GraphIndex(next), note.nodeIds); else delete note.basis; };
    switch (edit.op) {
      case "add_memory": {
        if (edit.id !== undefined && (!edit.id.trim() || memory.has(edit.id))) return fail(`the id ${edit.id} is already used or empty`);
        const base = `memory:${slug((edit.text ?? "").split(/\s+/).slice(0, 6).join(" "))}`;
        let id = edit.id ?? base;
        for (let suffix = 2; memory.has(id); suffix += 1) id = `${base}-${suffix}`;
        const note: RevimMemory = { id, kind: edit.kind, text: "", approval: person ? "approved" : "suggested", statedBy: author, statedAt: now.toISOString() };
        if (!fillNote(note, edit)) return;
        settleNote(note);
        memory.set(id, note);
        changes.push(`${person ? "Remembered" : "Suggested to remember"}: ${note.text.slice(0, 120)} (${id}).`);
        return;
      }
      case "update_memory": {
        const note = needNote(edit.id);
        if (!note) return;
        if ((edit.approved !== undefined || edit.stillTrue !== undefined) && !person) return fail("only a person can approve a note or say that it still holds");
        const { op: _op, id: _id, ...given } = edit;
        if (!Object.values(given).some(value => value !== undefined)) return fail("nothing to update");
        const looked = edit.stillTrue === true || edit.approved === true || edit.text !== undefined;
        if (edit.nodeIds && !looked && note.nodeIds && memoryStatus(new GraphIndex(next), note).changed) return fail("the code changed since this was written. Say first whether it still holds, with stillTrue");
        if (edit.stillTrue && (edit.nodeIds ?? note.nodeIds ?? []).some(id => !nodes.has(id))) return fail("a part it is about is gone. Link the part that took its place");
        if (!fillNote(note, edit)) return;
        if (looked || edit.nodeIds) settleNote(note);
        if (looked) note.statedAt = now.toISOString();
        if (edit.text !== undefined) note.statedBy = author;
        if (edit.approved !== undefined) { note.approval = edit.approved ? "approved" : "suggested"; if (!edit.approved) delete note.signature; }
        changes.push(`${edit.approved ? "Approved" : edit.stillTrue ? "Confirmed again" : "Changed"} the note: ${note.text.slice(0, 120)}.`);
        return;
      }
      case "remove_memory": {
        const note = needNote(edit.id);
        if (!note) return;
        memory.delete(note.id);
        for (const other of memory.values()) if (other.replaces?.includes(note.id)) { other.replaces = other.replaces.filter(id => id !== note.id); if (!other.replaces.length) delete other.replaces; }
        changes.push(`Forgot the note: ${note.text.slice(0, 120)}.`);
        return;
      }
      case "set_aside": {
        if (!person) return fail("only a person can set a finding aside, in Revim");
        const item = { id: edit.id, rule: edit.kind, ...(edit.path === undefined ? {} : { path: edit.path }), ...(edit.basis === undefined ? {} : { basis: edit.basis }), reason: (edit.why ?? "").trim(), statedBy: author, statedAt: now.toISOString() } as RevimSetAside, problems = newSetAsideProblems(item);
        if (problems.length) { problems.forEach(fail); return; }
        setAside.set(item.id, item);
        changes.push(`Set a finding aside: ${item.reason.slice(0, 120)}.`);
        return;
      }
      case "reopen": {
        if (!person) return fail("only a person can reopen a finding, in Revim");
        if (!setAside.delete(edit.id)) return fail(edit.id === undefined ? "id is required" : `nothing was set aside with the id ${edit.id}`);
        changes.push("Reopened a finding.");
        return;
      }
      case "add_cost": {
        if (edit.id !== undefined && (!edit.id.trim() || costs.has(edit.id))) return fail(`the id ${edit.id} is already used or empty`);
        const base = `cost:${slug(edit.title ?? "")}`;
        let id = edit.id ?? base;
        for (let suffix = 2; costs.has(id); suffix += 1) id = `${base}-${suffix}`;
        const cost: RevimCost = { id, title: "", kind: edit.kind, approval: person ? "approved" : "suggested", statedBy: author };
        if (!fillCost(cost, edit)) return;
        costs.set(id, cost);
        changes.push(`${person ? "Added" : "Suggested"} the cost ${cost.title} (${id}).`);
        return;
      }
      case "update_cost": {
        const cost = needCost(edit.id);
        if (!cost) return;
        if (edit.approved !== undefined && !person) return fail("only a person can approve a cost");
        const { op: _op, id: _id, ...given } = edit;
        if (!Object.values(given).some(value => value !== undefined)) return fail("nothing to update");
        const toUnknown = edit.kind === "unknown" && cost.kind !== "unknown";
        const restated = (["kind", "amount", "currency", "per"] as const).some(key => edit[key] !== undefined && edit[key].trim() !== cost[key]);
        if (restated && !toUnknown && (edit.source === undefined || edit.checkedAt === undefined)) return fail("a new amount needs the source and the date it was read, not those of the old one");
        if (toUnknown) for (const key of AMOUNT_FIELDS) delete cost[key];
        if (!fillCost(cost, edit)) return;
        if (restated) cost.statedBy = author;
        if (edit.approved !== undefined) { cost.approval = edit.approved ? "approved" : "suggested"; if (!edit.approved) delete cost.signature; }
        changes.push(`${edit.approved ? "Approved" : "Changed"} the cost ${cost.title}.`);
        return;
      }
      case "remove_cost": {
        const cost = needCost(edit.id);
        if (!cost) return;
        costs.delete(cost.id);
        changes.push(`Removed the cost ${cost.title}.`);
        return;
      }
      case "add_scenario": {
        if (edit.id !== undefined && (!edit.id.trim() || scenarios.has(edit.id))) return fail(`the id ${edit.id} is already used or empty`);
        if (scenarios.size >= MAX_SCENARIOS) return fail(`at most ${MAX_SCENARIOS} scenarios can be kept. Remove one first`);
        const base = `scenario:${slug(edit.title ?? "")}`;
        let id = edit.id ?? base;
        for (let suffix = 2; scenarios.has(id); suffix += 1) id = `${base}-${suffix}`;
        const scenario: RevimScenario = { id, title: "", uses: [], approval: person ? "approved" : "suggested", statedBy: author };
        if (!fillScenario(scenario, edit)) return;
        scenarios.set(id, scenario);
        changes.push(`${person ? "Added" : "Suggested"} the scenario ${scenario.title} (${id}).`);
        return;
      }
      case "update_scenario": {
        const scenario = needScenario(edit.id);
        if (!scenario) return;
        if (edit.approved !== undefined && !person) return fail("only a person can approve a scenario");
        const { op: _op, id: _id, ...given } = edit;
        if (!Object.values(given).some(value => value !== undefined)) return fail("nothing to update");
        if (!fillScenario(scenario, edit)) return;
        if (edit.approved !== undefined) { scenario.approval = edit.approved ? "approved" : "suggested"; if (!edit.approved) delete scenario.signature; }
        changes.push(`${edit.approved ? "Approved" : "Changed"} the scenario ${scenario.title}.`);
        return;
      }
      case "remove_scenario": {
        const scenario = needScenario(edit.id);
        if (!scenario) return;
        scenarios.delete(scenario.id);
        changes.push(`Removed the scenario ${scenario.title}.`);
        return;
      }
      case "set_vision": {
        if (!edit.text?.trim()) return fail("text is required");
        if (!person && next.vision?.approval === "approved") return fail("a person approved the current vision. Ask them to change it in Revim");
        const budget = edit.budget?.trim(), resources = edit.resources?.map(item => item.trim());
        next.vision = { statement: edit.text.trim(), approval: person ? "approved" : "suggested", statedBy: author, ...(budget ? { budget } : {}), ...(resources?.length ? { resources } : {}) };
        changes.push(person ? "Set the vision." : "Suggested a vision. It needs approval by a person.");
        return;
      }
      case "add_requirement": {
        if (!edit.title?.trim()) return fail("title is required");
        if (edit.id !== undefined && (!edit.id.trim() || requirements.has(edit.id))) return fail(`the id ${edit.id} is already used or empty`);
        const missing = (edit.nodeIds ?? []).find(id => !nodes.has(id));
        if (missing) return fail(`no node has the id ${missing}`);
        if (!knownRequirements(edit.dependsOn ?? [])) return;
        const base = `requirement:${slug(edit.title)}`;
        let id = edit.id ?? base;
        for (let suffix = 2; requirements.has(id); suffix += 1) id = `${base}-${suffix}`;
        const requirement: RevimRequirement = {
          id, title: edit.title.trim(), ...(edit.text?.trim() ? { purpose: edit.text.trim() } : {}), priority: edit.priority ?? "should", approval: person ? "approved" : "suggested", requestedBy: author,
          criteria: criteriaFrom(edit.criteria ?? [], []), ...(edit.nodeIds?.length ? { nodeIds: [...new Set(edit.nodeIds)] } : {}), ...(edit.dependsOn?.length ? { dependsOn: [...new Set(edit.dependsOn)] } : {}),
          ...(edit.budget?.trim() ? { budget: edit.budget.trim() } : {}), ...(edit.questions?.length ? { questions: edit.questions } : {})
        };
        log(requirement, person ? "Added" : "Suggested");
        requirements.set(id, requirement);
        changes.push(`${person ? "Added" : "Suggested"} the requirement ${requirement.title} (${id}).`);
        return;
      }
      case "update_requirement": {
        const requirement = needRequirement(edit.id);
        if (!requirement) return;
        const rewording = [edit.title, edit.text, edit.priority, edit.criteria, edit.dependsOn, edit.budget].some(value => value !== undefined);
        if (rewording && settled(requirement)) return;
        if (edit.approved !== undefined && !person) return fail("only a person can approve a requirement");
        if (edit.title !== undefined && !edit.title.trim()) return fail("title cannot be empty");
        if (edit.dependsOn && !knownRequirements(edit.dependsOn, requirement.id)) return;
        const done: string[] = [];
        if (edit.title !== undefined) { requirement.title = edit.title.trim(); done.push("title"); }
        if (edit.priority !== undefined) { requirement.priority = edit.priority; done.push("priority"); }
        if (edit.criteria) { requirement.criteria = criteriaFrom(edit.criteria, requirement.criteria); done.push("acceptance criteria"); }
        for (const [key, value] of [["purpose", edit.text], ["budget", edit.budget]] as const) if (value !== undefined) { if (value.trim()) requirement[key] = value.trim(); else delete requirement[key]; done.push(key); }
        for (const key of ["dependsOn", "questions"] as const) { const value = edit[key]; if (value) { if (value.length) requirement[key] = [...new Set(value)]; else delete requirement[key]; done.push(key === "dependsOn" ? "dependencies" : "questions"); } }
        if (edit.approved !== undefined) { requirement.approval = edit.approved ? "approved" : "suggested"; if (!edit.approved) delete requirement.signature; done.push(edit.approved ? "approval" : "approval withdrawn"); }
        if (!done.length) return fail("nothing to update");
        log(requirement, `Changed ${done.join(", ")}`);
        changes.push(`Changed ${done.join(", ")} of ${requirement.title}.`);
        return;
      }
      case "remove_requirement": {
        const requirement = needRequirement(edit.id);
        if (!requirement || settled(requirement)) return;
        requirements.delete(requirement.id);
        for (const other of requirements.values()) if (other.dependsOn?.includes(requirement.id)) { other.dependsOn = other.dependsOn.filter(id => id !== requirement.id); if (!other.dependsOn.length) delete other.dependsOn; }
        changes.push(`Removed the requirement ${requirement.title}.`);
        return;
      }
      case "link_requirement": {
        const requirement = needRequirement(edit.id);
        if (!requirement) return;
        if (!edit.nodeIds?.length) return fail("nodeIds is required");
        // A lost part can still be unlinked.
        const missing = edit.unlink ? edit.nodeIds.find(id => !requirement.nodeIds?.includes(id)) : edit.nodeIds.find(id => !nodes.has(id));
        if (missing) return fail(edit.unlink ? `${missing} is not linked` : `no node has the id ${missing}`);
        const names = edit.nodeIds.map(id => { const node = nodes.get(id); return node ? nameOf(node) : id; }).join(", ");
        const links = edit.unlink ? (requirement.nodeIds ?? []).filter(id => !edit.nodeIds.includes(id)) : [...new Set([...(requirement.nodeIds ?? []), ...edit.nodeIds])];
        if (links.length) requirement.nodeIds = links; else delete requirement.nodeIds;
        log(requirement, `${edit.unlink ? "Unlinked" : "Linked"} ${names}`);
        changes.push(`${edit.unlink ? "Unlinked" : "Linked"} ${names} ${edit.unlink ? "from" : "to"} ${requirement.title}.`);
        return;
      }
      case "check_criterion": {
        const requirement = needRequirement(edit.id);
        if (!requirement) return;
        const criterion = requirement.criteria.find(item => item.id === edit.criterionId);
        if (!criterion) return fail(`${requirement.title} has no criterion ${edit.criterionId}`);
        if (!edit.result && !edit.sources?.length) return fail("give a result, or the tests that cover this as sources");
        if (edit.result && edit.result !== "failed" && !person) return fail("only a person can confirm or clear a result. Link the tests that cover it as sources instead");
        if (edit.result === "passed") {
          const index = new GraphIndex(next);
          if (!(requirement.nodeIds ?? []).some(id => index.nodes.has(id) && isInCode(index, index.nodes.get(id)!))) return fail("link the code that fulfils this first");
        }
        const done: string[] = [];
        for (const source of edit.sources ?? []) {
          if (nodes.get(`file:${source.path}`)?.kind !== "software:test") return fail(`${source.path} is not a test file on the map`);
          const id = `test-link:${source.path}${source.line ? `:${source.line}` : ""}`;
          if (!existing.has(id)) { const item = { id, kind: "test" as const, summary: `${source.path} covers this, according to ${author}. Revim has not run it.`, source }; existing.set(id, item); (next.evidence ??= []).push(item); }
          criterion.evidenceRefs = [...new Set([...(criterion.evidenceRefs ?? []), id])];
          done.push(`linked ${source.path}`);
        }
        if (edit.result) {
          for (const key of ["result", "checkedBy", "checkedAt", "basis", "signature"] as const) delete criterion[key];
          if (edit.result !== "unchecked") Object.assign(criterion, { result: edit.result, checkedBy: author, checkedAt: now.toISOString() });
          if (edit.result === "passed") criterion.basis = requirementBasis(new GraphIndex(next), requirement.nodeIds ?? [], criterionTests(next, criterion));
          done.push(`recorded ${edit.result}`);
        }
        log(requirement, `${criterion.text.slice(0, 120)}: ${done.join(", ")}`);
        changes.push(`${requirement.title}: ${done.join(", ")} for "${criterion.text}".`);
        return;
      }
      case "add_node": {
        if (!edit.title?.trim()) return fail("title is required");
        const kind = edit.kind ?? "feature";
        if (!NODE_KINDS.includes(kind) && !namespaced(kind)) return fail(`unknown kind ${kind}`);
        if (edit.id !== undefined && (nodes.has(edit.id) || !edit.id.trim())) return fail(`the id ${edit.id} is already used or empty`);
        if (edit.id !== undefined && /^(?:file|group|external|table):/.test(edit.id)) return fail("ids starting with file:, group:, external: or table: belong to the analyzer");
        if (typeof edit.parentId === "string" && !validParent(edit.parentId)) return;
        let id = edit.id ?? slug(edit.title);
        for (let suffix = 2; nodes.has(id); suffix += 1) id = `${slug(edit.title)}-${suffix}`;
        const planned = edit.planned ?? false;
        const node: RevimNode = {
          id, kind, title: edit.title.trim(), position: { x: 60, y: 60 }, verified: planned ? "proposed" : "unknown",
          ...(edit.summary ? { summary: edit.summary } : {}), ...(edit.parentId ? { parentId: edit.parentId } : {}),
          ...(edit.sources?.length ? { sources: edit.sources } : {}),
          claims: [{ plane: planned ? "desired" : "documented", certainty: planned ? "proposed" : "inferred", text: `${planned ? "Planned" : "Described"} by ${author}${options.reason ? `: ${options.reason}` : ""}`.slice(0, 1000), evidenceRefs: [report()] }]
        };
        nodes.set(id, node); next.nodes.push(node); newcomers.push(node);
        changes.push(`Added ${planned ? "planned " : ""}${node.title} (${id}).`);
        return;
      }
      case "update_node": {
        const node = need(edit.id);
        if (!node) return;
        const before = nameOf(node);
        const done: string[] = [];
        if (edit.kind !== undefined) {
          if (generated(node)) return fail(`the kind of ${before} is detected from source and cannot be changed`);
          if (!NODE_KINDS.includes(edit.kind) && !namespaced(edit.kind)) return fail(`unknown kind ${edit.kind}`);
          node.kind = edit.kind; done.push(`is now a ${edit.kind}`);
        }
        if (edit.planned !== undefined) {
          if (generated(node)) return fail(`${before} was found in source, so it cannot be planned`);
          node.verified = edit.planned ? "proposed" : "unknown"; done.push(edit.planned ? "is planned" : "is no longer marked planned");
        }
        for (const key of ["title", "summary"] as const) {
          const value = edit[key]?.trim();
          if (value === undefined) continue;
          if (!value) return fail(`${key} cannot be empty`);
          // Detected names are refreshed from source, so a chosen name is stored as presentation.
          if (generated(node)) node.presentation = { ...node.presentation, [key]: value };
          else { node[key] = value; if (node.presentation?.[key]) { node.presentation = { ...node.presentation }; delete node.presentation[key]; } }
          done.push(key === "title" ? `renamed to ${value}` : "has a new description");
        }
        if (edit.tone !== undefined) { node.presentation = { ...node.presentation, tone: edit.tone }; done.push(`coloured ${edit.tone}`); }
        if (edit.parentId === null) {
          if (generated(node)) return fail(`${before} was found in source and must stay in a group; choose a parentId`);
          delete node.parentId; newcomers.push(node); done.push("moved to the top level");
        } else if (edit.parentId !== undefined && edit.parentId !== node.parentId) {
          if (!validParent(edit.parentId, node)) return;
          const parent = nodes.get(edit.parentId)!;
          // The next analysis would undo this, so it is refused rather than silently lost.
          if (generated(node) && generated(parent)) return fail(`${nameOf(parent)} is a guessed group; use add_node to create a group of your own, then move ${before} into it`);
          node.parentId = edit.parentId; newcomers.push(node); done.push(`moved into ${nameOf(parent)}`);
        }
        if (!done.length) return fail("nothing to update; give title, summary, kind, parentId, tone or planned");
        changes.push(`${before} ${done.join(", ")}.`);
        return;
      }
      case "remove_node": {
        const node = need(edit.id);
        if (!node) return;
        if (generated(node)) return fail(`${nameOf(node)} was found in source. Remove it from the code, or regroup it here`);
        const held = [...memory.values()].filter(note => note.nodeIds?.includes(node.id)).map(note => ({ note, changed: memoryStatus(new GraphIndex(next), note).changed }));
        nodes.delete(node.id);
        next.nodes = next.nodes.filter(item => item !== node);
        for (const child of next.nodes) if (child.parentId === node.id) { if (node.parentId) child.parentId = node.parentId; else delete child.parentId; newcomers.push(child); }
        next.relationships = next.relationships.filter(edge => edge.source !== node.id && edge.target !== node.id);
        // Removing a part on purpose is not a lost link.
        for (const requirement of requirements.values()) if (requirement.nodeIds?.includes(node.id)) { requirement.nodeIds = requirement.nodeIds.filter(id => id !== node.id); if (!requirement.nodeIds.length) delete requirement.nodeIds; log(requirement, `Unlinked ${nameOf(node)}, which was removed`); }
        for (const cost of costs.values()) if (cost.nodeIds?.includes(node.id)) { cost.nodeIds = cost.nodeIds.filter(id => id !== node.id); if (!cost.nodeIds.length) delete cost.nodeIds; }
        // Taking a planned part away does not make a note untrue, but it must not hide that the code changed earlier.
        for (const { note, changed } of held) { note.nodeIds = note.nodeIds!.filter(id => id !== node.id); if (!note.nodeIds.length) delete note.nodeIds; if (!changed) settleNote(note); }
        changes.push(`Removed ${nameOf(node)}.`);
        return;
      }
      case "connect": {
        const source = need(edit.source, "source"), target = need(edit.target, "target");
        if (!source || !target) return;
        if (source === target) return fail("a node cannot connect to itself");
        const kind = edit.kind ?? "uses";
        if (!EDGE_KINDS.includes(kind) && !namespaced(kind)) return fail(`unknown connection kind ${kind}`);
        if (kind === "imports") return fail("imports are detected from source; use depends-on or uses");
        if (kind === "contains") return fail("containment is set with parentId");
        const problem = evidenceProblem(edit.evidenceRefs, edit.evidenceRefs?.length ? "confirmed" : "inferred");
        if (problem) return fail(problem);
        // Nothing can already be connected to a part that does not exist yet.
        const planned = edit.planned ?? [source, target].some(node => node.verified === "proposed");
        const id = `link:${source.id}->${target.id}:${kind}`;
        if (next.relationships.some(edge => edge.id === id)) return fail(`${nameOf(source)} already ${kind} ${nameOf(target)}`);
        next.relationships.push({
          id, source: source.id, target: target.id, kind, ...(edit.label ? { label: edit.label } : {}),
          certainty: planned ? "proposed" : edit.evidenceRefs?.length ? "confirmed" : "inferred", evidenceRefs: [...(edit.evidenceRefs ?? []), report()]
        });
        changes.push(`Connected ${nameOf(source)} to ${nameOf(target)} (${edit.planned ? "planned, " : ""}${kind}).`);
        return;
      }
      case "disconnect": {
        const edge = next.relationships.find(item => item.id === edit.id);
        if (!edge) return fail(`no connection has the id ${edit.id}`);
        if (GENERATED_EDGE.test(edge.id)) return fail("this connection was found in source; change the code to remove it");
        next.relationships = next.relationships.filter(item => item !== edge);
        changes.push(`Disconnected ${nameOf(nodes.get(edge.source)!)} from ${nameOf(nodes.get(edge.target)!)}.`);
        return;
      }
      case "set_claim": {
        const node = need(edit.id);
        if (!node) return;
        if (!edit.text?.trim() || !PLANES.includes(edit.plane) || !CERTAINTIES.includes(edit.certainty)) return fail("plane, certainty and text are required");
        if (edit.plane === "documented" && generated(node)) return fail("documented purposes of detected parts are quoted from source comments; use summary or the desired plane");
        const problem = evidenceProblem(edit.evidenceRefs, edit.certainty);
        if (problem) return fail(problem);
        const claim: RevimClaim = { plane: edit.plane, certainty: edit.certainty, text: edit.text.trim(), evidenceRefs: [...(edit.evidenceRefs ?? []), report()] };
        node.claims = [...(node.claims ?? []).filter(item => item.plane !== edit.plane), claim];
        changes.push(`Recorded the ${edit.plane} state of ${nameOf(node)} as ${edit.certainty}.`);
        return;
      }
      case "annotate": {
        if (!edit.text?.trim()) return fail("text is required");
        const node = edit.id === undefined ? undefined : need(edit.id);
        if (edit.id !== undefined && !node) return;
        const annotations = next.annotations ??= [];
        let id = `note-${now.getTime()}`;
        for (let suffix = 2; annotations.some(item => item.id === id); suffix += 1) id = `note-${now.getTime()}-${suffix}`;
        annotations.push({ id, ...(node ? { nodeId: node.id } : {}), text: `${edit.text.trim()} (${author})` });
        changes.push(`Added a note${node ? ` to ${nameOf(node)}` : ""} (${id}).`);
        return;
      }
      case "remove_annotation": {
        const before = next.annotations?.length ?? 0;
        next.annotations = (next.annotations ?? []).filter(item => item.id !== edit.id);
        if (next.annotations.length === before) return fail(`no annotation has the id ${edit.id}`);
        changes.push("Removed a note.");
        return;
      }
      case "describe_project": {
        if (!edit.name?.trim() && !edit.description?.trim()) return fail("name or description is required");
        next.project = { ...next.project, ...(edit.name?.trim() ? { name: edit.name.trim() } : {}), ...(edit.description?.trim() ? { description: edit.description.trim() } : {}) };
        changes.push("Updated the project description.");
        return;
      }
      case "arrange": {
        const scope = edit.scopeId ?? undefined;
        if (scope !== undefined && !need(scope, "scopeId")) return;
        const inside = next.nodes.filter(node => node.parentId === scope);
        const positions = layeredLayout(inside.map(node => ({ id: node.id, ...CARD })), next.relationships);
        for (const node of inside) node.position = positions.get(node.id) ?? node.position;
        changes.push(`Arranged ${scope ? nameOf(nodes.get(scope)!) : "the overview"}.`);
        return;
      }
      default: fail("op is required and must be a known operation");
    }
  });
  if (errors.length) return { changes: [], errors };

  if (requirements.size) next.requirements = [...requirements.values()]; else delete next.requirements;
  if (costs.size) next.costs = [...costs.values()]; else delete next.costs;
  if (scenarios.size) next.scenarios = [...scenarios.values()]; else delete next.scenarios;
  if (memory.size) next.memory = [...memory.values()]; else delete next.memory;
  if (setAside.size) next.setAside = [...setAside.values()]; else delete next.setAside;
  if (reported) (next.evidence ??= []).push({ id: reportId, kind: "agent-report", summary: `${author}: ${options.reason || "no reason given"}`.slice(0, 500), capturedAt: now.toISOString() });
  placeInFreeSpace(next, newcomers);
  return { document: repairReferences(next), changes, errors };
}

/** Existing cards never move for a newcomer; it takes the nearest free slot below or beside them. */
function placeInFreeSpace(document: RevimDocument, newcomers: RevimNode[]): void {
  const arriving = new Set(newcomers.filter(node => document.nodes.includes(node)));
  const index = new GraphIndex(document);
  for (const node of arriving) {
    const settled = index.children(node.parentId ?? null).filter(other => !arriving.has(other));
    arriving.delete(node);
    if (!settled.length) { node.position = { x: 60, y: 60 }; continue; }
    const neighbour = settled.find(other => [...index.outgoing(other.id), ...index.incoming(other.id)].some(edge => edge.source === node.id || edge.target === node.id));
    const position = neighbour
      ? { x: neighbour.position.x + (index.outgoing(node.id).some(edge => edge.target === neighbour.id) ? -1 : 1) * (CARD.width + 84), y: neighbour.position.y }
      : { x: Math.min(...settled.map(other => other.position.x)), y: Math.max(...settled.map(other => other.position.y)) + CARD.height + 36 };
    const clash = () => settled.find(other => Math.abs(other.position.x - position.x) < CARD.width + 24 && Math.abs(other.position.y - position.y) < CARD.height + 24);
    for (let other = clash(); other; other = clash()) position.y = other.position.y + CARD.height + 36;
    node.position = position;
  }
}
