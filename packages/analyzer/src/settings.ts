// Compares two versions of a settings file by the path to each value, so that spacing and the order of keys do not matter.
import { redact } from "@revim/core";
import ts from "typescript";
import { digest } from "./facts.js";
import { isGeneratedName, isIgnoredPath } from "./languages.js";
import { MAX_FOUND, SECRET_NAME, align, cut, flatten, focus, numberNote, secretText, type Piece } from "./pieces.js";

export const MAX_SETTINGS_FILES = 1000, MAX_SETTINGS_BYTES = 512 * 1024;
export const readsAsSettings = (file: string): boolean => /\.(?:json|ya?ml)$/i.test(file);
/** JSON and YAML that people write. What a package manager writes changes in thousands of lines and says nothing by itself. */
export const isSettingsFile = (file: string): boolean => readsAsSettings(file) && !isIgnoredPath(file) && !isGeneratedName(file) && !/(?:^|[/.-])(?:lock|shrinkwrap)\.(?:json|ya?ml)$/i.test(file);

type Item = { line: number } & ({ map: Map<string, Item> } | { list: Item[] } | { text: string; quoted: boolean });
const isText = (item: Item): item is Item & { text: string; quoted: boolean } => "text" in item;
/** A text in quotes that would be a number or a switch without them. */
const PLAIN = /^(?:-?\d+(?:\.\d+)?(?:e[+-]?\d+)?|true|false|null|~|)$/i;

function readJson(file: string, content: string): Item | undefined {
  const source = ts.parseJsonText(file, content) as ts.JsonSourceFile & { parseDiagnostics?: readonly unknown[] };
  if (source.parseDiagnostics?.length || !source.statements.length) return undefined;
  const read = (node: ts.Expression): Item => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    if (ts.isObjectLiteralExpression(node)) return { line, map: new Map(node.properties.flatMap(item => ts.isPropertyAssignment(item) && (ts.isStringLiteral(item.name) || ts.isIdentifier(item.name)) ? [[item.name.text, { ...read(item.initializer), line: source.getLineAndCharacterOfPosition(item.getStart(source)).line + 1 }] as const] : [])) };
    if (ts.isArrayLiteralExpression(node)) return { line, list: node.elements.map(read) };
    return ts.isStringLiteralLike(node) ? { line, text: node.text, quoted: true } : { line, text: node.getText(source), quoted: false };
  };
  return read(source.statements[0].expression);
}

