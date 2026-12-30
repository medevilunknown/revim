// What is different inside the code of one file: a value, a condition, a step. Facts only; what it means is left to the reader.
import type { ChangeFact } from "./changes.js";

export type CodeChangeKind = "condition" | "value" | "formula" | "type" | "added" | "removed" | "order";
/** Code that uses a definition. An empty symbol is code that runs when the file loads. */
export interface CodeUser { path: string; symbol: string; line: number; /** 1 names it directly; more goes through others. */ distance: number; /** It hands on the whole file as one value, or a name was not found, so it could use this. */ maybe?: true; /** It does not use the step before it, but sends this request to it. */ asks?: string }
/** A route or page where code comes out, and the way there. */
export interface CodeOutlet { method: string; /** As it is registered. What another file puts before it is not known. */ route: string; path: string; line: number; /** From the changed code to the one that answers. Empty when that is the changed code itself. */ through: CodeUser[]; /** On the way is a whole object or file, whose user may use another part of it. */ maybe?: true }
export interface CodeChange {
  kind: CodeChangeKind;
  /** The function, class or method it is in. */
  in?: string;
  /** What the value belongs to, for example `options.retry.times`. */
  name?: string;
  before?: string;
  after?: string;
  /** Line in the version compared up to. For something removed, where it was. */
  line: number;
  /** What follows from the two versions alone, for example "24 times as much". */
  note?: string;
  /** It looks like a password or key, so neither value is recorded. */
  secret?: boolean;
  /** `parser` compared the structure of the code, `text` compared lines. */
  read: "parser" | "text";
  /** Code that uses what changed, nearest first. Left out where Revim cannot follow uses. */
  users?: CodeUser[];
  /** Uses beyond those listed. */
  moreUsers?: number;
  /** Routes and pages where it comes out, nearest first. */
  outlets?: CodeOutlet[];
  moreOutlets?: number;
}
/** Said instead of a comparison when a parser cannot follow the code. */
export const NOT_COMPARED = "Nested too deeply to compare";
export const CODE_KINDS: Record<CodeChangeKind, string> = { condition: "Condition", value: "Value", formula: "Calculation", type: "Type", added: "Added", removed: "Removed", order: "Order" };

export const userName = (user: CodeUser): string => `${user.symbol || "the code that runs on load"} in ${user.path}`;
/** An address as a reader says it: `POST /checkout`, or `the page /cart`. */
export const outletName = (outlet: Pick<CodeOutlet, "method" | "route">): string => `${outlet.method === "PAGE" ? "the page " : outlet.method === "ANY" ? "" : `${outlet.method} `}${outlet.route}`;
/** Those that are certain, those that are only possible, and how many are not listed. Certain ones come first, so what was left out may be either. */
export function outletGroups({ outlets = [], moreOutlets = 0 }: Pick<CodeChange, "outlets" | "moreOutlets">, limit: number): { sure: CodeOutlet[]; could: CodeOutlet[]; more: number } {
  const shown = outlets.slice(0, limit);
  return { sure: shown.filter(item => !item.maybe), could: shown.filter(item => item.maybe), more: outlets.length - shown.length + moreOutlets };
}
function outletsText(change: Pick<CodeChange, "outlets" | "moreOutlets">): string {
  const { sure, could, more } = outletGroups(change, 3), say = (label: string, list: CodeOutlet[]) => list.length ? ` ${label} ${list.map(outletName).join(", ")}.` : "";
  return `${say("Comes out at", sure)}${say("Could come out at", could)}${more ? ` ${more} more ${more === 1 ? "address is" : "addresses are"} not listed.` : ""}`;
}
/** The steps between the changed code and the address, in order. A request on the way is said, because it is not a use. */
export function wayText(outlet: CodeOutlet): string {
  const steps = outlet.through.map(step => `${step.symbol || step.path}${step.asks ? ` (which asks ${step.asks.replace(/^(?:PAGE|ANY) /, "")})` : ""}`);
  return steps.length > 5 ? `${steps.slice(0, 2).join(", ")}, ${steps.length - 4} more, ${steps.slice(-2).join(", ")}` : steps.join(", ");
}
/** Certain users come first in the list, so what is left out after an uncertain one is uncertain too. */
function usersText(change: CodeChange): string {
  const users = change.users ?? [], sure = users.filter(user => !user.maybe), could = users.filter(user => user.maybe), left = change.moreUsers ?? 0;
  const some = (list: typeof users, more: number) => { const rest = Math.max(0, list.length - 3) + more; return `${list.slice(0, 3).map(userName).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`; };
  const out = outletsText(change);
  return `${sure.length ? ` Used by ${some(sure, could.length ? 0 : left)}.` : ""}${could.length ? ` Could also be used by ${some(could, left)}.` : ""}${out}`;
}
/** One line for a terminal or an agent. */
export function describeCode(change: CodeChange, options: { users?: boolean } = {}): string {
  const whole = Boolean(change.name) && change.before === undefined && change.after === undefined && !change.secret && (change.kind === "added" || change.kind === "removed");
  const where = change.in && change.in !== change.name ? `${change.in}, ` : "", name = whole ? "" : change.name ? `${change.name}: ` : change.kind === "condition" ? "condition: " : "";
  const what = whole ? `${change.kind === "added" ? "adds" : "removes"} ${change.name}` : change.secret ? "changed (looks secret, so it is not shown)" : change.kind === "added" ? `adds ${change.after ?? ""}`.trim() : change.kind === "removed" ? `removes ${change.before ?? ""}`.trim() : change.kind === "order" ? "the same steps in another order" : change.before === undefined && change.after === undefined && change.note ? "" : `${change.before ?? "nothing"} → ${change.after ?? "nothing"}`;
  const users = options.users === false ? "" : usersText(change);
  // Too much is different to show both sides, so the note is all there is to say.
  if (!what && change.note) return `${change.in || change.name || "The code"}: ${change.note[0].toLowerCase()}${change.note.slice(1)}, line ${change.line}.${users}`;
  return `${where}${name}${what}${change.note ? ` (${change.note})` : ""}, line ${change.line}.${users}`;
}

/** The facts that lift a file above others in a list. The pieces themselves carry the detail. */
export function codeFact(changes: CodeChange[]): ChangeFact[] {
  const say = (kind: "condition" | "value", one: string, many: string): ChangeFact[] => {
    const found = changes.filter(item => item.kind === kind), names = [...new Set(found.map(item => (kind === "value" ? item.name : undefined) ?? item.in ?? "").filter(Boolean))];
    return found.length ? [{ kind, text: `${found.length === 1 ? one : `${found.length} ${many}`} changed${names.length ? `: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}` : ""}`, certainty: "confirmed" }] : [];
  };
  return [...say("condition", "A condition", "conditions"), ...say("value", "A value", "values")];
}
