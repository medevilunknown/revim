// What it would cost if: a person's quantities applied to recorded prices. Nothing here knows a price; whatever cannot be read for certain is left out and named.
import { COST_MAX_AGE, costFacts, costProblems, type RevimCost } from "./costs.js";
import type { RevimDocument } from "./index.js";
import { isCostSigned, isScenarioSigned, signatureProblem, type RevimSignature } from "./approvals.js";
import { redact } from "./redact.js";
import type { RevimApproval } from "./vision.js";

export interface ScenarioUse {
  /** A recorded price. */
  costId: string;
  /** How many units a month, in the unit of the price. A plain decimal, kept as text. */
  units: string;
  /** The most it could be. The result is then a range. */
  upTo?: string;
  /** The units are for each person, so they are multiplied by `people`. */
  each?: boolean;
  /** Where the number comes from. */
  why?: string;
}
export interface RevimScenario {
  id: string;
  title: string;
  /** What is assumed, in words. */
  text?: string;
  people?: string;
  uses: ScenarioUse[];
  /** Costs that would not exist in this scenario, such as the provider it replaces. */
  without?: string[];
  approval: RevimApproval;
  statedBy: string;
  signature?: RevimSignature;
}
export const MAX_SCENARIOS = 20;
export const MAX_USES = 50;

const NUMBER = /^\d{1,12}(?:\.\d{1,8})?$/;
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const filled = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const SCALE = 8, ONE = 10n ** BigInt(SCALE);
const exact = (amount: string) => { const [whole, part = ""] = amount.split("."); return BigInt(whole + part.padEnd(SCALE, "0")); };
const divide = (value: bigint, by: bigint) => (value + by / 2n) / by;
const digits = (value: bigint, places: number) => { const text = value.toString().padStart(places + 1, "0"); return `${text.slice(0, -places)}.${text.slice(-places)}`; };
/** To the cent. An amount below half a cent is written out, because it is not nothing. */
const money = (value: bigint) => value > 0n && value < ONE / 200n ? digits(value, SCALE).replace(/0+$/, "") : digits(divide(value, ONE / 100n), 2);
const grouped = (amount: string) => amount.replace(/^\d+/, whole => whole.replace(/\B(?=(?:\d{3})+$)/g, ","));

/** A number as someone types it. "1.000" is refused: it is a thousand in some countries and one in others. */
export function plainNumber(text: string): string | undefined {
  const typed = text.trim(), joined = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(typed) ? typed.replace(/,/g, "") : typed;
  return NUMBER.test(joined) && !(joined === typed && /^[1-9]\d{0,2}\.\d{3}$/.test(typed)) ? joined : undefined;
}

export interface PriceUnit { size: string; unit: string; every: "month" | "year" | "once" }
const COUNT = /^(\d[\d.,]*)(?:\s*(thousand|million|billion|[kKM](?![a-zA-Z])))?\s*(.*)$/;
const TIMES: Record<string, bigint> = { thousand: 1000n, k: 1000n, million: 1_000_000n, m: 1_000_000n, billion: 1_000_000_000n };
const singular = (unit: string) => unit.length > 3 && /[^s]s$/.test(unit) ? unit.slice(0, -1) : unit;
/** What one price buys, or nothing when the words leave room for doubt. */
export function readUnit(per: string): PriceUnit | undefined {
  let rest = per.trim().replace(/\s+/g, " ").replace(/^(?:a|an|per|each) /i, ""), size = ONE;
  const count = COUNT.exec(rest);
  if (count) {
    const number = plainNumber(count[1]!);
    if (number === undefined) return undefined;
    size = exact(number) * (count[2] ? TIMES[count[2].toLowerCase()]! : 1n); rest = count[3]!;
  }
  rest = rest.toLowerCase();
  if (["once", "one time"].includes(rest)) return count ? undefined : { size: "1", unit: "once", every: "once" };
  let every: PriceUnit["every"] = "month";
  const period = /^(.+?)(?: (?:per|a|an|each|every) | ?\/ ?)(\w+)$/.exec(rest);
  if (period) { if (period[2] !== "month" && period[2] !== "year") return undefined; every = period[2]; rest = period[1]!; }
  else if (/^(?:year|yearly|annually)$/.test(rest)) { every = "year"; rest = "year"; } else if (rest === "monthly") rest = "month";
  if (size === 0n || !/^\p{L}[\p{L}\p{N} _-]*$/u.test(rest)) return undefined;
  return { size: digits(size, SCALE).replace(/\.?0+$/, ""), unit: singular(rest), every };
}
/** The unit as the person wrote it, for a sentence. */
const unitName = (per: string) => { const rest = COUNT.exec(per.trim()); return (rest ? rest[3]! : per.trim()).replace(/(?: (?:per|a|each|every) | ?\/ ?)(?:month|year)$/i, ""); };

