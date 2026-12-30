// Finds sentences in a project's documents that a change to the code left behind. It asks two questions only: is something that the
// sentence names gone from the code, and does it still state the value from before? Whether a document was right to begin with is not judged.
import { redact, type CodeByPath, type CodeChange, type StaleStatement } from "@revim/core";
import type { SourceInput } from "./facts.js";
import { isIgnoredPath } from "./languages.js";
import { cut, secretText } from "./pieces.js";

export const MAX_DOCUMENTS = 2000, MAX_DOCUMENT_BYTES = 512 * 1024;
const MAX_IN_DOCUMENT = 20, MAX_LINE = 2000;
/** Documents that tell about the past or about one version. What they say was true then, and stays so. */
const HISTORY = /(?:^|[/._-])(?:change[-_]?logs?|changes|history|news|release[-_ ]?notes?|releases?|whats[-_]?new|upgrad(?:e|ing)|migrat(?:e|ion|ing)|deprecat\w*|adrs?|decisions?|rfcs?|proposals?|blog|posts?|archived?|versioned[-_]docs|ledger|post-?mortems?|authors|contributors|licen[cs]e|copying|notice)(?:[/._-]|$)|(?:^|\/)v?\d+(?:[._]\d+|\.x)+(?:[/._-]|$)|\b(?:19|20)\d\d-\d\d/i;
/** Instructions for agents are among them: they are followed more literally than anything else that a project says about itself. */
export const isDocument = (file: string): boolean => /\.(?:md|mdx|mdc|markdown|rst|adoc|prompt)$|(?:^|\/)\.cursorrules$/i.test(file) && !isIgnoredPath(file) && !HISTORY.test(file);

/** A paragraph or heading with one of these speaks about another time, so what it names may well be gone. */
const PAST = /\b(?:removed?|removing|renamed?|deprecat\w+|formerly|previously|no longer|used to|legacy|replaced|replaces|superseded|obsolete|prior to|earlier versions?|older versions?|old versions?|before v?\d|until v?\d|since v?\d|as of v?\d|versionchanged|versionadded|dropped|migrat\w+|upgrad\w+|change ?log|release notes|will be|planned|roadmap)\b|^\s*(?:[-*]\s+)?Added\b/i;

