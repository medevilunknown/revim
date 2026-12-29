// Who approved what. An approval counts only when a key that this computer trusts signed exactly what it says.
import type { RevimDocument } from "./index.js";
import type { RevimCost } from "./costs.js";
import type { RevimMemory } from "./memory.js";
import type { RevimScenario } from "./scenarios.js";
import type { RevimSetAside } from "./setaside.js";
import type { RevimCriterion, RevimRequirement, RevimVision } from "./vision.js";

/** Made outside the project by the program that saw a person press the button. */
export interface RevimSignature { /** Identity of the public key. */ key: string; at: string; value: string }
/** `true` when the signature fits the statement and its key is trusted here. */
export type ApprovalCheck = (statement: string, signature: RevimSignature) => boolean;

let check: ApprovalCheck = () => false;
/** Each host says how signatures are checked. Until one does, nothing counts as signed. */
export function setApprovalCheck(next: ApprovalCheck): void { check = next; }

type Project = Pick<RevimDocument, "project">;
/** A list with a fixed order, so that the same approval gives the same text on every computer. */
const state = (kind: string, document: Project, ...parts: unknown[]): string => JSON.stringify([kind, document.project.name, ...parts.map(part => part ?? null)]);
const visionStatement = (document: Project, vision: RevimVision) => state("vision", document, vision.statement, vision.statedBy, vision.budget, vision.resources ?? []);
/** Links, questions and history are left out, because agents may add those to an approved requirement. */
const requirementStatement = (document: Project, item: RevimRequirement) => state("requirement", document, item.id, item.title, item.purpose, item.priority, item.requestedBy, item.budget, item.dependsOn ?? [], item.criteria.map(({ id, text }) => [id, text]));
/** `basis` stands for the linked code and tests, so a signature cannot be moved to other code. */
const criterionStatement = (document: Project, requirement: RevimRequirement, item: RevimCriterion) => state("criterion", document, requirement.id, item.id, item.text, item.result, item.checkedBy, item.checkedAt, item.basis);
const costStatement = (document: Project, cost: RevimCost) => state("cost", document, cost.id, cost.title, cost.kind, cost.provider, cost.amount, cost.currency, cost.per, cost.region, cost.allowance, cost.minimum, cost.workedOut, cost.source, cost.checkedAt, cost.statedBy);
/** Parts, basis and replaced notes are included: they decide what the note is about, whether it still counts and what it overrules. */
const memoryStatement = (document: Project, note: RevimMemory) => state("memory", document, note.id, note.kind, note.text, note.why, note.source, note.statedBy, note.statedAt, note.nodeIds ?? [], note.basis, note.replaces ?? []);
const scenarioStatement = (document: Project, item: RevimScenario) => state("scenario", document, item.id, item.title, item.text, item.people, item.uses.map(use => [use.costId, use.units, use.upTo ?? null, use.each ?? false, use.why ?? null]), item.without ?? [], item.statedBy);
const setAsideStatement = (document: Project, item: RevimSetAside) => state("set-aside", document, item.id, item.rule, item.path, item.basis, item.reason, item.statedBy, item.statedAt);

const holds = (statement: string, signature: RevimSignature | undefined): boolean => signature !== undefined && check(statement, signature);
export const isVisionSigned = (document: Project, vision: RevimVision): boolean => holds(visionStatement(document, vision), vision.signature);
export const isRequirementSigned = (document: Project, item: RevimRequirement): boolean => holds(requirementStatement(document, item), item.signature);
export const isCriterionSigned = (document: Project, requirement: RevimRequirement, item: RevimCriterion): boolean => holds(criterionStatement(document, requirement, item), item.signature);
export const isCostSigned = (document: Project, cost: RevimCost): boolean => holds(costStatement(document, cost), cost.signature);
export const isMemorySigned = (document: Project, note: RevimMemory): boolean => holds(memoryStatement(document, note), note.signature);
export const isScenarioSigned = (document: Project, item: RevimScenario): boolean => holds(scenarioStatement(document, item), item.signature);
export const isSetAsideSigned = (document: Project, item: RevimSetAside): boolean => holds(setAsideStatement(document, item), item.signature);