/** Free units a month, only when the text says exactly that. */
function freeUnits(cost: RevimCost, price: PriceUnit): bigint | undefined {
  const read = readUnit(cost.allowance!.replace(/^(?:the )?first /i, "").replace(/\bfree /i, "").replace(/ free$/i, ""));
  return read && /^\D*\d/.test(cost.allowance!) && read.unit === price.unit && read.every === "month" && price.every === "month" ? exact(read.size) : undefined;
}
/** The smallest charge, only in the currency of the price and for a month. */
function smallest(cost: RevimCost, price: PriceUnit): bigint | undefined {
  const match = /^(?:([A-Z]{3}) )?([\d.,]+)(?: ([A-Z]{3}))?(?: (?:per|a|each|every) month)?$/.exec(cost.minimum!.trim()), number = match && plainNumber(match[2]!);
  return number && price.every === "month" && [match[1], match[3]].every(code => !code || code === cost.currency) && (match[1] || match[3]) ? exact(number) : undefined;
}

export interface ScenarioTotal { currency: string; month: string; /** Only when a quantity is a range. */ monthHigh?: string; once?: string }
export interface ScenarioLine { id: string; title: string; amount: string; how: string; source?: string }
export interface ScenarioResult {
  id: string; title: string; text?: string; people?: string; approval: RevimApproval; /** Only for an approved one: whether a key that is trusted here signed it. */ approvalVerified?: boolean; statedBy: string;
  totals: ScenarioTotal[]; lines: ScenarioLine[];
  /** Costs that belong here but could not be counted. */
  leftOut: Array<{ id: string; title: string; why: string }>;
  notes: string[];
  /** What twice as much of each quantity adds a month, the largest first. */
  matters: Array<{ id: string; what: string; currency: string; adds: string }>;
  /** False when something is left out, or a charge could not be read. */
  complete: boolean;
}
export interface ScenarioComparison { results: ScenarioResult[]; /** The scenario that costs least, only when that holds for every quantity in its range. */ lowest?: string }

interface Priced { cost: RevimCost; price: PriceUnit; use: ScenarioUse; free: bigint; least: bigint }
function charge({ cost, price, use, free, least }: Priced, units: bigint, people: bigint): bigint {
  const used = use.each ? units * people / ONE : units, billed = used > free ? used - free : 0n;
  const amount = divide(exact(cost.amount!) * billed, exact(price.size) * (price.every === "year" ? 12n : 1n));
  return used > 0n && amount < least ? least : amount;
}

