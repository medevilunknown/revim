// What the project costs. Every amount carries its source and date; Revim never looks up a price or adds amounts together.
import { redact } from "./context.js";
import { isCostSigned, signatureProblem, type RevimSignature } from "./approvals.js";
import type { GraphIndex } from "./graph.js";
import type { RevimDocument } from "./index.js";
import { concerns, type RevimApproval } from "./vision.js";

export type CostKind = "recorded" | "price" | "allocated" | "estimated" | "forecast" | "unknown";
export const COST_KINDS: Record<CostKind, { label: string; detail: string }> = {
  recorded: { label: "Recorded", detail: "Taken from an invoice or a billing export." },
  price: { label: "Price", detail: "What the provider asks for one unit. It is not what you spend." },
  allocated: { label: "Allocated", detail: "A share of a recorded cost." },
  estimated: { label: "Estimated", detail: "A price multiplied by an assumed amount." },
  forecast: { label: "Forecast", detail: "An estimate for a future period." },
  unknown: { label: "Unknown", detail: "Known to cost something, but nobody has recorded how much. It is not zero." }
};
export interface RevimCost {
  id: string;
  title: string;
  kind: CostKind;
  provider?: string;
  /** An exact decimal, kept as text so that it is never rounded. Left out only when the cost is unknown. */
  amount?: string;
  /** Three-letter ISO 4217 code. */
  currency?: string;
  /** What the amount buys, for example "month", "1,000 minutes" or "once". */
  per?: string;
  region?: string;
  allowance?: string;
  minimum?: string;
  /** How a share, an estimate or a forecast was worked out. */
  workedOut?: string;
  /** Web address or named document. Every amount has one. */
  source?: string;
  /** Day the amount was read from its source, as YYYY-MM-DD. Every amount has one. */
  checkedAt?: string;
  approval: RevimApproval;
  statedBy: string;
  /** Parts of the map this pays for. */
  nodeIds?: string[];
  signature?: RevimSignature;
}
/** Fields that only make sense next to an amount. */
export const AMOUNT_FIELDS = ["amount", "currency", "per", "region", "allowance", "minimum", "workedOut", "source", "checkedAt"] as const;
export const COST_MAX_AGE = 90;

const DAY = 86_400_000;
const filled = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const realDay = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

/** What stops a record from being a valid cost. Used for stored documents and for edits. */
export function costProblems(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return ["must be an object"];
  const cost = value as Record<string, unknown>;
  const problems: string[] = [];
  if (!filled(cost.title)) problems.push("title is required");
  if (typeof cost.kind !== "string" || !Object.hasOwn(COST_KINDS, cost.kind)) problems.push(`kind must be one of ${Object.keys(COST_KINDS).join(", ")}`);
  if (!["approved", "suggested"].includes(String(cost.approval))) problems.push("approval is invalid");
  if (typeof cost.statedBy !== "string") problems.push("statedBy must be a string");
  for (const key of ["provider", ...AMOUNT_FIELDS]) if (cost[key] !== undefined && !filled(cost[key])) problems.push(`${key} must be a non-empty string`);
  if (cost.nodeIds !== undefined && (!Array.isArray(cost.nodeIds) || cost.nodeIds.some(id => typeof id !== "string"))) problems.push("nodeIds must contain strings");
  const unsigned = signatureProblem(cost.signature);
  if (unsigned) problems.push(unsigned);
  if (cost.kind === "unknown") {
    if (cost.amount !== undefined) problems.push("an unknown cost has no amount. Choose another kind, or leave the amount out");
  } else {
    if (typeof cost.amount !== "string" || !/^\d{1,12}(?:\.\d{1,8})?$/.test(cost.amount)) problems.push("amount must be a plain number in quotes, such as \"25.00\". Use the kind unknown when it is not known");
    if (typeof cost.currency !== "string" || !/^[A-Z]{3}$/.test(cost.currency)) problems.push("currency must be a three-letter code, such as USD");
    if (!filled(cost.per)) problems.push("per must say what the amount buys, such as month, 1,000 minutes or once");
    if (!filled(cost.source)) problems.push("an amount needs its source: a web address or the name of the invoice");
    if (cost.checkedAt === undefined) problems.push("an amount needs the date it was read from its source");
    if (["allocated", "estimated", "forecast"].includes(String(cost.kind)) && !filled(cost.workedOut)) problems.push(`say how the ${cost.kind} amount was worked out`);
  }
  if (typeof cost.checkedAt === "string" && !realDay(cost.checkedAt)) problems.push("the date must be a real day, written as YYYY-MM-DD");
  return problems;
}