/** Code that links to another site is about something there. */
const ELSEWHERE = /\[`[^`\]]*`\]\(https?:[^)\s]*\)/g;
const NAME = /[A-Za-z_$][\w$]*/g;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const holds = (text: string, name: string) => { const part = name.includes("-") ? /[\w$-]/ : /[\w$]/; for (let at = text.indexOf(name); at >= 0; at = text.indexOf(name, at + 1)) if (!part.test(text[at - 1] ?? " ") && !part.test(text[at + name.length] ?? " ")) return true; return false; };
/** A plain word such as `payout` can mean anything. These cannot. */
const distinct = (name: string) => /[a-z\d][A-Z]|[A-Za-z\d]_[A-Za-z\d]/.test(name) && name.length > 4;

interface Line { at: number; text: string; code: string[]; fenced: boolean; past: boolean }
/** The lines of a document with what is written as code in them. A paragraph is about the past as a whole. */
function read(content: string): Line[] {
  const lines: Line[] = [], trail: Array<{ level: number; past: boolean }> = [];
  let fence = "", block: Line[] = [], directive = false, past = false;
  const close = () => { if (block.some(line => PAST.test(line.text))) for (const line of block) line.past = true; block = []; };
  const all = content.split(/\r?\n/);
  all.forEach((text, at) => {
    const mark = /^\s*(```+|~~~+)/.exec(text)?.[1], under = /^(=+|-+|~+|\^+)\s*$/.test(all[at + 1] ?? "") && text.trim() && (all[at + 1] ?? "").trim().length >= 3;
    // MyST writes a note as a block of code: ```{deprecated} 8.0. What stands in it is ordinary text.
    const note = !fence && /^\s*(?:```+|~~~+)\{(?!code|eval|click|testcode|sourcecode|prompt)([\w:-]+)\}(.*)$/.exec(text);
    if (note) { close(); directive = true; past = PAST.test(note[1]); return; }
    if (directive && mark) { close(); directive = past = false; return; }
    if (mark && (!fence || mark.startsWith(fence.slice(0, 3)))) { fence = fence ? "" : mark; close(); return; }
    if (text.length > MAX_LINE) return;
    const heading = fence ? undefined : /^(#{1,6}|={1,6})\s+\S/.exec(text)?.[1].length ?? (under ? { "=": 1, "-": 2, "~": 3, "^": 4 }[all[at + 1].trim()[0]] : undefined);
    if (heading) { close(); while (trail.length && trail[trail.length - 1].level >= heading) trail.pop(); trail.push({ level: heading, past: PAST.test(text) || /^\W*v?\d+\.\d+/.test(text) }); }
    if (!text.trim() && !fence) { close(); return; }
    const code = fence ? [text] : [...[...text.replace(ELSEWHERE, "").matchAll(/(`+)(?!`)(.+?)(?<!`)\1(?!`)/g)].map(match => match[2].trim()), ...[...text.matchAll(/\]\(<?([^)\s>]+)/g)].map(match => match[1])];
    const line: Line = { at: at + 1, text, code, fenced: Boolean(fence), past: past || trail.some(item => item.past) };
    lines.push(line); if (!fence) block.push(line);
  });
  close();
  return lines;
}

/** What the line names that could be something in the code. */
interface Mention { what: StaleStatement["what"]; name: string }
function mentions(line: Line, folder: string): Mention[] {
  const found: Mention[] = [], add = (what: Mention["what"], name: string) => { if (!found.some(item => item.what === what && item.name === name)) found.push({ what, name }); };
  for (const code of line.code) {
    for (const [, method, route] of code.matchAll(/\b(GET|POST|PUT|PATCH|DELETE)\s+(?:https?:\/\/[^\s/]+)?(\/[\w/:{}.<>[\]-]+)/g)) add("route", `${method} ${route}`);
    for (const [, option] of code.matchAll(/(?:^|[\s[(|,])(--[a-z][\w-]*[a-z\d])/g)) if (option !== "--help" && option !== "--version") add("option", option);
    for (const [, command] of code.matchAll(/\b(?:npm|pnpm|yarn|bun) run ([\w:.-]+)/g)) add("command", command);
    if (line.fenced) { for (const [name] of code.matchAll(NAME)) if (distinct(name)) add("name", name); continue; }
    if (/^(?:\.{0,2}\/)?[\w@.[\]-]+(?:\/[\w@.[\]-]+)*\.[A-Za-z]\w{0,5}(?:#[\w-]*)?$/.test(code)) {
      const plain = code.replace(/#.*$/, ""), parts: string[] = [];
      for (const part of (plain.startsWith("/") ? plain : `${folder}/${plain}`).split("/")) if (part === "..") parts.pop(); else if (part && part !== ".") parts.push(part);
      add("file", parts.join("/")); add("file", plain.replace(/^\.?\//, ""));
    }
    // A package or a setting with a hyphen in its name.
    if (/^@?[a-z][\w./]*-[\w./-]*\w$/.test(code) && !/\.\w+$/.test(code)) { add("name", code); continue; }
    // `~blinker.Signal.connect` names something of another package by its full path. Its last word may be a word of this project too.
    if (/^~/.test(code)) continue;
    if (/^https?:|^\/|^[\w-]+\/[\w./-]+$/.test(code)) continue;
    for (const [name] of code.matchAll(NAME)) if (distinct(name)) add("name", name);
    const alone = /^(?:[\w$]+\.)*([A-Za-z_$][\w$]*)(\(.*\))?$/.exec(code);
    if (alone && alone[1].length > 3) add("name", alone[1]);
  }
  return found;
}

/** Without the lines that are comments, and without the texts in Python that serve as such. A comment may tell what a thing replaced. */
const uncommented = (file: SourceInput) => {
  // `#` starts a private field in JavaScript and an attribute in Rust.
  const comment = /\.(?:pyi?|rb|sh|bash|zsh|ya?ml|toml|r|pl|ex|exs|jl|mk|tf)$|(?:^|\/)(?:Makefile|Dockerfile)[^/]*$/i.test(file.path) ? /^\s*(?:#|"""|''')/ : /\.(?:sql|lua|hs|elm)$/i.test(file.path) ? /^\s*(?:--|\/\*|\*)/ : /^\s*(?:\/\/|\*|\/\*)/;
  return (/\.pyi?$/.test(file.path) ? file.content.replace(/("""|''')[\s\S]*?\1/g, '""') : file.content).split("\n").filter(line => !comment.test(line)).join("\n");
};
const defines = (text: string, name: string) => new RegExp(`(?:\\b(?:function|def|class|fn|func|const|let|var|type|interface|struct|enum|trait|val|fun|void|record|object)\\s+(?:\\([^)\\n]*\\)\\s*)?${distinct(name) || name.includes("-") ? `|["']` : ""})${escape(name)}(?![\\w$-])|(?:^|[\\s(,{])${escape(name)}\\s*[:=(](?!=)`, "m").test(text);
const optionIn = (text: string, option: string) => { const bare = option.slice(2); return new RegExp(`(?<![\\w-])(?:--)?${escape(bare)}(?![\\w-])`).test(text) && (text.includes(option) || new RegExp(`["'\`]${escape(bare)}["'\`]`).test(text)) || bare.includes("-") && holds(text, bare.replace(/-/g, "_")); };

/** The ways a document writes a value of the code. */
function forms(value: string): string[] {
  const text = value.trim(), quoted = /^(["'`])(.*)\1$/s.exec(text)?.[2];
  if (quoted !== undefined) return quoted.length > 1 ? [quoted] : [];
  if (/^(?:true|false|True|False)$/.test(text)) return [text.toLowerCase()];
  const plain = text.replace(/_/g, ""), number = Number(plain);
  if (!/^-?[\d.]+$/.test(plain) || !Number.isFinite(number)) return [];
  const share = Number((number * 100).toPrecision(12));
  return [...new Set([text, plain, number.toLocaleString("en-US"), ...(number > 0 && number < 1 ? [`${share}%`, `${share} %`, `${share} percent`, `${share} per cent`] : [])])];
}
const states = (line: string, form: string) => /^[a-z]+$/i.test(form) && !/^(?:true|false)$/.test(form) ? ["`", '"', "'"].some(mark => line.includes(`${mark}${form}${mark}`)) : form === "true" || form === "false" ? new RegExp(`\\bdefaults?\\b\\W{0,8}(?:(?:is|to|value|of|:)\\W{0,4}){0,2}${form}\\b|\`${form}\`\\s*\\(?(?:by )?default`, "i").test(line)
  : new RegExp(`(?<![\\w$]|\\d[.,]|[.-](?=\\d))${escape(form)}(?![\\w]|[.,]\\d)${/%$/.test(form) ? "" : "(?!\\s*%)"}`).test(line);
/** Words that say how something is measured and not what it is. */
const GENERIC = new Set("max min maximum minimum default defaults rate count size limit limits time timeout number num total value values options option config settings setting days hours minutes seconds millis length width height index amount percent percentage base initial the and for with version name type status code data test level".split(" "));
const wordsOf = (name: string) => name.replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).filter(word => word.length > 2);

interface Changed { file: string; change: CodeChange; old: string[]; now: string[]; name: string }
/** How a line states the earlier value, and whether it only uses the words of its name. */
function about(line: Line, value: Changed): [stated?: string, loose?: true] {
  const stated = value.old.find(form => form !== value.name && states(line.text, form));
  if (!stated || value.now.some(form => states(line.text, form))) return [];
  // `error` or `default` in an example is any error. Written alone as code, or with a name like `maxRetries`, it is this one.
  if (distinct(value.name) ? holds(line.text, value.name) : !line.fenced && !GENERIC.has(value.name.toLowerCase()) && line.code.some(item => item.replace(/\(.*\)$/, "").split(".").pop() === value.name)) return [stated];
  const own = wordsOf(value.name).filter(word => !GENERIC.has(word)), said = wordsOf(line.text.split(/(?<=[.!?])\s+/).find(sentence => states(sentence, stated)) ?? "");
  return own.length && own.every(word => word.length > 3 && said.some(item => item.startsWith(word))) && /\d.*\d|%|percent|per cent/.test(stated) ? [stated, true] : [];
}

export interface DocumentVersions { path: string; before: string; after: string }
/** Whether each version of the project has a file, also one that Revim does not read. */
export interface FileVersions { was(file: string): boolean; is(file: string): boolean }
/**
 * `before` and `after` are the code and the settings of both versions. Only what the document already said counts: what was written
 * together with the change was written by someone who knew about it. It is asked of the statement and not of the line, so that
 * putting the document in another form hides nothing.
 */
export function staleDocuments(documents: DocumentVersions[], before: SourceInput[], after: SourceInput[], code: CodeByPath, files: FileVersions): Record<string, StaleStatement[]> {
  const result = Object.create(null) as Record<string, StaleStatement[]>, now = new Map(after.map(file => [file.path, file.content]));
  const aside = (file: string) => /(?:^|\/)(?:tests?|__tests__|spec|fixtures?|examples?|benchmarks?|docs?|docs_src|\.github|\.circleci)\/|[._-](?:test|spec)\.\w+$|_test\.go$|(?:^|\/)test_\w+\.py$/i.test(file);
  // Tests, examples and the steps of a build server name things of their own, which no document is about.
  const changed = before.filter(file => now.get(file.path) !== file.content), were = changed.filter(file => !aside(file.path)).map(file => ({ path: file.path, text: uncommented(file) }));
  // A test may still make sure that something is gone.
  let left: string[] | undefined;
  const still = () => left ??= after.filter(file => !aside(file.path)).map(uncommented);
  const values: Changed[] = Object.entries(code).filter(([file]) => !aside(file)).flatMap(([file, item]) => item.changes.filter(change => change.kind === "value" && !change.secret && change.before !== undefined && change.after !== undefined).map(change => ({ file, change, old: forms(change.before!), now: forms(change.after!), name: /([A-Za-z_$][\w$]*)\W*$/.exec(change.name ?? change.in ?? "")?.[1] ?? "" }))).filter(item => item.old.length && item.name && !item.now.some(form => item.old.includes(form)));
  const wasText = were.map(file => file.text).join("\n"), known = new Map<string, string | false>();
  /** The file it was in, when the later version has it nowhere. */
  const lost = ({ what, name }: Mention): string | false => {
    const key = `${what} ${name}`, asked = known.get(key);
    if (asked !== undefined) return asked;
    let answer: string | false = false;
    if (what === "file") answer = files.was(name) && !files.is(name) ? name : false;
    else if (what === "command") { const script = new RegExp(`"${escape(name)}"\\s*:`), manifests = (list: SourceInput[]) => list.filter(file => /(?:^|\/)package\.json$/.test(file.path) && script.test(file.content)); answer = !manifests(after).length && manifests(before)[0]?.path || false; }
    else {
      const route = what === "route" ? name.slice(name.indexOf(" ") + 1) : "", there = what === "route" ? (text: string) => new RegExp(`["'\`]${escape(route)}["'\`]`).test(text) : what === "option" ? (text: string) => optionIn(text, name) : (text: string) => holds(text, name);
      if (what === "name" ? wasText.includes(name) : true) {
        const from = were.find(file => there(file.text) && (what !== "name" || defines(file.text, name)));
        if (from && !still().some(there)) answer = from.path;
      }
    }
    known.set(key, answer); return answer;
  };
  for (const document of documents) {
    const folder = document.path.includes("/") ? document.path.slice(0, document.path.lastIndexOf("/")) : "";
    const earlier = document.before === document.after ? undefined : read(document.before), saidBefore = (mention: Mention) => !earlier || earlier.some(line => mentions(line, folder).some(item => item.what === mention.what && item.name === mention.name));
    const found: StaleStatement[] = [], told = new Set<string>();
    const add = (line: Line, item: Omit<StaleStatement, "line" | "text">) => {
      const key = `${item.what} ${item.name} ${item.before ?? ""}`;
      if (told.has(key)) { const first = found.find(other => other.what === item.what && other.name === item.name); if (first) first.more = (first.more ?? 0) + 1; return; }
      told.add(key);
      found.push({ ...item, line: line.at, text: line.text.split(/[^\w+/=-]+/).some(secretText) ? "[hidden]" : cut(redact(line.text.trim()).text) });
    };
    for (const line of read(document.after)) {
      if (line.past) continue;
      for (const mention of mentions(line, folder)) { const path = lost(mention); if (path && saidBefore(mention)) add(line, { ...mention, path }); }
      for (const value of values) {
        const [stated, loose] = about(line, value);
        if (stated && (!earlier || earlier.some(item => about(item, value)[0]))) add(line, { what: "value", name: value.name, before: stated, after: value.change.after!, path: value.file, codeLine: value.change.line, ...(loose ? { loose } : {}) });
      }
    }
    if (found.length) result[document.path] = found.slice(0, MAX_IN_DOCUMENT);
  }
  return result;
}