function workOut(document: ScenarioDocument, scenario: RevimScenario, now: Date): ScenarioResult & { low: Map<string, bigint>; high: Map<string, bigint> } {
  const costs = document.costs ?? [], low = new Map<string, bigint>(), high = new Map<string, bigint>(), once = new Map<string, bigint>(), priced: Priced[] = [];
  const lines: ScenarioLine[] = [], leftOut: ScenarioResult["leftOut"] = [], notes: string[] = [], old: string[] = [];
  const add = (sums: Map<string, bigint>, currency: string, value: bigint) => { sums.set(currency, (sums.get(currency) ?? 0n) + value); };
  const uses = new Map(scenario.uses.map(use => [use.costId, use])), without = new Set(scenario.without), people = scenario.people === undefined ? undefined : exact(scenario.people);
  let doubt = false;
  const skip = (cost: { id: string; title: string }, why: string) => { leftOut.push({ id: cost.id, title: cost.title, why }); if (why !== SHARE) doubt = true; };
  const count = (cost: RevimCost, from: bigint, to: bigint, every: PriceUnit["every"], how: string) => {
    const facts = costFacts(cost, now), currency = cost.currency!, range = to === from ? "" : ` to ${money(to)}`;
    if (every === "once") add(once, currency, to); else { add(low, currency, from); add(high, currency, to); }
    if (!low.has(currency)) { low.set(currency, 0n); high.set(currency, 0n); }
    if (facts.outdated) old.push(`"${cost.title}"`);
    lines.push({ id: cost.id, title: cost.title, amount: `${currency} ${money(from)}${range} ${every === "once" ? "once" : "per month"}`, how, ...(facts.origin ? { source: facts.origin } : {}) });
  };
  for (const id of uses.keys()) if (!costs.some(cost => cost.id === id)) skip({ id, title: id }, "this price is no longer recorded");
  for (const cost of costs) {
    if (without.has(cost.id)) continue;
    const use = uses.get(cost.id), price = cost.per ? readUnit(cost.per) : undefined;
    if (cost.kind === "allocated") { skip(cost, SHARE); continue; }
    if (cost.approval !== "approved") { skip(cost, "nobody has approved it"); continue; }
    if (!isCostSigned(document, cost)) { skip(cost, "its approval is not verified here"); continue; }
    if (cost.kind === "unknown") { skip(cost, "the amount is not known"); continue; }
    if (costProblems(cost).length) { skip(cost, "the record is not complete"); continue; }
    if (cost.kind !== "price") {
      if (use) notes.push(`"${cost.title}" is not a price for one unit, so its quantity is not used.`);
      if (!price || price.size !== "1" || !["month", "year", "once"].includes(price.unit)) { skip(cost, `"${cost.per}" is not a month, a year or once`); continue; }
      const amount = price.every === "year" ? divide(exact(cost.amount!), 12n) : exact(cost.amount!);
      count(cost, amount, amount, price.every, `${costFacts(cost, now).label}: ${costFacts(cost, now).amount}`);
      continue;
    }
    if (!use) { skip(cost, "it has no quantity here"); continue; }
    if (!price) { skip(cost, `it is not clear how much "${cost.per}" is. Write it like "1,000 minutes"`); continue; }
    if (use.each && people === undefined) { skip(cost, "nobody said how many people there are"); continue; }
    const free = cost.allowance ? freeUnits(cost, price) : 0n, least = cost.minimum ? smallest(cost, price) : 0n;
    if (free === undefined) notes.push(`The free allowance of "${cost.title}" (${cost.allowance}) is not taken off, so it may cost less.`);
    if (least === undefined) notes.push(`The minimum charge of "${cost.title}" (${cost.minimum}) is not counted, so it may cost more.`);
    if (free === undefined || least === undefined) doubt = true;
    const item: Priced = { cost, price, use, free: free ?? 0n, least: least ?? 0n };
    priced.push(item);
    const units = `${grouped(use.units)}${use.upTo ? ` to ${grouped(use.upTo)}` : ""} ${unitName(cost.per!)}${use.each ? ` each for ${grouped(scenario.people!)} people` : ""}`;
    count(cost, charge(item, exact(use.units), people ?? 0n), charge(item, exact(use.upTo ?? use.units), people ?? 0n), price.every,
      `${units} at ${costFacts(cost, now).amount}${free ? `, after ${cost.allowance} free` : ""}${least ? `, at least ${cost.minimum}` : ""}${use.why ? `. Assumed: ${use.why}` : ""}`);
  }
  for (const { cost } of priced) for (const other of costs) if (["estimated", "forecast"].includes(other.kind) && lines.some(line => line.id === other.id) && [other.title, other.provider].some(name => name && [cost.title, cost.provider].some(own => own?.toLowerCase() === name.toLowerCase()))) notes.push(`"${other.title}" may already contain "${cost.title}". Leave one of them out if it does.`);
  if (old.length) notes.push(`Look again at ${old.slice(0, 5).join(", ")}${old.length > 5 ? ` and ${old.length - 5} more` : ""}. The amount was read more than ${COST_MAX_AGE} days ago.`);

  const matters: Array<ScenarioResult["matters"][number] & { by: bigint }> = [], monthly = priced.filter(item => item.price.every !== "once");
  const twice = (id: string, what: string, items: Priced[], units: bigint, persons: bigint) => {
    const more = new Map<string, bigint>();
    for (const item of items) add(more, item.cost.currency!, charge(item, exact(item.use.units) * units, (people ?? 0n) * persons) - charge(item, exact(item.use.units), people ?? 0n));
    for (const [currency, by] of more) if (by >= ONE / 200n) matters.push({ id, what, currency, adds: money(by), by });
  };
  twice("people", "people", monthly.filter(item => item.use.each), 1n, 2n);
  for (const item of monthly) twice(item.cost.id, item.cost.title, [item], 2n, 1n);
  matters.sort((a, b) => a.currency.localeCompare(b.currency) || (a.by === b.by ? 0 : a.by > b.by ? -1 : 1));

  const { id, title, text, approval, statedBy } = scenario;
  return {
    id, title, ...(text ? { text } : {}), ...(scenario.people ? { people: scenario.people } : {}), approval, ...(approval === "approved" ? { approvalVerified: isScenarioSigned(document, scenario) } : {}), statedBy, lines, leftOut, notes, complete: !doubt, low, high,
    totals: [...low.keys()].sort().map(currency => ({ currency, month: money(low.get(currency)!), ...(high.get(currency) === low.get(currency) ? {} : { monthHigh: money(high.get(currency)!) }), ...(once.has(currency) ? { once: money(once.get(currency)!) } : {}) })),
    matters: matters.map(({ by: _by, ...item }) => item)
  };
}
const SHARE = "it is a share of another cost, which would count twice";

