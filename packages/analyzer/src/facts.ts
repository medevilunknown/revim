import { createHash } from "node:crypto";
import type { RevimClaim, RevimDocument, RevimEvidence, RevimNode as CoreNode, RevimRelationship, RevimView } from "@revim/core";

import type { NotebookCell } from "./notebook.js";
import type { LanguagePack } from "./packs.js";
import type { Flow } from "./uses.js";

export interface SourceInput { path: string; content: string }
export type RevimNode = CoreNode & { tags: string[]; claims?: RevimClaim[] };
export interface GeneratedDocument extends Omit<RevimDocument, "nodes"> {
  nodes: RevimNode[];
  evidence: RevimEvidence[];
  views: RevimView[];
  annotations: NonNullable<RevimDocument["annotations"]>;
}

export interface SymbolReference { name: string; line: number; fingerprint?: string }
export interface ImportReference {
  specifier: string;
  line: number;
  /** Names taken from the module, where the language states them. */
  names?: string[];
  /** Which of a language pack's import rules matched. */
  rule?: number;
  /** Only asks where a package is, whatever is taken from it. Any file of it will do. */
  whole?: true;
  /** What the statement takes from the module, for a reader. */
  takes?: string[];
}
export interface RouteReference { method: string; path: string; line: number; /** Names in the call that registers it, where a parser read them, such as `users.create`. */ names?: string[] }
/** A request to a path on the project's own server. */
export interface RequestReference { method: string; path: string; line: number }
export interface TableReference {
  name: string;
  line: number;
  columns: string[];
  /** Tables this one points at through a foreign key. */
  references: Array<{ table: string; line: number }>;
  rowSecurity?: number;
  policies: Array<{ name: string; line: number }>;
  /** False when the statement alters a table that was created elsewhere. */
  created: boolean;
}
export interface DataAccessReference { table: string; access: "reads" | "writes"; line: number }
/** What one file states about itself. Everything here is read from text; nothing is executed. */
export interface SourceFacts {
  imports: ImportReference[];
  symbols: SymbolReference[];
  /** Local modules whose exports this file passes on. */
  reexports: string[];
  /** Leading comment, quoted from the file. */
  documentation?: { text: string; line: number };
  routes?: RouteReference[];
  requests?: RequestReference[];
  tables?: TableReference[];
  dataAccess?: DataAccessReference[];
  /** Things particular to the language, recognised by their keywords. */
  concepts?: Array<{ name: string; line: number }>;
  /** Package or module name the file declares. */
  package?: string;
  /** Identifiers used in the file, for languages whose imports name a package rather than a file. */
  uses?: Set<string>;
  /** Digest of the code without comments and spacing. Left out, the text as a whole is used. */
  fingerprint?: string;
  /** Digests of functions and methods that are not exported themselves. */
  internals?: Record<string, string>;
  /** What each definition uses, for a language read by its parser. */
  flow?: Flow;
  /** The cells of a notebook that hold code. */
  cells?: NotebookCell[];
  /** First syntax error, when the file could not be read completely. */
  problem?: { line: number; message: string };
}
export type ImportTarget = { file: string } | { external: string; title: string; summary: string };
export interface Project {
  readonly paths: Set<string>;
  readonly facts: Map<string, SourceFacts>;
  readonly configFiles: SourceInput[];
}
/** Most languages are described as a `LanguagePack` instead, and need no code. */
export interface LanguageAdapter {
  readonly id: string;
  readonly name: string;
  readonly extensions: readonly string[];
  /** Project files, other than source, that `prepare` needs. */
  readonly configFiles?: RegExp;
  /** How comments and text are written, for a language read as text. */
  readonly style?: Masking;
  /** The description this reader was made from. */
  readonly pack?: LanguagePack;
  inspect(path: string, content: string): SourceFacts;
  /** Called once per analysis, with the files of this language; returns a resolver for this project's imports. Unknown local imports resolve to nothing, and what is left out on purpose to "skip". */
  prepare(project: Project, own?: Set<string>): (importer: string, reference: ImportReference) => ImportTarget[] | "skip";
}

