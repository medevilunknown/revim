import type { RevimClaim, RevimDocument, RevimEvidence, RevimNode as CoreNode, RevimRelationship, RevimView } from "@revim/core";

export interface SourceInput { path: string; content: string }
export type RevimNode = CoreNode & { tags: string[]; claims?: RevimClaim[] };
export interface GeneratedDocument extends Omit<RevimDocument, "nodes"> {
  nodes: RevimNode[];
  evidence: RevimEvidence[];
  views: RevimView[];
  annotations: NonNullable<RevimDocument["annotations"]>;
}

export interface SymbolReference { name: string; line: number }
export interface ImportReference {
  specifier: string;
  line: number;
  /** Names taken from the module, where the language states them. */
  names?: string[];
}
export interface RouteReference { method: string; path: string; line: number }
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
  /** Package or module name the file declares. */
  package?: string;
  /** Identifiers used in the file, for languages whose imports name a package rather than a file. */
  uses?: Set<string>;
  /** First syntax error, when the file could not be read completely. */
  problem?: { line: number; message: string };
}
export type ImportTarget = { file: string } | { external: string; title: string; summary: string };
export interface Project {
  readonly paths: Set<string>;
  readonly facts: Map<string, SourceFacts>;
  readonly configFiles: SourceInput[];
}
/** Adding a language means implementing this and listing it in `languages.ts`. */
export interface LanguageAdapter {
  readonly id: string;
  readonly name: string;
  readonly extensions: readonly string[];
  /** Project files, other than source, that `prepare` needs. */
  readonly configFiles?: RegExp;
  inspect(path: string, content: string): SourceFacts;
  /** Called once per analysis; returns a resolver for this project's imports. Unknown local imports resolve to nothing. */
  prepare(project: Project): (importer: string, reference: ImportReference) => ImportTarget[];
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

export interface Masking { line: string[]; block?: [string, string]; quotes: string[]; triple?: string[] }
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