type ScenarioDocument = Pick<RevimDocument, "project" | "costs" | "scenarios">;
/** Every scenario worked out from the same recorded costs, so that they can be put side by side. */
export function compareScenarios(document: ScenarioDocument, now = new Date()): ScenarioComparison {
  const worked = (document.scenarios ?? []).filter(item => !scenarioProblems(item).length).map(item => workOut(document, item, now));
  const comparable = worked.length > 1 && worked.every(item => item.complete && item.totals.length === 1 && item.totals[0]!.currency === worked[0]!.totals[0]!.currency && item.totals[0]!.once === worked[0]!.totals[0]!.once);
  const currency = worked[0]?.totals[0]?.currency ?? "";
  const lowest = comparable ? worked.find(item => worked.every(other => other === item || item.high.get(currency)! < other.low.get(currency)!)) : undefined;
  return { results: worked.map(({ low: _low, high: _high, ...item }) => item), ...(lowest ? { lowest: lowest.id } : {}) };
}

/** The amount in words. It says at once when something is missing. */
export function scenarioTotal(result: ScenarioResult): string {
  if (!result.totals.length) return "nothing can be worked out yet";
  return `about ${result.totals.map(({ currency, month, monthHigh, once }) => `${currency} ${month}${monthHigh ? ` to ${monthHigh}` : ""} per month${once ? ` and ${currency} ${once} once` : ""}`).join(", ")}${result.leftOut.some(item => item.why !== SHARE) ? ", not complete" : ""}`;
}
export const mattersLine = (result: ScenarioResult): string => result.matters.length ? `Twice as much would add a month: ${result.matters.slice(0, 5).map(item => `${item.what} ${item.currency} ${item.adds}`).join(", ")}.` : "";
/** One scenario for a terminal: the amount, then what it rests on. */
export function scenarioLines(result: ScenarioResult): string[] {
  return [
    `${result.title}: ${scenarioTotal(result)}`, result.approval === "suggested" ? `Suggested by ${result.statedBy}, not approved` : result.approvalVerified ? "" : "Marked as approved, not verified here", result.text ? `Assumes: ${result.text}` : "",
    ...result.lines.map(line => `${line.title}: ${line.amount}. ${line.how}. Source: ${line.source}`), ...result.leftOut.map(item => `Not counted: ${item.title}, because ${item.why}`), ...result.notes, mattersLine(result)
  ].filter(Boolean);
}

