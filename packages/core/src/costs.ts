// What the project costs. Every amount carries its source and date; Revim never looks up a price, and adds only amounts that really add up.
import { redact } from "./redact.js";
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

export interface CostTotal { currency: string; /** Read from invoices, or worked out from assumptions. The two are never mixed. */ basis: "recorded" | "expected"; month?: string; year?: string; /** Twelve months and one year together. */ altogether?: string; once?: string; from: string[] }
export interface CostSummary { totals: CostTotal[]; leftOut: Array<{ id: string; title: string; why: string }>; advice: string[] }
const PERIODS: Record<string, "month" | "year" | "once"> = { month: "month", monthly: "month", "calendar month": "month", year: "year", yearly: "year", annually: "year", once: "once", "one time": "once" };
const SCALE = 8;
const exact = (amount: string) => { const [whole, part = ""] = amount.split("."); return BigInt(whole + part.padEnd(SCALE, "0")); };
const written = (value: bigint) => { const text = value.toString().padStart(SCALE + 1, "0"), part = text.slice(-SCALE).replace(/0+$/, ""); return `${text.slice(0, -SCALE)}.${part.padEnd(2, "0")}`; };
/** Adds amounts whose approval is verified here, in one currency, one period and one certainty, exactly. Everything else is named with its reason. */
export function summarizeCosts(document: Pick<RevimDocument, "project" | "costs">, now = new Date()): CostSummary {
  const costs = document.costs ?? [], sums = new Map<string, { total: Pick<CostTotal, "currency" | "basis" | "from">; month: bigint; year: bigint; once: bigint; seen: Set<string> }>(), leftOut: CostSummary["leftOut"] = [], advice: string[] = [], known = new Map<string, string>();
  for (const cost of costs) {
    const period = PERIODS[(cost.per ?? "").trim().toLowerCase().replace(/^(?:a|per|each) /, "")];
    const why = cost.approval !== "approved" ? "nobody has approved it" : !isCostSigned(document, cost) ? "its approval is not verified here" : cost.kind === "unknown" ? "the amount is not known" : cost.kind === "price" ? "a price for one unit is not what you spend" : cost.kind === "allocated" ? "it is a share of another cost, which would count twice" : !period ? `"${cost.per}" is not a month, a year or once` : undefined;
    if (why || costProblems(cost).length) { leftOut.push({ id: cost.id, title: cost.title, why: why ?? "the record is not complete" }); continue; }
    const same = `${cost.kind} ${cost.title} ${cost.provider ?? ""} ${cost.per}`.toLowerCase(), twin = known.get(same);
    if (twin !== undefined) advice.push(`"${cost.title}" is recorded twice for the same period, and both are in the total. Remove one if it is the same bill.`);
    known.set(same, cost.id);
    const basis = cost.kind === "recorded" ? "recorded" : "expected", key = `${cost.currency} ${basis}`;
    const sum = sums.get(key) ?? { total: { currency: cost.currency!, basis, from: [] }, month: 0n, year: 0n, once: 0n, seen: new Set<string>() };
    sums.set(key, sum); sum[period!] += exact(cost.amount!); sum.seen.add(period!); sum.total.from.push(cost.id);
  }
  const old = costs.filter(cost => costFacts(cost, now).outdated).map(cost => `"${cost.title}"`), unknown = costs.filter(cost => cost.kind === "unknown").map(cost => `"${cost.title}"`), priced = costs.filter(cost => cost.kind === "price").map(cost => `"${cost.title}"`);
  const some = (list: string[]) => `${list.slice(0, 5).join(", ")}${list.length > 5 ? ` and ${list.length - 5} more` : ""}`;
  if (unknown.length) advice.push(`The real total is higher: nobody knows the amount of ${some(unknown)}.`);
  if (old.length) advice.push(`Look again at ${some(old)}. The amount was read more than ${COST_MAX_AGE} days ago.`);
  if (priced.length) advice.push(`To count ${some(priced)}, add an estimate: the price multiplied by how much you expect to use.`);
  const totals = [...sums.values()].map(({ total, month, year, once, seen }): CostTotal => ({ ...total, ...(seen.has("month") ? { month: written(month) } : {}), ...(seen.has("year") ? { year: written(year) } : {}), ...(seen.has("month") && seen.has("year") ? { altogether: written(month * 12n + year) } : {}), ...(seen.has("once") ? { once: written(once) } : {}) }))
    .sort((a, b) => a.currency.localeCompare(b.currency) || b.basis.localeCompare(a.basis));
  return { totals, leftOut, advice };
}
/** One total in words. It always says how many records it rests on. */
export function totalLine(total: CostTotal): string {
  const { currency, month, year, altogether, once } = total, parts = [month && `${currency} ${month} per month`, year && `${currency} ${year} per year`, once && `${currency} ${once} once`].filter(Boolean);
  return `${total.basis === "recorded" ? "Recorded" : "Estimated"}: ${parts.join(", ")}${altogether ? `. Months and years together: ${currency} ${altogether} per year` : ""}. From ${total.from.length} ${total.from.length === 1 ? "record" : "records"}.`;
}

/** Costs that name this node or something inside or around it. */
export const costsFor = (document: RevimDocument, index: GraphIndex, nodeId: string): RevimCost[] => (document.costs ?? []).filter(cost => concerns(index, cost.nodeIds, nodeId));

/** Everything recorded about costs, for an agent. */
export function describeCosts(document: RevimDocument, now = new Date()) {
  return (document.costs ?? []).map(cost => { const facts = costFacts(cost, now), { signature: _, ...told } = cost; return { ...told, ...(cost.approval === "approved" ? { approvalVerified: isCostSigned(document, cost) } : {}), meaning: facts.detail, ...(facts.outdated ? { warning: `${outdatedText(facts)}. Look again before relying on it` } : {}) }; });
}