export function normalizeSourcePath(sourcePath: string): string {
  const normalized = sourcePath.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`Source path must be workspace-relative: ${sourcePath}`);
  }
  const parts: string[] = [];
  for (const part of normalized.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") throw new Error(`Source path escapes the workspace: ${sourcePath}`);
    parts.push(part);
  }
  return parts.join("/");
}

/** A route below the address that its file states for all of them. */
export const below = (prefix: string, route: string): string => { const base = `/${prefix.replace(/^\/+|\/+$/g, "")}`; return base === "/" ? route : route === "/" ? base : `${base}/${route.replace(/^\//, "")}`; };

/** Turns a raw comment into one quotable sentence, or nothing when it does not state a purpose. */
export function purposeSentence(raw: string): string | undefined {
  const text = raw
    .replace(/^\/\*+|\*+\/$/g, "").split("\n").map(line => line.replace(/^\s*(?:\/\/+|#+|\*)\s?/, "").trim())
    .filter(line => !line.startsWith("@")).join(" ").replace(/\{@\w+\s+([^}]*)\}/g, "$1").replace(/<\/?[a-z][^>]*>/gi, " ").replace(/\s+/g, " ").trim();
  // Licence headers, tool directives and commented-out code do not state a purpose.
  if (text.length < 12 || /copyright|licen[sc]e|eslint|prettier|ts-(?:check|nocheck|ignore)|<reference|use strict|coding[:=]|noqa|pylint|go:build|\+build|code generated/i.test(raw) || /[;{}]\s*$/.test(text)) return undefined;
  const sentence = /^.{12,}?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
  return sentence.length > 240 ? `${sentence.slice(0, 239)}…` : sentence;
}

/** The purpose stated right above a definition, or else at the top of the file. `between` matches lines that may stand in the gap, such as attributes. */
export function statedPurpose(content: string, line: number | undefined, comment: RegExp, between = /^(?!)/): { text: string; line: number } | undefined {
  const lines = content.split("\n");
  const read = (first: number, last: number) => { const text = last >= first && purposeSentence(lines.slice(first, last + 1).join("\n").trim()); return text ? { text, line: first + 1 } : undefined; };
  let above: { text: string; line: number } | undefined;
  if (line) {
    let end = line - 2;
    while (end >= 0 && between.test(lines[end]) && !comment.test(lines[end])) end -= 1;
    let start = end;
    while (start >= 0 && comment.test(lines[start])) start -= 1;
    above = read(start + 1, end);
  }
  if (above) return above;
  let start = 0;
  while (start < lines.length && /^\s*$|^<\?php\s*$|^#!/.test(lines[start])) start += 1;
  let end = start;
  while (end < lines.length && comment.test(lines[end])) end += 1;
  return read(start, end - 1);
}

export interface Masking { line: string[]; block?: [string, string]; quotes: string[]; triple?: string[] }
/**
 * Code nested thousands deep, as a program or an attacker can write it, is more than a parser can follow. One such file
 * must not stop the reading of all others. Any other error is passed on.
 */
export function unlessTooDeep<T>(read: () => T, otherwise: () => T): T {
  try { return read(); } catch (error) { if (error instanceof RangeError && /call stack/i.test(error.message)) return otherwise(); throw error; }
}
export const TOO_DEEP = "Nested too deeply to be read";
/**
 * Replaces comments and string contents with spaces. Offsets and line breaks are preserved, so a match in the
 * masked text can be read back from the original.
 */
export function mask(content: string, style: Masking): string {
  let result = "";
  let index = 0;
  const blank = (end: number) => { result += content.slice(index, end).replace(/[^\n]/g, " "); index = end; };
  const until = (token: string, from: number) => { const end = content.indexOf(token, from); return end < 0 ? content.length : end + token.length; };
  while (index < content.length) {
    if (style.line.some(token => content.startsWith(token, index))) { const end = content.indexOf("\n", index); blank(end < 0 ? content.length : end); continue; }
    if (style.block && content.startsWith(style.block[0], index)) { blank(until(style.block[1], index + style.block[0].length)); continue; }
    const triple = style.triple?.find(token => content.startsWith(token, index));
    if (triple) { blank(until(triple, index + triple.length)); continue; }
    const quote = style.quotes.find(token => content[index] === token);
    if (quote) {
      let end = index + 1;
      while (end < content.length && content[end] !== quote && (quote === "`" || content[end] !== "\n")) end += content[end] === "\\" && quote !== "`" ? 2 : 1;
      blank(Math.min(content.length, end + 1));
      continue;
    }
    result += content[index]; index += 1;
  }
  return result;
}

/** Fast repeated offset-to-line lookups for one file. */
export function lineCounter(content: string): (offset: number) => number {
  const starts = [0];
  for (let index = content.indexOf("\n"); index >= 0; index = content.indexOf("\n", index + 1)) starts.push(index + 1);
  return offset => {
    let low = 0, high = starts.length - 1;
    while (low < high) { const middle = (low + high + 1) >> 1; if (starts[middle] <= offset) low = middle; else high = middle - 1; }
    return low + 1;
  };
}

/** Supabase and similar builders: `.from("posts").select()`. The method after it tells a table from a list or a storage bucket. */
export function tableCalls(content: string, code: string, lineAt: (offset: number) => number, names: Map<string, string>): DataAccessReference[] {
  return [...content.matchAll(/\.\s*from\(\s*(?:(['"])([\w.]+)\1|(?:\w+\.)?(\w+))\s*,?\s*\)\s*[!?]?\s*\.\s*(select|stream|insert|update|upsert|delete)\b/g)].flatMap(match => {
    const table = match[2] ?? names.get(match[3]);
    if (!table || code[match.index] !== "." || /\bstorage\s*$/.test(code.slice(Math.max(0, match.index - 40), match.index))) return [];
    return [{ table: table.toLowerCase(), access: match[4] === "select" || match[4] === "stream" ? "reads" as const : "writes" as const, line: lineAt(match.index + match[0].indexOf("from")) }];
  });
}

export const digest = (text: string): string => createHash("sha256").update(text).digest("base64url").slice(0, 12);

/** The text without comments, blank lines and trailing spaces. Indentation stays, because in some languages it is meaning. */
export function codeOnly(content: string, style: Masking): string {
  let result = "", index = 0;
  const quotes = [...(style.triple ?? []), ...style.quotes];
  while (index < content.length) {
    if (style.line.some(token => content.startsWith(token, index))) { const end = content.indexOf("\n", index); index = end < 0 ? content.length : end; continue; }
    if (style.block && content.startsWith(style.block[0], index)) { const end = content.indexOf(style.block[1], index + style.block[0].length); index = end < 0 ? content.length : end + style.block[1].length; result += " "; continue; }
    const quote = quotes.find(token => content.startsWith(token, index));
    if (!quote) { result += content[index]; index += 1; continue; }
    let end = index + quote.length;
    while (end < content.length && !content.startsWith(quote, end) && (quote.length > 1 || quote === "`" || content[end] !== "\n")) end += content[end] === "\\" && quote !== "`" ? 2 : 1;
    end = Math.min(content.length, end + quote.length);
    result += content.slice(index, end); index = end;
  }
  return result.split("\n").map(line => line.trimEnd()).filter(Boolean).join("\n");
}
/**
 * Adds digests to facts read without a parser. A definition runs from its line to the next line that starts in the
 * first column, so only top-level definitions get one of their own.
 */
export function withFingerprints<T extends SourceFacts>(facts: T, content: string, style: Masking): T {
  const lines = content.split("\n");
  const block = (line: number): string | undefined => {
    if (!/^\S/.test(lines[line - 1] ?? "")) return undefined;
    let end = line;
    while (end < lines.length && (/^\s|^$/.test(lines[end]) || /^[)\]}{]/.test(lines[end]))) { end += 1; if (/^}/.test(lines[end - 1])) break; }
    return digest(codeOnly(lines.slice(line - 1, end).join("\n"), style));
  };
  return { ...facts, fingerprint: digest(codeOnly(content, style)), symbols: facts.symbols.map(symbol => { const fingerprint = block(symbol.line); return fingerprint ? { ...symbol, fingerprint } : symbol; }) };
}

/** Of packages with the same name, the one nearest to the top. The others are usually copies for tests. */
export const outermost = <T extends { directory: string }>(items: T[]): T => [...items].sort((a, b) => depthOf(a.directory) - depthOf(b.directory) || a.directory.localeCompare(b.directory))[0];
export const depthOf = (directory: string): number => directory === "." ? 0 : directory.split("/").length;