/** What stops a record from being a valid scenario. Used for stored documents and for edits. */
export function scenarioProblems(value: unknown): string[] {
  if (!record(value)) return ["must be an object"];
  const problems: string[] = [], number = (item: unknown) => typeof item === "string" && NUMBER.test(item);
  if (!filled(value.title)) problems.push("title is required");
  if (!["approved", "suggested"].includes(String(value.approval))) problems.push("approval is invalid");
  if (typeof value.statedBy !== "string") problems.push("statedBy must be a string");
  if (value.text !== undefined && !filled(value.text)) problems.push("text must be a non-empty string");
  if (value.people !== undefined && (typeof value.people !== "string" || !/^\d{1,12}$/.test(value.people))) problems.push("people must be a whole number in quotes, such as \"500\"");
  if (value.without !== undefined && (!Array.isArray(value.without) || value.without.some(id => typeof id !== "string"))) problems.push("without must contain cost ids");
  const unsigned = signatureProblem(value.signature);
  if (unsigned) problems.push(unsigned);
  if (!Array.isArray(value.uses)) return [...problems, "uses must be an array"];
  if (value.uses.length > MAX_USES) problems.push(`uses has more than ${MAX_USES} items`);
  const seen = new Set<unknown>();
  for (const use of value.uses) {
    if (!record(use) || !filled(use.costId)) { problems.push("each quantity needs the costId of a price"); continue; }
    if (seen.has(use.costId)) problems.push(`${use.costId} is listed twice`);
    seen.add(use.costId);
    if (!number(use.units) || (use.upTo !== undefined && !number(use.upTo))) problems.push("a quantity must be a plain number in quotes, such as \"40000\"");
    else if (use.upTo !== undefined && exact(use.upTo as string) < exact(use.units as string)) problems.push("upTo is smaller than units");
    if (use.each !== undefined && typeof use.each !== "boolean") problems.push("each must be true or false");
    if (use.why !== undefined && !filled(use.why)) problems.push("why must be a non-empty string");
  }
  return problems;
}
/** Stricter rules for something newly written, on top of `scenarioProblems`. */
export function newScenarioProblems(scenario: RevimScenario, costs: ReadonlyMap<string, RevimCost>): string[] {
  const problems = scenarioProblems(scenario);
  if (problems.length) return problems;
  for (const id of [...scenario.uses.map(use => use.costId), ...(scenario.without ?? [])]) if (!costs.has(id)) problems.push(`no cost has the id ${id}`);
  for (const { costId } of scenario.uses) if (costs.has(costId) && costs.get(costId)!.kind !== "price") problems.push(`"${costs.get(costId)!.title}" is not a price for one unit, so it takes no quantity`);
  if (!scenario.people && scenario.uses.some(use => use.each)) problems.push("say how many people there are, because a quantity is for each person");
  if ([scenario.title, scenario.text, ...scenario.uses.map(use => use.why)].some(text => text && redact(text).count)) problems.push("a field contains something that looks like a credential. Leave it out");
  return problems;
}