export interface Approval {
  /** The same for every version of one approval. */
  subject: string;
  /** Everything the approval covers. */
  statement: string;
  /** The entry in the document that carries the signature. */
  holder: { signature?: RevimSignature };
}
const subjectOf = (kind: "vision" | "requirement" | "criterion" | "cost" | "memory" | "scenario" | "set-aside", ...ids: string[]) => JSON.stringify([kind, ...ids]);
/** Everything in the document that claims to be approved or confirmed, signed or not. */
export function approvalsIn(document: RevimDocument): Approval[] {
  const { vision } = document;
  return [
    ...(vision?.approval === "approved" ? [{ subject: subjectOf("vision"), statement: visionStatement(document, vision), holder: vision }] : []),
    ...(document.requirements ?? []).flatMap(item => [
      ...(item.approval === "approved" ? [{ subject: subjectOf("requirement", item.id), statement: requirementStatement(document, item), holder: item }] : []),
      ...item.criteria.filter(criterion => criterion.result === "passed").map(criterion => ({ subject: subjectOf("criterion", item.id, criterion.id), statement: criterionStatement(document, item, criterion), holder: criterion }))
    ]),
    ...(document.costs ?? []).filter(cost => cost.approval === "approved").map(cost => ({ subject: subjectOf("cost", cost.id), statement: costStatement(document, cost), holder: cost })),
    ...(document.memory ?? []).filter(note => note.approval === "approved").map(note => ({ subject: subjectOf("memory", note.id), statement: memoryStatement(document, note), holder: note })),
    ...(document.scenarios ?? []).filter(item => item.approval === "approved").map(item => ({ subject: subjectOf("scenario", item.id), statement: scenarioStatement(document, item), holder: item })),
    ...(document.setAside ?? []).map(item => ({ subject: subjectOf("set-aside", item.id), statement: setAsideStatement(document, item), holder: item }))
  ];
}
export const isSigned = ({ statement, holder }: Approval): boolean => holds(statement, holder.signature);

interface Decision { op: string; id?: string; criterionId?: string; approved?: boolean; stillTrue?: boolean; result?: string }
/**
 * The approvals that a person made with these edits. Only these may be signed. An approval that was already in the file
 * without a valid signature is not among them unless the person approved it again: signing it would turn a forgery into a real approval.
 */
export function decidedBy(edits: readonly Decision[], before: RevimDocument, after: RevimDocument): string[] {
  const pressed = new Set(edits.flatMap(edit => edit.op === "set_vision" ? [subjectOf("vision")]
    : edit.op === "update_requirement" && edit.approved ? [subjectOf("requirement", edit.id ?? "")]
    : edit.op === "update_cost" && edit.approved ? [subjectOf("cost", edit.id ?? "")]
    : edit.op === "update_memory" && (edit.approved || edit.stillTrue) ? [subjectOf("memory", edit.id ?? "")]
    : edit.op === "update_scenario" && edit.approved ? [subjectOf("scenario", edit.id ?? "")]
    : edit.op === "set_aside" ? [subjectOf("set-aside", edit.id ?? "")]
    : edit.op === "check_criterion" && edit.result === "passed" ? [subjectOf("criterion", edit.id ?? "", edit.criterionId ?? "")] : []));
  const earlier = new Map(approvalsIn(before).map(item => [item.subject, item]));
  return approvalsIn(after).filter(item => {
    const old = earlier.get(item.subject);
    return pressed.has(item.subject) || !old || old.statement !== item.statement && isSigned(old);
  }).map(item => item.subject);
}

/** One line that names a signature together with what it covers, for handing results of a check to a web page. */
export const sealOf = (statement: string, { key, at, value }: RevimSignature): string => JSON.stringify([key, at, value, statement]);

export function signatureProblem(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  const { key, at, value: signed } = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  return [key, at, signed].every(item => typeof item === "string" && item.length > 0 && item.length <= 200) ? undefined : "signature must have a key, a time and a value";
}