/** Thrown for YAML beyond what is read here: brackets over several lines, tags on blocks, templates. */
class Unread extends Error {}
const KEY = /^(?:"((?:\\.|[^"\\])*)"|'((?:''|[^'])*)'|([^\s"'[\]{}|>%@`&*!#,][^#]*?))\s*:(?:\s+(.*))?$/;
const unquote = (text: string): string => { if (text[0] === "'") return text.slice(1, -1).replaceAll("''", "'"); try { return JSON.parse(text) as string; } catch { return text.slice(1, -1); } };
function withoutComment(text: string): string {
  let quote = "";
  for (let at = 0; at < text.length; at += 1) {
    const letter = text[at], before = text[at - 1];
    if (quote) { if (letter === "\\" && quote === '"') at += 1; else if (letter === quote) quote = ""; }
    else if ((letter === '"' || letter === "'") && (before === undefined || /[\s[{,]/.test(before))) quote = letter;
    else if (letter === "#" && (before === undefined || /\s/.test(before))) return text.slice(0, at).trimEnd();
  }
  return text.trimEnd();
}
function readYaml(content: string): Item {
  const lines = content.split(/\r?\n/).map((raw, at) => { const text = withoutComment(raw.trimStart()); if (text && /^ *\t/.test(raw)) throw new Unread(); return { raw, text, indent: raw.length - raw.trimStart().length, line: at + 1 }; });
  let at = 0;
  const next = () => { while (at < lines.length && !lines[at].text) at += 1; return at < lines.length && !(lines[at].indent === 0 && /^---(?:\s|$)/.test(lines[at].text)) ? lines[at] : undefined; };
  const scalar = (text: string, line: number): Item => {
    if (/^"(?:\\.|[^"\\])*"$|^'(?:''|[^'])*'$/.test(text)) return { line, text: unquote(text), quoted: true };
    if (/^["'%@`]/.test(text)) throw new Unread();
    return { line, text: text === "~" ? "null" : text, quoted: !PLAIN.test(text) };
  };
  /** `[a, b]` and `{ a: b }` on one line. */
  const flow = (text: string, line: number): Item => {
    let here = 0;
    const space = () => { while (text[here] === " ") here += 1; };
    const word = (stop: RegExp) => { space(); const from = here; if (text[here] === '"' || text[here] === "'") { const match = /^(?:"(?:\\.|[^"\\])*"|'(?:''|[^'])*')/.exec(text.slice(here)); if (!match) throw new Unread(); here += match[0].length; } else while (here < text.length && !stop.test(text.slice(here, here + 2))) here += 1; const found = text.slice(from, here).trim(); space(); return found; };
    const value = (): Item => {
      space();
      if (text[here] === "[") { const list: Item[] = []; here += 1; for (space(); text[here] !== "]"; space()) { list.push(value()); if (text[here] === ",") here += 1; else if (text[here] !== "]") throw new Unread(); } here += 1; space(); return { line, list }; }
      if (text[here] === "{") { const map = new Map<string, Item>(); here += 1; for (space(); text[here] !== "}"; space()) { const key = word(/^(?::[\s]|:$|[,[\]{}])/); if (!key || text[here] !== ":") throw new Unread(); here += 1; map.set(/^["']/.test(key) ? unquote(key) : key, value()); if (text[here] === ",") here += 1; else if (text[here] !== "}") throw new Unread(); } here += 1; space(); return { line, map }; }
      const found = word(/^[,[\]{}]/); if (!found) throw new Unread(); return scalar(found, line);
    };
    const result = value(); if (here < text.length) throw new Unread(); return result;
  };
  /** What stands after `key:` or `-`. `indent` is that of the key, and everything deeper belongs to it. */
  const valueOf = (rest: string, indent: number, line: number, inMap: boolean): Item => {
    rest = rest.replace(/^&[^\s]+(?:\s+|$)/, "");
    if (!rest) { const below = next(); return below && (below.indent > indent || inMap && below.indent === indent && /^-(?:\s|$)/.test(below.text)) ? { ...block(below.indent), line } : { line, text: "null", quoted: false }; }
    if (/^[|>][+-]?\d?[+-]?$/.test(rest)) { const found: string[] = []; while (at < lines.length && (!lines[at].raw.trim() || lines[at].indent > indent)) { found.push(lines[at].raw.trim()); at += 1; } return { line, text: found.join("\n").trim(), quoted: true }; }
    if (/^[[{]/.test(rest)) return flow(rest, line);
    if (/^!/.test(rest) && !/\s/.test(rest)) throw new Unread();
    const words = [rest];
    for (let below = next(); below && below.indent > indent; below = next()) { if (/^["']/.test(rest)) throw new Unread(); words.push(below.text); at += 1; }
    return scalar(words.join(" "), line);
  };
  const block = (indent: number): Item => {
    const first = lines[at];
    if (/^-(?:\s|$)/.test(first.text)) {
      const list: Item[] = [];
      for (let here = next(); here && here.indent === indent && /^-(?:\s|$)/.test(here.text); here = next()) {
        const rest = here.text.slice(1).trimStart();
        // `- name: x` holds a block of its own, which begins where `name` stands.
        if (rest && (KEY.test(rest) || /^-\s/.test(rest))) { here.indent += here.text.length - rest.length; here.text = rest; list.push(block(here.indent)); }
        else { at += 1; list.push(valueOf(rest, indent, here.line, false)); }
      }
      return { line: first.line, list };
    }
    const map = new Map<string, Item>();
    for (let here = next(); here && here.indent === indent; here = next()) {
      const match = KEY.exec(here.text);
      if (!match) { if (map.size) throw new Unread(); at += 1; return /^[[{]/.test(here.text) ? flow(here.text, here.line) : scalar(here.text, here.line); }
      const key = match[1] ?? match[2] ?? match[3];
      if (map.has(key)) throw new Unread();
      at += 1; map.set(key, valueOf(match[4] ?? "", indent, here.line, true));
    }
    return { line: first.line, map };
  };
  const documents: Item[] = [];
  while (at < lines.length) {
    const here = next();
    if (here) { documents.push(block(here.indent)); const after = next(); if (after) throw new Unread(); }
    if (at < lines.length) { if (lines[at].text !== "---") throw new Unread(); at += 1; }
  }
  return documents.length === 1 ? documents[0] : { line: 1, list: documents };
}

const prints = new WeakMap<Item, string>();
/** Equal for the same values, whatever the order of the keys. */
function printOf(item: Item): string {
  let print = prints.get(item);
  if (print === undefined) {
    print = isText(item) ? `${item.quoted ? "s" : "p"}${item.text}` : "list" in item ? `[${item.list.map(printOf).join(",")}]` : `{${[...item.map].map(([key, value]) => `${JSON.stringify(key)}:${printOf(value)}`).sort().join(",")}}`;
    if (print.length > 120) print = digest(print);
    prints.set(item, print);
  }
  return print;
}
/** What people call one entry of a list. */
function nameOf(item: Item): string | undefined {
  if (!("map" in item)) return undefined;
  for (const key of ["name", "id", "key"]) { const value = item.map.get(key); if (value && isText(value) && value.text) return value.text.slice(0, 60); }
  const about = item.map.get("metadata"), kind = item.map.get("kind");
  return about && kind && isText(kind) ? [kind.text, nameOf(about)].filter(Boolean).join(" ") : undefined;
}

/** One entry in place of another: two plain values, or two entries that still have much in common. */
function related(a: Item, b: Item): boolean {
  if (isText(a) || isText(b)) return isText(a) && isText(b);
  if (!("map" in a) || !("map" in b)) return false;
  const shared = [...a.map].filter(([key, value]) => { const other = b.map.get(key); return other && printOf(other) === printOf(value); }).length;
  return shared * 2 >= Math.max(a.map.size, b.map.size);
}

/** Undefined when one of the versions could not be read. */
export function compareSettings(file: string, before: string, after: string): Piece[] | undefined {
  let old: Item | undefined, now: Item | undefined;
  try { [old, now] = [before, after].map(content => /\.json$/i.test(file) ? readJson(file, content) : readYaml(content)); }
  catch (error) { if (error instanceof Unread || error instanceof RangeError) return undefined; throw error; }
  if (!old || !now) return undefined;
  const found: Piece[] = [];
  const hides = (path: string[]) => path.some(part => SECRET_NAME.test(part));
  /** The text for a reader. Entries that look secret are left out of a larger piece. */
  const show = (item: Item): string => {
    const plain = (value: Item, path: string[]): unknown => isText(value) ? secretText(value.text) || hides(path) && !/^(?:true|false|null)$/.test(value.text) ? "[hidden]" : value.quoted || !PLAIN.test(value.text) ? value.text : value.text === "" ? null : JSON.parse(value.text.toLowerCase().replace(/^(-?)0+(?=\d)/, "$1")) as unknown
      : "list" in value ? value.list.map(entry => plain(entry, [...path, nameOf(entry) ?? ""])) : Object.fromEntries([...value.map].map(([key, entry]) => [key, plain(entry, [...path, key])]));
    return isText(item) ? item.quoted && PLAIN.test(item.text) ? JSON.stringify(item.text) : flatten(item.text) : JSON.stringify(plain(item, []));
  };
  const add = (kind: Piece["kind"], path: string[], a: Item | undefined, b: Item | undefined) => {
    const secret = [a, b].some(item => item && isText(item) && (secretText(item.text) || redact(item.text).count > 0 || hides(path) && !/^(?:true|false|null)$/.test(item.text)) || item && !isText(item) && hides(path)), name = cut(path.join("."));
    const [was, is] = a && b ? focus(show(a), show(b)) : [a && cut(show(a)), b && cut(show(b))];
    const numbers = [a, b].map(item => item && isText(item) && !item.quoted && item.text !== "" ? Number(item.text) : NaN), note = numbers.every(Number.isFinite) ? numberNote(path.at(-1), numbers[0], numbers[1], true) : undefined;
    found.push({ kind, ...(name ? { name } : {}), ...(secret ? { secret: true } : { ...(was === undefined ? {} : { before: redact(was).text }), ...(is === undefined ? {} : { after: redact(is).text }), ...(note ? { note } : {}) }), line: (b ?? a)!.line });
  };
  const compare = (a: Item, b: Item, path: string[]): void => {
    if (found.length >= MAX_FOUND || printOf(a) === printOf(b)) return;
    if ("map" in a && "map" in b) {
      // Everything in a Kubernetes secret is one, whatever its name.
      const kind = b.map.get("kind"), hidden = kind && isText(kind) && kind.text === "Secret";
      for (const [key, value] of a.map) if (!b.map.has(key)) add("removed", [...path, key], value, undefined);
      for (const [key, value] of b.map) { const had = a.map.get(key), inner = [...path, ...(hidden && /^(?:data|stringData)$/.test(key) ? ["secret"] : []), key]; if (had) compare(had, value, inner); else add("added", inner, undefined, value); }
      return;
    }
    if ("list" in a && "list" in b) {
      const pairs = align(a.list, b.list, (x, y) => printOf(x) === printOf(y), (x, y) => printOf(x) === printOf(y) || !isText(x) && !isText(y) && nameOf(x) === nameOf(y), related);
      if (!pairs) { found.push({ kind: "formula", ...(path.length ? { name: cut(path.join(".")) } : {}), note: "Too much is different to list", line: b.line }); return; }
      // Entries that stayed in place are not among the pairs, so an equal pair stands somewhere else now.
      const lone = (side: 0 | 1) => pairs.flatMap(pair => pair[side] && !pair[1 - side] ? [printOf(pair[side]!)] : []), come = new Set(lone(1));
      const moved = new Set([...lone(0).filter(print => come.has(print)), ...pairs.flatMap(([x, y]) => x && y && printOf(x) === printOf(y) ? [printOf(x)] : [])]);
      if (moved.size) found.push({ kind: "order", ...(path.length ? { name: cut(path.join(".")) } : {}), line: b.line });
      for (const [x, y] of pairs) {
        if (x && y) compare(x, y, [...path, nameOf(y) ?? String(b.list.indexOf(y) + 1)]);
        else if (!moved.has(printOf((x ?? y)!))) add(x ? "removed" : "added", path, x, y);
      }
      return;
    }
    add("value", path, a, b);
  };
  compare(old, now, []);
  return found;
}
