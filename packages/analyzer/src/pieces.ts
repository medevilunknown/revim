// What every comparison of code and settings shares: limits, wording, secrets and pairing.
import { redact, type CodeChange } from "@revim/core";

/** Many are collected so that the weightiest can be kept. */
export const MAX_FOUND = 400, MAX_CHANGES = 40, MAX_USERS_LISTED = 12, MAX_OUTLETS_LISTED = 5, MAX_STEPS = 12, MAX_TEXT = 160, MAX_ALIGN = 250_000;
export type Piece = Omit<CodeChange, "read" | "users" | "moreUsers" | "outlets" | "moreOutlets">;

export const SECRET_NAME = /pass(?:word|wd|phrase)?$|secret|token|credential|api[-_]?key|private[-_]?key|access[-_]?key|signing[-_]?key|encryption[-_]?key/i;
/** A long run of letters and digits without words is more likely a key than text. */
export const secretText = (text: string) => redact(text).count > 0 || /^[\w+/=-]{24,}$/.test(text) && /\d/.test(text) && /[a-z]/i.test(text);
export const lastWord = (name: string | undefined) => name?.split(".").at(-1) ?? "";
export const flatten = (text: string) => text.replace(/\s+/g, " ").trim();
export const cut = (text: string) => { const flat = flatten(text); return flat.length > MAX_TEXT ? `${flat.slice(0, MAX_TEXT - 1)}…` : flat; };
/** Two texts, each short enough to read, around the place where they differ. */
export function focus(before: string, after: string): [string, string] {
  if (before.length <= MAX_TEXT && after.length <= MAX_TEXT) return [before, after];
  const around = 40, shortest = Math.min(before.length, after.length);
  let start = 0, end = 0;
  while (start < shortest && before[start] === after[start]) start += 1;
  while (end < shortest - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  const from = Math.max(0, start - around), part = (text: string) => { const to = Math.min(text.length, text.length - end + around, from + MAX_TEXT); return `${from ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`; };
  return [part(before), part(after)];
}

export const round = (value: number) => Number(value.toPrecision(3)).toString();
export function span(milliseconds: number): string {
  const units: Array<[number, string]> = [[86_400_000 * 2, "day"], [3_600_000, "hour"], [60_000, "minute"], [1000, "second"]];
  for (const [size, name] of units) { const one = name === "day" ? 86_400_000 : size; if (milliseconds >= size) { const count = round(milliseconds / one); return `${count} ${name}${count === "1" ? "" : "s"}`; } }
  return `${round(milliseconds)} milliseconds`;
}
/** What two numbers say by themselves. A unit is only read from the end of the name. */
export function numberNote(name: string | undefined, before: number, after: number, shown: boolean): string | undefined {
  const notes: string[] = [];
  if (!shown) notes.push(`${before}, now ${after}`);
  if (before > 0 && after > 0) notes.push(after > before ? `${round(after / before)} times as much` : `${round(after / before * 100)}% of what it was`);
  const last = lastWord(name), unit = /(?:_ms|Ms|_millis|Millis|Milliseconds|_MS|_MILLISECONDS|_milliseconds)$/.test(last) ? 1 : /(?:_seconds|Seconds|_secs?|Secs?|_SECONDS|_SECS?|^seconds)$/.test(last) ? 1000 : /(?:Minutes|_minutes|_MINUTES|^minutes)$/.test(last) ? 60_000 : 0;
  if (unit && before > 0 && after > 0) notes.push(`${span(before * unit)}, now ${span(after * unit)}, going by the name`);
  return notes.length ? notes.join(". ") : undefined;
}

/** Pairs the items of two lists. Equal ones first; what is left between them is paired in order when it is the same kind of thing. */
export function align<T>(left: T[], right: T[], equal: (a: T, b: T) => boolean, alike: (a: T, b: T) => boolean, /** Tried after `alike`, for what has no closer match. */ related?: (a: T, b: T) => boolean): Array<[T | undefined, T | undefined]> | undefined {
  let start = 0, end = 0;
  while (start < left.length && start < right.length && equal(left[start], right[start])) start += 1;
  while (end < left.length - start && end < right.length - start && equal(left[left.length - 1 - end], right[right.length - 1 - end])) end += 1;
  const a = left.slice(start, left.length - end), b = right.slice(start, right.length - end);
  if (a.length * b.length > MAX_ALIGN) return a.length === b.length ? a.map((item, at) => [item, b[at]]) : undefined;
  const lengths = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) lengths[i][j] = equal(a[i], b[j]) ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  const pairs: Array<[T | undefined, T | undefined]> = [];
  let gone: T[] = [], come: T[] = [];
  const flush = () => {
    for (const item of gone) { let at = come.findIndex(other => alike(item, other)); if (at < 0 && related) at = come.findIndex(other => related(item, other) && !gone.some(rest => rest !== item && alike(rest, other))); if (at < 0) pairs.push([item, undefined]); else { for (const extra of come.splice(0, at)) pairs.push([undefined, extra]); pairs.push([item, come.shift()]); } }
    for (const item of come) pairs.push([undefined, item]);
    gone = []; come = [];
  };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && equal(a[i], b[j])) { flush(); i += 1; j += 1; }
    else if (j >= b.length || i < a.length && lengths[i + 1][j] >= lengths[i][j + 1]) { gone.push(a[i]); i += 1; }
    else { come.push(b[j]); j += 1; }
  }
  flush();
  return pairs;
}
