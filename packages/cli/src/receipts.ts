// What Revim itself last wrote about each piece of work, kept outside the project. The record in .revim can be changed by whoever
// works in the project, and then no longer fits its receipt. A program that also writes in the home folder can change both.
import { createHash, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { canonicalJson } from "@revim/core";
import { homeFolder } from "./signing.js";

/** `next` is set while a record is being written, so that a process stopped in between leaves no false alarm. */
interface Receipt { digest?: string; next?: string; /** Being removed by Revim itself. */ gone?: true; /** How the project was when the work started. */ before?: string }
interface Book { since: string; items: Record<string, Receipt> }
interface Item { id: string; startedAt: string }
/** `changed`: not what Revim wrote. `added`: Revim wrote no such record. `unchecked`: from before Revim kept receipts here. */
export type RecordState = "changed" | "added" | "unchecked";

export const digestOf = (text: string): string => createHash("sha256").update(text).digest("hex");
const digest = (item: object): string => digestOf(canonicalJson(JSON.parse(JSON.stringify(item))));
const fileOf = (root: string): string => path.join(homeFolder(), "receipts", `${digestOf(root).slice(0, 32)}.json`);

function load(root: string): Book | undefined {
  try {
    const book = JSON.parse(fs.readFileSync(fileOf(root), "utf8")) as Book;
    return typeof book?.since === "string" && typeof book.items === "object" && book.items !== null ? { since: book.since, items: Object.assign(Object.create(null), book.items) } : undefined;
  } catch { return undefined; }
}
function save(root: string, book: Book): void {
  const file = fileOf(root), temporary = `${file}.${randomUUID()}.tmp`;
  // Work must go on where the home folder cannot be written. Its records then show as not checked, or as not fitting.
  try { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); fs.writeFileSync(temporary, JSON.stringify(book, null, 1), { flag: "wx", mode: 0o600 }); fs.renameSync(temporary, file); }
  catch { try { fs.rmSync(temporary, { force: true }); } catch { /* It was never made. */ } }
}
const fits = (receipt: Receipt | undefined, item: object): boolean => { const own = receipt && digest(item); return Boolean(own) && (receipt!.digest === own || receipt!.next === own); };

/** A process that was stopped left notes about records that it may or may not have written. The records say which. */
function settle(book: Book, records: Item[]): void {
  const present = new Map(records.map(item => [item.id, item]));
  for (const [id, receipt] of Object.entries(book.items)) {
    const record = present.get(id), { next, gone } = receipt;
    delete receipt.next; delete receipt.gone;
    if (record && next && digest(record) === next) receipt.digest = next;
    else if (!record && (gone || !receipt.digest)) delete book.items[id];
  }
}

/** Called before records are written, by the process that holds their lock. Returns what to do once they are. */
export function prepareReceipts(root: string, before: Item[], after: Item[], started: Record<string, string> = {}): () => void {
  const book = load(root) ?? { since: new Date().toISOString(), items: Object.create(null) as Book["items"] }, earlier = new Map(before.map(item => [item.id, item]));
  settle(book, before);
  const kept = new Set(after.map(item => item.id));
  for (const { id } of before) if (!kept.has(id) && book.items[id]) book.items[id]!.gone = true;
  for (const item of after) {
    const old = earlier.get(item.id), known = book.items[item.id];
    // Work on a record that somebody changed does not make it a good one.
    if (old && (digest(old) === digest(item) || !fits(known, old))) continue;
    book.items[item.id] = { ...known, ...(old ? { digest: digest(old) } : {}), next: digest(item), ...(started[item.id] ? { before: started[item.id] } : {}) };
  }
  save(root, book);
  return () => {
    settle(book, after);
    save(root, book);
  };
}
/** Compares the records with what Revim wrote. */
export function checkReceipts(root: string, items: Item[]): { states: Map<string, RecordState>; missing: number } {
  const book = load(root), states = new Map<string, RecordState>(), present = new Set(items.map(item => item.id));
  for (const item of items) {
    const receipt = book?.items[item.id];
    if (receipt ? !fits(receipt, item) : book && !(item.startedAt < book.since)) states.set(item.id, receipt ? "changed" : "added");
    else if (!receipt) states.set(item.id, "unchecked");
  }
  return { states, missing: Object.entries(book?.items ?? {}).filter(([id, receipt]) => receipt.digest && !receipt.gone && !present.has(id)).length };
}
/** False when the starting point of this work is not the one Revim wrote. */
export function startFits(root: string, id: string, text: string): boolean {
  const before = load(root)?.items[id]?.before;
  return before === undefined || before === digestOf(text);
}
/** A person looked at the records as they are now. */
export function acceptRecords(root: string, items: Item[]): void {
  const old = load(root)?.items ?? {};
  save(root, { since: new Date().toISOString(), items: Object.fromEntries(items.map(item => [item.id, { digest: digest(item), ...(old[item.id]?.before ? { before: old[item.id]!.before } : {}) }])) });
}
/** One sentence when something does not fit, or nothing. */
export function recordsWarning({ states, missing }: ReturnType<typeof checkReceipts>): string | undefined {
  const count = (state: RecordState) => [...states.values()].filter(item => item === state).length, changed = count("changed"), added = count("added");
  const parts = [changed && `${changed} changed`, added && `${added} added`, missing && `${missing} missing`].filter(Boolean);
  return parts.length ? `Records of earlier work were changed outside Revim: ${parts.join(", ")}. A person can look at them with: revim records` : undefined;
}