const webPage = (source: string): string | undefined => { try { const url = new URL(source); return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined; } catch { return undefined; } };
/** Stricter rules for something newly written, on top of `costProblems`. */
export function newCostProblems(cost: RevimCost, now: Date): string[] {
  const problems = costProblems(cost);
  // A day of room, because "today" depends on where someone lives.
  if (cost.checkedAt && Date.parse(cost.checkedAt) > now.getTime() + DAY) problems.push("the date lies in the future");
  if (cost.source && /^[a-z][a-z0-9+.-]*:\S/i.test(cost.source.trim()) && !webPage(cost.source)) problems.push("a web source must be an https address without a user name or password");
  if (Object.values(cost).some(value => typeof value === "string" && redact(value).count)) problems.push("the source or another field contains something that looks like a credential. Leave it out");
  return problems;
}

export interface CostFacts { amount: string; label: string; detail: string; origin?: string; link?: string; ageInDays?: number; outdated: boolean }
export function costFacts(cost: RevimCost, now = new Date()): CostFacts {
  const ageInDays = cost.checkedAt ? Math.max(0, Math.floor((now.getTime() - Date.parse(cost.checkedAt)) / DAY)) : undefined;
  const link = cost.source ? webPage(cost.source) : undefined;
  return {
    ...COST_KINDS[cost.kind],
    amount: cost.amount === undefined ? "Not known" : `${cost.currency} ${cost.amount} ${cost.per === "once" ? "once" : `per ${cost.per}`}`,
    ...(cost.source ? { origin: `${cost.source}${cost.checkedAt ? `, ${cost.checkedAt}` : ""}` } : {}), ...(link ? { link } : {}),
    ...(ageInDays === undefined ? {} : { ageInDays }), outdated: ageInDays !== undefined && ageInDays > COST_MAX_AGE
  };
}
const outdatedText = (facts: CostFacts) => `May be out of date: checked ${facts.ageInDays} days ago`;

const clip = (text: string) => { const flat = text.replace(/\s+/g, " ").trim(); return flat.length > 300 ? `${flat.slice(0, 299)}…` : flat; };
/** One line for a terminal or an agent. Without a `now` it says nothing about age, so the same record always gives the same text. The source and date come right after the amount, so shortening cannot separate them. */
export function costLine(document: Pick<RevimDocument, "project">, cost: RevimCost, now?: Date): string {
  const facts = costFacts(cost, now);
  return [
    `${cost.title}${cost.provider ? ` (${cost.provider})` : ""}: ${facts.amount}`, facts.label, facts.origin ? `Source: ${facts.origin}` : "",
    now && facts.outdated ? outdatedText(facts) : "", cost.approval === "suggested" ? `Suggested by ${cost.statedBy}, not approved` : isCostSigned(document, cost) ? "" : "Marked as approved, not verified here",
    cost.region ? `Region: ${cost.region}` : "", cost.allowance ? `Free allowance: ${cost.allowance}` : "", cost.minimum ? `Minimum charge: ${cost.minimum}` : "", cost.workedOut ? `Worked out: ${clip(cost.workedOut)}` : ""
  ].filter(Boolean).join(". ");
}

/** Costs that name this node or something inside or around it. */
export const costsFor = (document: RevimDocument, index: GraphIndex, nodeId: string): RevimCost[] => (document.costs ?? []).filter(cost => concerns(index, cost.nodeIds, nodeId));

/** Everything recorded about costs, for an agent. */
export function describeCosts(document: RevimDocument, now = new Date()) {
  return (document.costs ?? []).map(cost => { const facts = costFacts(cost, now), { signature: _, ...told } = cost; return { ...told, ...(cost.approval === "approved" ? { approvalVerified: isCostSigned(document, cost) } : {}), meaning: facts.detail, ...(facts.outdated ? { warning: `${outdatedText(facts)}. Look again before relying on it` } : {}) }; });
}
