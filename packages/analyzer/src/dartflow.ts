// Reads Dart completely: what a file declares and what every part of it asks for. Flutter is Dart, so widgets need nothing of their own. Nothing is run.
import { digest } from "./facts.js";
import { flowFrom } from "./classes.js";
import type { Flow } from "./uses.js";

export interface DName { n: string; a?: DType[] }
export interface DFunType { p: DParam[]; r?: DType; g?: DGeneric[] }
export interface DRecord { l: Array<{ n?: string; t: DType }> }
export type DType = DName | DFunType | DRecord;
export interface DGeneric { n: string; b?: DType }
export interface DParam { n: string; t?: DType; /** Given by name. */ by?: true; /** `this.x` or `super.x`. */ own?: "this" | "super"; /** `var x` or `final int x`: next to the name of a type this also makes the field. */ made?: true; x?: DExpr }
export interface DArg { n?: string; x: DExpr }
export type DStep = { k: "sel"; n: string } | { k: "call"; g?: DType[]; a: DArg[] } | { k: "idx"; x: DExpr } | { k: "types"; g: DType[] } | { k: "inc" };
export type DItem = { k: "one"; x: DExpr; v?: DExpr } | { k: "all"; x: DExpr } | { k: "if"; c: DExpr; p?: DPattern; w?: DExpr; t: DItem; e?: DItem } | { k: "for"; h: DLoop; t: DItem };
export interface DLoop { /** `for (x in list)`. */ in?: DExpr; n?: string; t?: DType; p?: DPattern; /** The name was there before. */ old?: true; i?: DStatement[]; c?: DExpr; u?: DExpr[]; wait?: true }
export interface DCase { p?: DPattern; w?: DExpr }
export type DPattern =
  | { k: "var"; n: string; t?: DType } | { k: "type"; t: DType } | { k: "obj"; t: DType; f: Array<{ n?: string; p: DPattern }> } | { k: "rec"; f: Array<{ n?: string; p: DPattern }> }
  | { k: "list"; t?: DType; l: DPattern[] } | { k: "map"; l: Array<[DExpr, DPattern]> } | { k: "is"; x: DExpr } | { k: "both" | "any"; l: DPattern[] } | { k: "as"; p: DPattern; t: DType } | { k: "rest"; p?: DPattern };
export type DExpr =
  | { k: "lit"; n: string } | { k: "str"; x: DExpr[] } | { k: "id"; n: string } | { k: "this" } | { k: "super" } | { k: "dot"; n: string }
  | { k: "list"; t?: DType; l: DItem[] } | { k: "map"; t?: DType[]; l: DItem[] } | { k: "post"; x: DExpr; s: DStep[] } | { k: "new"; t: DName; a: DArg[] }
  | { k: "cas"; x: DExpr; l: DExpr[] } | { k: "it" } | { k: "bin"; o: string; x: DExpr; y: DExpr } | { k: "un"; o: string; x: DExpr } | { k: "set"; l: DExpr; o: string; x: DExpr }
  | { k: "if"; c: DExpr; t: DExpr; e: DExpr } | { k: "is"; x: DExpr; t: DType; not?: true } | { k: "as"; x: DExpr; t: DType } | { k: "wait"; x: DExpr } | { k: "throw"; x: DExpr }
  | { k: "fun"; f: DFun } | { k: "rec"; l: DArg[] } | { k: "switch"; x: DExpr; c: Array<DCase & { x: DExpr }> } | { k: "sym" };
export type DStatement =
  | { k: "x"; x: DExpr } | { k: "val"; n: string; t?: DType; x?: DExpr } | { k: "apart"; p: DPattern; x: DExpr } | { k: "own"; d: DFun } | { k: "block"; b: DStatement[] }
  | { k: "if"; c: DExpr; p?: DPattern; w?: DExpr; t: DStatement; e?: DStatement } | { k: "for"; h: DLoop; s: DStatement } | { k: "while"; c: DExpr; s: DStatement; first?: true }
  | { k: "switch"; x: DExpr; c: Array<{ on: DCase[]; b: DStatement[] }> } | { k: "try"; b: DStatement; c: Array<{ t?: DType; n?: string[]; b: DStatement }>; f?: DStatement } | { k: "return" | "yield"; x?: DExpr; all?: true } | { k: "jump" };
export interface DMark { t: DName; a?: DArg[] }
export interface DFun { k: "fun"; n: string; g?: DGeneric[]; p: DParam[]; r?: DType; x?: DExpr; b?: DStatement[]; form?: "get" | "set" | "op"; w?: string[]; m?: DMark[]; later?: "async" | "async*" | "sync*" }
export interface DMake { k: "new"; n: string; /** Written as part of the name of the type itself: `extension type Id(String text)`. */ main?: true; p: DParam[]; /** What stands behind the colon. */ i?: DExpr[]; to?: DName; x?: DExpr; b?: DStatement[]; w?: string[]; m?: DMark[] }
export interface DField { k: "field"; n: string; t?: DType; x?: DExpr; w?: string[]; m?: DMark[] }
export interface DEntry { k: "entry"; n: string; /** `value.named(1)` */ c?: string; g?: DType[]; a?: DArg[]; m?: DMark[] }
export interface DAlias { k: "alias"; n: string; g?: DGeneric[]; t: DType; m?: DMark[] }
export interface DClass { k: "class"; n: string; form: "class" | "mixin" | "enum" | "extension" | "wrap"; g?: DGeneric[]; /** `extends`. */ up?: DType; with?: DType[]; as?: DType[]; on?: DType[]; d: DMember[]; m?: DMark[]; w?: string[] }
export type DMember = DFun | DMake | DField | DEntry;
export type DDecl = DFun | DField | DAlias | DClass;
export interface DImport { k: "import" | "export" | "part"; specifier: string; line: number; as?: string; show?: string[]; hide?: string[] }
/** One definition, and the class around it. */
export interface DWork { in?: DClass; d: DDecl | DMember }
export interface DartFacts { language: "dart"; imports: DImport[]; /** `part of`: the name of a library or its file. */ of?: string; name?: string; decls: DDecl[]; chains: Map<string, DWork[]>; shape: string }

interface Read { text: string[]; kind: number[]; line: number[]; tight: boolean[]; jump: number[]; parts: Map<number, Read[]> }
/** Kinds: 0 a word, 1 a string, 2 a sign, 3 a number. */
const WORD = /[\p{ID_Start}_$][\p{ID_Continue}$]*/uy, NUMBER = /0[xX][\da-fA-F_]+|(?:\d[\d_]*)?\.?\d[\d_]*(?:[eE][+-]?\d+)?/y, SIGN = /\?\?=|\.\.\.\?|\.\.\.|\?\.\.|~\/=|<<=|=>|==|!=|<=|&&|\|\||\?\?|\?\.|\.\.|\+\+|--|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|~\/|<<|[^]/y;
const MAX_SIZE = 4_000_000, MAX_DEPTH = 160, MAX_TEXTS = 12;
/** Thrown very often while trying what something could be, so it does not collect where it came from. */
class Unreadable {}

function tokens(source: string, level = 0, first = 1): Read {
  const read: Read = { text: [], kind: [], line: [], tight: [], jump: [], parts: new Map() }, open: number[] = [];
  let at = level || !source.startsWith("#!") ? 0 : Math.max(0, source.indexOf("\n")), line = first, last = -1;
  const count = (from: number, to: number) => { for (let i = source.indexOf("\n", from); i >= 0 && i < to; i = source.indexOf("\n", i + 1)) line += 1; };
  while (at < source.length) {
    const c = source[at], next = source[at + 1];
    if (c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\uFEFF") { if (c === "\n") line += 1; at += 1; continue; }
    if (c === "/" && next === "/") { const end = source.indexOf("\n", at); at = end < 0 ? source.length : end; continue; }
    if (c === "/" && next === "*") {
      let depth = 1, end = at + 2; const mark = /\/\*|\*\//g; mark.lastIndex = end;
      while (depth) { const found = mark.exec(source); if (!found) throw new Unreadable(); depth += found[0] === "/*" ? 1 : -1; end = mark.lastIndex; }
      count(at, end); at = end; continue;
    }
    const here = read.text.length, raw = c === "r" && (next === "'" || next === '"'), put = (text: string, kind: number) => { read.text.push(text); read.kind.push(kind); read.line.push(line); read.tight.push(last === at); read.jump.push(-1); };
    if (raw || c === "'" || c === '"') {
      const from = raw ? at + 1 : at, one = source[from], quote = source.startsWith(one.repeat(3), from) ? one.repeat(3) : one, inside: Read[] = [];
      let i = from + quote.length;
      for (;;) {
        if (i >= source.length || quote.length === 1 && source[i] === "\n") throw new Unreadable();
        if (source.startsWith(quote, i)) { i += quote.length; break; }
        if (raw) { i += 1; continue; }
        if (source[i] === "\\") { i += 2; continue; }
        if (source[i] !== "$") { i += 1; continue; }
        if (source[i + 1] === "{") {
          const end = closing(source, i + 2, level); let at2 = line; for (let j = at; j < i; j += 1) if (source[j] === "\n") at2 += 1;
          if (level >= MAX_TEXTS) throw new Unreadable();
          inside.push(tokens(source.slice(i + 2, end), level + 1, at2)); i = end + 1; continue;
        }
        WORD.lastIndex = i + 1; const word = WORD.exec(source)?.[0].split("$")[0];
        if (word) inside.push({ text: [word], kind: [0], line: [line], tight: [false], jump: [-1], parts: new Map() });
        i += 1 + (word?.length ?? 0);
      }
      put('""', 1); if (inside.length) read.parts.set(here, inside);
      read.text[here] = source.slice(at, i); count(at, i); at = last = i; continue;
    }
    WORD.lastIndex = at; const word = WORD.exec(source);
    if (word) { put(word[0], 0); at = last = WORD.lastIndex; continue; }
    if (c >= "0" && c <= "9" || c === "." && next >= "0" && next <= "9") {
      NUMBER.lastIndex = at; let text = NUMBER.exec(source)![0];
      // `1..max()` and `1.abs()` are a number and what is asked of it.
      const dot = text.indexOf("."); if (dot >= 0 && !/\d/.test(text[dot + 1] ?? "")) text = text.slice(0, dot);
      put(text, 3); at = last = at + text.length; continue;
    }
    SIGN.lastIndex = at; const sign = SIGN.exec(source)![0]; put(sign, 2);
    if (sign === "(" || sign === "[" || sign === "{") open.push(here);
    else if (sign === ")" || sign === "]" || sign === "}") { const from = open.pop(); if (from === undefined || "([{".indexOf(read.text[from]) !== ")]}".indexOf(sign)) throw new Unreadable(); read.jump[from] = here; }
    at = last = at + sign.length;
  }
  if (open.length) throw new Unreadable();
  return read;
}
/** Where the code inside `${…}` ends. Strings in it can contain code again. */
function closing(source: string, from: number, level: number): number {
  if (level >= MAX_TEXTS) throw new Unreadable();
  for (let i = from, depth = 0; i < source.length;) {
    const c = source[i];
    if (c === "{") depth += 1; else if (c === "}") { if (!depth) return i; depth -= 1; }
    else if (c === "/" && source[i + 1] === "/") { const end = source.indexOf("\n", i); if (end < 0) break; i = end; continue; }
    else if (c === "/" && source[i + 1] === "*") { const end = source.indexOf("*/", i + 2); if (end < 0) break; i = end + 2; continue; }
    else if (c === "'" || c === '"') {
      const raw = source[i - 1] === "r" && !/[\w$]/.test(source[i - 2] ?? ""), quote = source.startsWith(c.repeat(3), i) ? c.repeat(3) : c; i += quote.length;
      for (;;) {
        if (i >= source.length) throw new Unreadable();
        if (source.startsWith(quote, i)) { i += quote.length; break; }
        if (!raw && source[i] === "\\") i += 2; else if (!raw && source[i] === "$" && source[i + 1] === "{") i = closing(source, i + 2, level + 1) + 1; else i += 1;
      }
      continue;
    }
    i += 1;
  }
  throw new Unreadable();
}

const RESERVED = new Set("assert break case catch class const continue default do else enum extends false final finally for if in is new null rethrow return super switch this throw true try var void while with".split(" "));
const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "~/=", "&=", "|=", "^=", "<<=", "??="]);
/** The binary operators by how strongly they bind, the weakest first. `>` stands alone so that `List<List<int>>` can be read. */
const LEVELS = [["??"], ["||"], ["&&"], ["==", "!="], ["<", ">", "<=", ">="], ["|"], ["^"], ["&"], ["<<", ">>", ">>>"], ["+", "-"], ["*", "/", "%", "~/"]];
const AFTER_TYPES = new Set("( ) ] } : ; , . ?. == != .. ?.. ?? && || ! ?".split(" ")), AFTER_NULL = new Set(") ] } , ; . ?. ?? == != && || : .. ?.. => > ? =".split(" "));
const OPERATORS = new Set("+ - * / % ~/ & | ^ ~ < > <= == << [".split(" "));
interface Span { from: number; to: number; name: number }

class Reader {
  at = 0; private depth = 0; private lost = 0; private plain = false; readonly size: number;
  readonly spans = new Map<object, Span>();
  constructor(readonly read: Read) { this.size = read.text.length; }
  is(value: string, at = this.at): boolean { return this.read.text[at] === value && this.read.kind[at] !== 1; }
  private any(values: Set<string>, at = this.at): boolean { return this.read.kind[at] !== 1 && this.read.kind[at] !== undefined && values.has(this.read.text[at]); }
  eat(value: string): boolean { if (!this.is(value)) return false; this.at += 1; return true; }
  need(value: string): void { if (!this.eat(value)) throw new Unreadable(); }
  /** A name that somebody can give. */
  word(at = this.at): boolean { return this.read.kind[at] === 0 && !RESERVED.has(this.read.text[at]); }
  name(): string { if (!this.word()) throw new Unreadable(); return this.read.text[this.at++]; }
  private deep<T>(run: () => T): T { if ((this.depth += 1) > MAX_DEPTH) throw new Unreadable(); const found = run(); this.depth -= 1; return found; }
  /** Tries to read something. Goes back when it is not there. Going back over and over means that the file was not written to be read. */
  private attempt<T>(run: () => T | undefined): T | undefined {
    const { at, depth, plain } = this;
    try { const found = run(); if (found !== undefined) return found; } catch (error) { if (!(error instanceof Unreadable)) throw error; }
    if ((this.lost += Math.max(0, this.at - at)) > this.size * 4 + 10_000) throw new Unreadable();
    this.at = at; this.depth = depth; this.plain = plain; return undefined;
  }
  /** Inside brackets a function can stand again. */
  private free<T>(run: () => T): T { const { plain } = this; this.plain = false; const found = run(); this.plain = plain; return found; }
  private list<T>(open: string, close: string, one: () => T): T[] { return this.free(() => { const list: T[] = []; this.need(open); while (!this.is(close)) { list.push(one()); if (!this.eat(",")) break; } this.need(close); return list; }); }

  // Types

  type(last = true): DType {
    return this.deep(() => {
      let found: DType | undefined;
      if (this.is("(")) {
        const l: DRecord["l"] = [];
        this.list("(", ")", () => { if (this.is("{")) { this.list("{", "}", () => { this.marks(); const t = this.type(); l.push({ n: this.name(), t }); }); return; } this.marks(); const t = this.type(); if (this.word()) this.at += 1; l.push({ t }); });
        found = { l };
      } else if (this.is("Function") && (this.is("(", this.at + 1) || this.is("<", this.at + 1))) found = undefined;
      else {
        if (!this.word() && !this.is("void")) throw new Unreadable();
        let n = this.read.text[this.at++]; if (this.is(".") && this.word(this.at + 1)) { n += `.${this.read.text[this.at + 1]}`; this.at += 2; }
        const a = this.is("<") ? this.types() : undefined; found = { n, ...(a ? { a } : {}) };
      }
      for (;;) {
        if (this.is("?") && this.is("Function", this.at + 1)) this.at += 1;
        if (this.is("Function") && (this.is("(", this.at + 1) || this.is("<", this.at + 1))) { this.at += 1; const g = this.generics(), p = this.params(true); found = { p, ...(found ? { r: found } : {}), ...(g ? { g } : {}) }; continue; }
        break;
      }
      if (this.is("?") && (last || this.at + 1 >= this.size || this.any(AFTER_NULL, this.at + 1))) this.at += 1;
      return found!;
    });
  }
  types(): DType[] { return this.list("<", ">", () => { this.marks(); return this.type(); }); }
  generics(): DGeneric[] | undefined {
    if (!this.is("<")) return undefined;
    return this.list("<", ">", () => { this.marks(); if ((this.is("in") || this.is("out") || this.is("inout")) && this.word(this.at + 1)) this.at += 1; const n = this.name(); return { n, ...(this.eat("extends") ? { b: this.type() } : {}) }; });
  }
  /** `kind` is set for a function type, where a parameter can be a type alone. */
  params(kind = false): DParam[] {
    const list: DParam[] = [], one = (by: boolean) => {
      const m = this.marks(); let own: DParam["own"], t: DType | undefined, n = "", made = false;
      while (this.read.kind[this.at] === 0 && ["required", "covariant", "final", "var", "const", "late"].includes(this.read.text[this.at]) && (this.read.kind[this.at + 1] === 0 || this.is("(", this.at + 1))) { if (this.is("final") || this.is("var")) made = true; this.at += 1; }
      if (kind && !by) { t = this.type(); if (this.word()) n = this.name(); }
      else {
        const only = !(this.is("Function") && this.is("(", this.at + 1)) && (this.word() || this.is("this") || this.is("super")) && (this.is(",", this.at + 1) || this.is(")", this.at + 1) || this.is("}", this.at + 1) || this.is("]", this.at + 1) || this.is("=", this.at + 1) || this.is(":", this.at + 1) || this.is("(", this.at + 1) || (this.is("this") || this.is("super")) && this.is(".", this.at + 1));
        if (!only) t = this.type();
        if (this.is("this") || this.is("super")) { own = this.read.text[this.at] as "this"; this.at += 1; this.need("."); }
        n = this.name();
        if (this.is("(") || this.is("<")) { const g = this.generics(), p = this.params(); t = { p, ...(t ? { r: t } : {}), ...(g ? { g } : {}) }; this.eat("?"); }
      }
      const x = this.eat("=") || this.eat(":") ? this.expr() : undefined;
      list.push({ n, ...(t ? { t } : {}), ...(by ? { by: true as const } : {}), ...(own ? { own } : {}), ...(made ? { made } : {}), ...(x ? { x } : m.length ? { x: { k: "rec", l: m.flatMap(mark => [{ x: { k: "id", n: mark.t.n } as DExpr }, ...mark.a ?? []]) } as DExpr } : {}) });
    };
    this.list("(", ")", () => { if (this.is("{")) this.list("{", "}", () => one(true)); else if (this.is("[")) this.list("[", "]", () => one(false)); else one(false); });
    return list;
  }
  marks(): DMark[] {
    const list: DMark[] = [];
    while (this.eat("@")) { let n = this.name(); while (this.is(".") && this.word(this.at + 1)) { n += `.${this.read.text[this.at + 1]}`; this.at += 2; } const a = this.is("<") ? this.types() : undefined; if (a && this.eat(".")) n += `.${this.name()}`; const args = this.is("(") && this.read.tight[this.at] ? this.args() : undefined; list.push({ t: { n, ...(a ? { a } : {}) }, ...(args ? { a: args } : {}) }); }
    return list;
  }

  // Values

  args(): DArg[] { return this.list("(", ")", () => { if (this.read.kind[this.at] === 0 && this.is(":", this.at + 1)) { const n = this.read.text[this.at]; this.at += 2; return { n, x: this.expr() }; } return { x: this.expr() }; }); }
  expr(): DExpr {
    return this.deep(() => {
      if (this.eat("throw")) return { k: "throw", x: this.expr() };
      const l = this.choice();
      if (this.any(ASSIGN)) { const o = this.read.text[this.at++]; return { k: "set", l, o, x: this.expr() }; }
      if (this.is(">") && this.read.tight[this.at + 1] && (this.is(">", this.at + 1) || this.is("=", this.at + 1))) { let i = this.at; while (this.is(">", i)) i += 1; if (this.is("=", i) && i - this.at > 1) { this.at = i + 1; return { k: "set", l, o: ">>=", x: this.expr() }; } }
      if (this.is("..") || this.is("?..")) return this.cascade(l);
      return l;
    });
  }
  private cascade(x: DExpr): DExpr {
    const l: DExpr[] = [];
    while (this.eat("..") || this.eat("?..")) {
      const s: DStep[] = [];
      if (this.is("[")) { this.at += 1; s.push({ k: "idx", x: this.free(() => this.expr()) }); this.need("]"); } else s.push({ k: "sel", n: this.read.kind[this.at] === 0 ? this.read.text[this.at++] : this.name() });
      this.steps(s); const one: DExpr = { k: "post", x: { k: "it" }, s };
      if (this.any(ASSIGN)) { const o = this.read.text[this.at++]; const value = this.eat("throw") ? { k: "throw", x: this.expr() } as DExpr : this.choice(); l.push({ k: "set", l: one, o, x: this.any(ASSIGN) ? { k: "set", l: value, o: this.read.text[this.at++], x: this.choice() } : value }); } else l.push(one);
    }
    return { k: "cas", x, l };
  }
  private choice(): DExpr {
    const c = this.binary(0);
    if (!this.is("?")) return c;
    this.at += 1; const t = this.free(() => this.single()); this.need(":"); return { k: "if", c, t, e: this.single() };
  }
  /** A value without `..` behind it. */
  private single(): DExpr { return this.deep(() => { if (this.eat("throw")) return { k: "throw", x: this.single() }; const l = this.choice(); if (this.any(ASSIGN)) { const o = this.read.text[this.at++]; return { k: "set", l, o, x: this.single() }; } return l; }); }
  private operator(level: number): string | undefined {
    if (this.read.kind[this.at] !== 2) return undefined;
    let o = this.read.text[this.at], size = 1;
    if (o === ">") { while (size < 3 && this.is(">", this.at + size) && this.read.tight[this.at + size]) { o += ">"; size += 1; } if (this.is("=", this.at + size) && this.read.tight[this.at + size]) { if (size > 1) return undefined; o += "="; size += 1; } }
    if (!LEVELS[level].includes(o)) return undefined;
    this.at += size; return o;
  }
  private binary(level: number): DExpr {
    if (level === LEVELS.length) return this.prefix();
    let x = this.binary(level + 1), count = 0;
    for (;;) {
      if (level === 4 && this.is("is")) { this.at += 1; const not = this.eat("!"), t = this.type(false); x = { k: "is", x, t, ...(not ? { not: true as const } : {}) }; continue; }
      if (level === 4 && this.is("as")) { this.at += 1; x = { k: "as", x, t: this.type(false) }; if ((count += 1) > MAX_DEPTH) throw new Unreadable(); continue; }
      const o = this.operator(level); if (!o) return x;
      // Long sums of texts are common in made-up tables. They are kept flat enough to be followed.
      if ((count += 1) > 2000) throw new Unreadable();
      x = { k: "bin", o, x, y: this.binary(level + 1) };
    }
  }
  private prefix(): DExpr {
    return this.deep(() => {
      if (this.is("await") && (this.read.kind[this.at + 1] !== 2 || ["(", "[", "{", "<", "."].includes(this.read.text[this.at + 1]))) { this.at += 1; return { k: "wait", x: this.prefix() }; }
      for (const o of ["!", "-", "~", "++", "--"]) if (this.eat(o)) return { k: "un", o, x: this.prefix() };
      const x = this.primary(), s: DStep[] = []; this.steps(s);
      return s.length ? { k: "post", x, s } : x;
    });
  }
  private steps(s: DStep[]): void {
    for (;;) {
      if (this.eat("!")) continue;
      if (this.is("++") || this.is("--")) { this.at += 1; s.push({ k: "inc" }); continue; }
      if ((this.is(".") || this.is("?.")) && this.read.kind[this.at + 1] === 0) { s.push({ k: "sel", n: this.read.text[this.at + 1] }); this.at += 2; continue; }
      if (this.is("(")) { s.push({ k: "call", a: this.args() }); continue; }
      if (this.is("[")) { this.at += 1; s.push({ k: "idx", x: this.free(() => this.expr()) }); this.need("]"); continue; }
      if (this.is("?") && this.is("[", this.at + 1) && this.read.tight[this.at + 1]) {
        // `a?[0]` asks a list, `a ?[0] : b` is a choice.
        const end = this.read.jump[this.at + 1]; if (this.is(":", end + 1) && !this.read.tight[this.at]) return;
        this.at += 2; s.push({ k: "idx", x: this.free(() => this.expr()) }); this.need("]"); continue;
      }
      if (this.is("<")) {
        const g = this.attempt(() => { const list = this.types(); return this.at >= this.size || this.any(AFTER_TYPES) ? list : undefined; });
        if (g) { s.push(this.is("(") ? { k: "call", g, a: this.args() } : { k: "types", g }); continue; }
      }
      return;
    }
  }
  /** `(a, b) => …`, `(a) async { … }`. The brackets are followed by a body. */
  private lambda(at: number): boolean {
    const end = this.read.jump[at]; let i = end + 1; if (this.plain) return false;
    if (this.is("async", i) || this.is("sync", i)) { i += 1; if (this.is("*", i)) i += 1; }
    return this.is("=>", i) || this.is("{", i);
  }
  private primary(): DExpr {
    const { text, kind } = this.read, at = this.at;
    if (at >= this.size) throw new Unreadable();
    if (kind[at] === 3) { this.at += 1; return { k: "lit", n: /^0[xX]/.test(text[at]) || !/[.eE]/.test(text[at]) ? "int" : "double" }; }
    if (kind[at] === 1) { const x: DExpr[] = []; while (this.read.kind[this.at] === 1) { for (const part of this.read.parts.get(this.at) ?? []) { const inner = new Reader(part); inner.depth = this.depth; x.push(inner.expr()); if (inner.at < inner.size) throw new Unreadable(); } this.at += 1; } return x.length ? { k: "str", x } : { k: "lit", n: "String" }; }
    if (this.is("(")) {
      if (this.lambda(at)) return { k: "fun", f: this.body({ k: "fun", n: "", p: this.params() }) };
      let list = false; const l = this.free(() => { const found: DArg[] = []; this.need("("); while (!this.is(")")) { if (kind[this.at] === 0 && this.is(":", this.at + 1)) { const n = text[this.at]; this.at += 2; found.push({ n, x: this.expr() }); list = true; } else found.push({ x: this.expr() }); if (!this.eat(",")) break; list = true; } this.need(")"); return found; });
      if (!l.length) return { k: "rec", l }; return list ? { k: "rec", l } : l[0].x;
    }
    if (this.is("[") || this.is("{") || this.is("<")) {
      const t = this.is("<") ? this.types() : undefined;
      if (t && this.is("(")) { this.at = at; const g = this.generics(); return { k: "fun", f: this.body({ k: "fun", n: "", ...(g ? { g } : {}), p: this.params() }) }; }
      if (this.is("[")) return { k: "list", ...(t ? { t: t[0] } : {}), l: this.list("[", "]", () => this.item()) };
      return { k: "map", ...(t ? { t } : {}), l: this.list("{", "}", () => this.item()) };
    }
    if (this.is(".") && kind[at + 1] === 0) { this.at += 2; return { k: "dot", n: text[at + 1] }; }
    if (this.eat("#")) { if (kind[this.at] === 0) { this.at += 1; while (this.is(".") && kind[this.at + 1] === 0) this.at += 2; } else { this.at += 1; while (this.read.tight[this.at] && kind[this.at] === 2 && !this.any(AFTER_TYPES)) this.at += 1; } return { k: "sym" }; }
    if (kind[at] !== 0) throw new Unreadable();
    switch (text[at]) {
      case "true": case "false": this.at += 1; return { k: "lit", n: "bool" };
      case "null": this.at += 1; return { k: "lit", n: "Null" };
      case "this": this.at += 1; return { k: "this" };
      case "super": this.at += 1; return { k: "super" };
      case "const": if (this.is("[", at + 1) || this.is("{", at + 1) || this.is("<", at + 1) || this.is("(", at + 1) || this.is(".", at + 1)) { this.at += 1; return this.primary(); }
      // falls through
      case "new": { this.at += 1; let n = this.name(), a: DType[] | undefined; for (;;) { if (this.is("<") && !a) a = this.types(); else if (this.is(".") && kind[this.at + 1] === 0) { n += `.${text[this.at + 1]}`; this.at += 2; } else break; } return { k: "new", t: { n, ...(a ? { a } : {}) }, a: this.args() }; }
      case "switch": if (this.is("(", at + 1)) return this.choose(); break;
      case "rethrow": this.at += 1; return { k: "lit", n: "Never" };
      case "void": this.at += 1; return { k: "lit", n: "Null" };
    }
    return { k: "id", n: this.name() };
  }
  private item(): DItem {
    return this.deep((): DItem => {
      if (this.eat("...") || this.eat("...?")) return { k: "all", x: this.expr() };
      if (this.is("if") && this.is("(", this.at + 1)) { this.at += 1; const head = this.condition(), t = this.item(); return { k: "if", ...head, t, ...(this.eat("else") ? { e: this.item() } : {}) }; }
      if (this.is("for") && this.is("(", this.at + 1) || this.is("await") && this.is("for", this.at + 1)) { const h = this.loop(); return { k: "for", h, t: this.item() }; }
      this.eat("?"); const x = this.expr(); if (!this.eat(":")) return { k: "one", x };
      this.eat("?"); return { k: "one", x, v: this.expr() };
    });
  }
  private condition(): { c: DExpr; p?: DPattern; w?: DExpr } { return this.free(() => { this.need("("); const c = this.expr(), p = this.eat("case") ? this.pattern() : undefined, w = this.eat("when") ? this.expr() : undefined; this.need(")"); return { c, ...(p ? { p } : {}), ...(w ? { w } : {}) }; }); }
  private choose(): DExpr {
    this.need("switch"); this.need("("); const x = this.free(() => this.expr()); this.need(")");
    return { k: "switch", x, c: this.list("{", "}", () => { const p = this.pattern(), w = this.eat("when") ? this.expr() : undefined; this.need("=>"); return { p, ...(w ? { w } : {}), x: this.expr() }; }) };
  }

  // Patterns

  pattern(): DPattern { return this.deep(() => { const l = [this.every()]; while (this.eat("||")) l.push(this.every()); return l.length > 1 ? { k: "any", l } : l[0]; }); }
  private every(): DPattern { const l = [this.part()]; while (this.eat("&&")) l.push(this.part()); return l.length > 1 ? { k: "both", l } : l[0]; }
  private part(): DPattern {
    if (this.is("<")) { const at = this.at, list = this.attempt(() => { this.types(); return this.is("[") || this.is("{") ? true : undefined; }); this.at = at; if (list) return this.basic(); }
    for (const o of ["==", "!=", "<=", "<"]) if (this.eat(o)) return { k: "is", x: this.binary(5) };
    if (this.is(">")) { this.at += 1; this.eat("="); return { k: "is", x: this.binary(5) }; }
    let p = this.basic(); for (;;) { if (this.eat("as")) p = { k: "as", p, t: this.type() }; else if (this.eat("?") || this.eat("!")) continue; else return p; }
  }
  private fields(): Array<{ n?: string; p: DPattern }> {
    return this.list("(", ")", () => {
      if (this.eat(":")) { const p = this.pattern(); let inner: DPattern = p; while (inner.k === "as") inner = inner.p; return { ...(inner.k === "var" ? { n: inner.n } : {}), p }; }
      if (this.word() && this.is(":", this.at + 1)) { const n = this.name(); this.at += 1; return { n, p: this.pattern() }; }
      return { p: this.pattern() };
    });
  }
  /** `final (a, :b) = …`: a bare name in here is a new name, and not a value to compare with. */
  private fresh = false;
  private apart(): DPattern { const before = this.fresh; this.fresh = true; try { return this.pattern(); } finally { this.fresh = before; } }
  private basic(): DPattern {
    if (this.fresh && this.word() && !this.is("(", this.at + 1) && this.ends(this.at + 1)) return { k: "var", n: this.name() };
    if (this.is("var") || this.is("final")) { this.at += 1; if (this.word() && this.ends(this.at + 1)) return { k: "var", n: this.name() }; const t = this.type(); return { k: "var", n: this.name(), t }; }
    if (this.eat("...")) return { k: "rest", ...(this.is("]") || this.is(",") || this.is("}") ? {} : { p: this.part() }) };
    if (this.is("(")) { const at = this.at, f = this.fields(); if (f.length === 1 && !f[0].n && !this.is(",", this.at - 2) && !this.is(":", at + 1)) return f[0].p; return { k: "rec", f }; }
    if (this.is("[") || this.is("{") || this.is("<")) {
      const t = this.is("<") ? this.types() : undefined;
      if (this.is("[")) return { k: "list", ...(t ? { t: t[0] } : {}), l: this.list("[", "]", () => this.pattern()) };
      return { k: "map", l: this.list("{", "}", (): [DExpr, DPattern] => { if (this.eat("...")) return [{ k: "sym" }, { k: "rest" }]; const x = this.expr(); this.need(":"); return [x, this.pattern()]; }) };
    }
    if (this.word() || this.is("void")) {
      const found = this.attempt((): DPattern | undefined => {
        const t = this.type();
        if (this.is("(")) return { k: "obj", t, f: this.fields() };
        if (this.word() && !this.is("as") && !this.is("when")) return { k: "var", n: this.name(), t };
        return undefined;
      });
      if (found) return found;
    }
    return { k: "is", x: this.binary(8) };
  }
  private ends(at: number): boolean { return at >= this.size || this.read.kind[at] === 2 && !this.is("<", at) && !this.is(".", at) && !(this.is("?", at) && this.word(at + 1) && !this.is("when", at + 1) && !this.is("as", at + 1)) || this.is("as", at) || this.is("when", at) || this.is("in", at); }

  // Statements

  private loop(): DLoop {
    const wait = this.eat("await"); this.need("for"); this.need("(");
    return this.free(() => {
      const rest = wait ? { wait: true as const } : {};
      const each = this.attempt((): DLoop | undefined => {
        this.marks();
        if (this.word() && this.is("in", this.at + 1)) { const n = this.name(); this.at += 1; return { n, old: true, in: this.expr(), ...rest }; }
        const plain = this.eat("final") || this.eat("var"); if (this.is("late")) this.at += 1;
        if (plain && this.word() && this.is("in", this.at + 1)) { const n = this.name(); this.at += 1; return { n, in: this.expr(), ...rest }; }
        const typed = this.attempt(() => { const t = this.type(), n = this.name(); return this.eat("in") ? { t, n } : undefined; });
        if (typed) return { ...typed, in: this.expr(), ...rest };
        if (!plain) return undefined; const p = this.apart(); this.need("in"); return { p, in: this.expr(), ...rest };
      });
      if (each) { this.need(")"); return each; }
      const i = this.is(";") ? (this.at += 1, []) : this.statements(1), c = this.is(";") ? undefined : this.expr(); this.need(";");
      const u: DExpr[] = []; while (!this.is(")")) { u.push(this.expr()); if (!this.eat(",")) break; } this.need(")");
      return { i, ...(c ? { c } : {}), u };
    });
  }
  /** Reads until the closing bracket, or only so many. */
  statements(most = Infinity): DStatement[] {
    const list: DStatement[] = [];
    for (let count = 0; count < most && this.at < this.size && !this.is("}") && !(this.is("case") || this.is("default") && this.is(":", this.at + 1)); count += 1) { if (this.word() && this.is(":", this.at + 1) && (this.is("case", this.at + 2) || this.is("default", this.at + 2))) { this.at += 2; break; } this.statement(list); }
    return list;
  }
  private one(): DStatement { const list: DStatement[] = []; this.statement(list); return list.length === 1 ? list[0] : { k: "block", b: list }; }
  block(): DStatement[] { this.need("{"); const list = this.free(() => this.statements()); this.need("}"); return list; }
  private statement(list: DStatement[]): void {
    this.deep(() => {
      if (this.eat(";")) return;
      const { text, kind } = this.read, at = this.at, word = kind[at] === 0 ? text[at] : "";
      if (this.is("{") ) { list.push({ k: "block", b: this.block() }); return; }
      if (this.word() && this.is(":", at + 1)) { this.at += 2; this.statement(list); return; }
      switch (word) {
        case "if": { this.at += 1; const head = this.condition(), t = this.one(); list.push({ k: "if", ...head, t, ...(this.eat("else") ? { e: this.one() } : {}) }); return; }
        case "for": { const h = this.loop(); list.push({ k: "for", h, s: this.one() }); return; }
        case "await": if (this.is("for", at + 1)) { const h = this.loop(); list.push({ k: "for", h, s: this.one() }); return; } break;
        case "while": { this.at += 1; const { c } = this.condition(); list.push({ k: "while", c, s: this.one() }); return; }
        case "do": { this.at += 1; const s = this.one(); this.need("while"); const { c } = this.condition(); this.need(";"); list.push({ k: "while", c, s, first: true }); return; }
        case "switch": {
          this.at += 1; const { c: x } = this.condition(), c: Array<{ on: DCase[]; b: DStatement[] }> = []; this.need("{");
          while (!this.is("}")) {
            const on: DCase[] = [];
            for (;;) { if (this.word() && this.is(":", this.at + 1)) this.at += 2; if (this.eat("case")) { const p = this.pattern(), w = this.eat("when") ? this.expr() : undefined; this.need(":"); on.push({ p, ...(w ? { w } : {}) }); } else if (this.is("default") && this.is(":", this.at + 1)) { this.at += 2; on.push({}); } else break; }
            if (!on.length) throw new Unreadable(); c.push({ on, b: this.statements() });
          }
          this.need("}"); list.push({ k: "switch", x, c }); return;
        }
        case "try": {
          this.at += 1; const b: DStatement = { k: "block", b: this.block() }, c: Array<{ t?: DType; n?: string[]; b: DStatement }> = [];
          while (this.is("on") || this.is("catch")) { const t = this.eat("on") ? this.type() : undefined, n = this.eat("catch") ? this.list("(", ")", () => this.name()) : undefined; c.push({ ...(t ? { t } : {}), ...(n ? { n } : {}), b: { k: "block", b: this.block() } }); }
          list.push({ k: "try", b, c, ...(this.eat("finally") ? { f: { k: "block", b: this.block() } as DStatement } : {}) }); return;
        }
        case "return": { this.at += 1; const x = this.is(";") ? undefined : this.expr(); this.need(";"); list.push({ k: "return", ...(x ? { x } : {}) }); return; }
        case "yield": if (kind[at + 1] !== 2 || ["*", "(", "[", "{", "<", "-", "!"].includes(text[at + 1])) { this.at += 1; const all = this.eat("*"), x = this.expr(); this.need(";"); list.push({ k: "yield", x, ...(all ? { all: true as const } : {}) }); return; } break;
        case "break": case "continue": this.at += 1; if (this.word()) this.at += 1; this.need(";"); list.push({ k: "jump" }); return;
        case "assert": { this.at += 1; for (const { x } of this.args()) list.push({ k: "x", x }); this.need(";"); return; }
      }
      const own = this.local(); if (own) { list.push(...own); return; }
      const x = this.expr(); this.need(";"); list.push({ k: "x", x });
    });
  }
  /** `var x = 1;`, `final (a, b) = f();`, `Cart make() { … }`. */
  private local(): DStatement[] | undefined {
    const more = (t: DType | undefined): DStatement[] => { const list: DStatement[] = []; do { const n = this.name(), x = this.eat("=") ? this.expr() : undefined; list.push({ k: "val", n, ...(t ? { t } : {}), ...(x ? { x } : {}) }); } while (this.eat(",")); this.need(";"); return list; };
    const start = this.at; this.marks();
    if (this.is("late") && this.read.kind[this.at + 1] === 0) this.at += 1;
    if (this.is("var") || this.is("final") || this.is("const") && !this.is("[", this.at + 1) && !this.is("{", this.at + 1) && !this.is("<", this.at + 1)) {
      const fixed = this.is("const"), at = this.at; this.at += 1;
      if (this.word() && (this.is("=", this.at + 1) || this.is(";", this.at + 1) || this.is(",", this.at + 1))) return more(undefined);
      const typed = this.attempt(() => { const t = this.type(); return this.word() && (this.is("=", this.at + 1) || this.is(";", this.at + 1) || this.is(",", this.at + 1)) ? { t } : undefined; });
      if (typed) return more(typed.t);
      if (fixed) { this.at = at; return undefined; }
      const p = this.apart(); this.need("="); const x = this.expr(); this.need(";"); return [{ k: "apart", p, x }];
    }
    if (this.read.kind[this.at] !== 0 && !this.is("(") || RESERVED.has(this.read.text[this.at]) && !this.is("void")) { this.at = start; return undefined; }
    const shape = this.is("(") ? this.at : this.word() && this.is("(", this.at + 1) ? this.at + 1 : -1;
    if (shape >= 0) { const end = this.read.jump[shape]; if (this.is("=", end + 1)) return this.attempt(() => { const p = this.pattern(); this.need("="); const x = this.expr(); this.need(";"); return [{ k: "apart", p, x }]; }); }
    const kind = this.attempt((): "val" | "fun" | "bare" | undefined => {
      if (this.word() && !this.is("Function") && (this.is("(", this.at + 1) || this.is("<", this.at + 1))) { const from = this.at; this.at += 1; if (this.is("<") && !this.attempt(() => this.generics())) { this.at = from; } else if (this.is("(") && this.follows(this.read.jump[this.at] + 1)) return "bare"; this.at = from; }
      this.type(); if (!this.word()) return undefined; this.at += 1;
      if (this.is("=") || this.is(";") || this.is(",")) return "val";
      if (this.is("<")) this.generics(); return this.is("(") && this.follows(this.read.jump[this.at] + 1) ? "fun" : undefined;
    });
    if (!kind) { this.at = start; return undefined; }
    this.at = start; this.marks(); if (this.is("late")) this.at += 1;
    if (kind === "val") return more(this.type());
    const r = kind === "fun" ? this.type() : undefined, n = this.name(), g = this.generics();
    const d = this.body({ k: "fun", n, ...(g ? { g } : {}), p: this.params(), ...(r ? { r } : {}) }); this.eat(";"); return [{ k: "own", d }];
  }
  private follows(at: number): boolean { if (this.is("async", at) || this.is("sync", at)) return true; return this.is("{", at) || this.is("=>", at); }
  body<T extends DFun | DMake>(d: T): T {
    if (this.is("async") || this.is("sync")) { const word = this.read.text[this.at++], many = this.eat("*"); if (d.k === "fun") d.later = `${word}${many ? "*" : ""}` as "async"; }
    if (this.eat("=>")) d.x = this.expr(); else if (this.is("{")) d.b = this.block();
    return d;
  }

  // Definitions

  private words(): string[] {
    const list: string[] = [];
    while (this.read.kind[this.at] === 0 && ["external", "static", "abstract", "covariant", "late", "final", "const", "var", "factory", "augment"].includes(this.read.text[this.at]) && (this.read.kind[this.at + 1] === 0 || this.is("(", this.at + 1) && (!this.word() || this.read.kind[this.read.jump[this.at + 1] + 1] === 0 || this.is("?", this.read.jump[this.at + 1] + 1)))) list.push(this.read.text[this.at++]);
    return list;
  }
  private keep<T extends object>(d: T, from: number, name: number): T { this.spans.set(d, { from, to: this.at, name }); return d; }
  /** A field, a function or a constructor. `inside` is the name of the class around it. */
  member(into: Array<DDecl | DMember>, m: DMark[], from: number, inside?: string): void {
    const w = this.words(), more = { ...(w.length ? { w } : {}), ...(m.length ? { m } : {}) };
    // Dart 3.13 also writes `new name(…)`, `factory name(…)` and `factory(…)`, without the name of the class.
    const short = inside && (this.is("new") && this.word(this.at + 1) && this.is("(", this.at + 2) ? this.at + 1 : w.includes("factory") && !this.is(inside) && !this.is("new") && this.is("(", this.at + 1) ? this.at : -1) || -1;
    if (inside && (short >= 0 || (this.is(inside) || w.includes("factory") || this.is("new") || this.is("factory")) && (this.is("(", this.at + 1) || this.is(".", this.at + 1) && (this.is("(", this.at + 3))))) {
      if (short >= 0) this.at = short; else this.at += 1;
      const n = short >= 0 ? this.read.text[this.at++] : this.eat(".") ? this.read.text[this.at++] : "constructor", name = this.at - 1, d: DMake = { k: "new", n: n === "new" ? "constructor" : n, p: this.params(), ...more };
      this.first(d);
      if (this.eat("=")) { const t = this.type() as DName; if (this.eat(".")) t.n += `.${this.name()}`; d.to = t; } else this.body(d);
      if (!d.b) this.need(";"); into.push(this.keep(d, from, name)); return;
    }
    let r: DType | undefined;
    const accessor = () => (this.is("get") || this.is("set")) && this.read.kind[this.at + 1] === 0, operator = () => this.is("operator") && this.any(OPERATORS, this.at + 1);
    const named = () => this.word() && !this.is("Function") && (this.is("(", this.at + 1) || this.is("<", this.at + 1) && w.length === 0 && this.attempt(() => { this.at += 1; this.generics(); return this.is("(") ? true : undefined; }) !== undefined && (this.at = back, true) || this.is("=", this.at + 1) || this.is(";", this.at + 1) || this.is(",", this.at + 1)), back = this.at;
    if (!accessor() && !operator() && !named()) r = this.type();
    if (accessor()) { const form = this.read.text[this.at] as "get" | "set", name = this.at + 1, n = this.read.text[name]; this.at += 2; const d = this.body<DFun>({ k: "fun", n, p: this.is("(") ? this.params() : [], ...(r ? { r } : {}), form, ...more }); if (!d.b) this.need(";"); into.push(this.keep(d, from, name)); return; }
    if (operator()) {
      this.at += 1; const name = this.at; let n = this.read.text[this.at++]; if (n === "[") { this.need("]"); n = "[]"; if (this.is("=") && this.read.tight[this.at]) { this.at += 1; n = "[]="; } } else while (n[0] === ">" && (this.is(">") || this.is("="))) n += this.read.text[this.at++];
      const d = this.body<DFun>({ k: "fun", n, p: this.params(), ...(r ? { r } : {}), form: "op", ...more }); if (!d.b) this.need(";"); into.push(this.keep(d, from, name)); return;
    }
    const name = this.at;
    if (this.is("(", this.at + 1) || this.is("<", this.at + 1)) { const n = this.name(), g = this.generics(), d = this.body<DFun>({ k: "fun", n, ...(g ? { g } : {}), p: this.params(), ...(r ? { r } : {}), ...more }); if (this.read.kind[this.at] === 0 && this.is("native")) this.at += this.read.kind[this.at + 1] === 1 ? 2 : 1; if (!d.b) this.need(";"); into.push(this.keep(d, from, name)); return; }
    const fields: Array<[DField, number]> = [];
    do { const at = this.at, n = this.name(), x = this.eat("=") ? this.expr() : undefined; fields.push([{ k: "field", n, ...(r ? { t: r } : {}), ...(x ? { x } : {}), ...more }, at]); } while (this.eat(","));
    this.need(";"); for (const [d, at] of fields) into.push(this.keep(d, from, at));
  }
  /** What a constructor does before its body: `: x = 1, super(x)`. */
  private first(d: DMake): void { if (!this.eat(":")) return; this.plain = true; const i: DExpr[] = []; do { if (this.is("assert")) { this.at += 1; for (const { x } of this.args()) i.push(x); } else i.push(this.expr()); } while (this.eat(",")); this.plain = false; d.i = i; }
  /** The constructor that stands next to the name of the type: `class const Point.at(final int x)`. */
  private beside(d: DClass): DMake | undefined {
    if (!this.is("(") && !(this.is(".") && this.is("(", this.at + 2))) return undefined;
    const at = this.at; let n = "constructor"; if (this.eat(".")) n = this.read.text[this.at++];
    const p = this.params().map(one => d.form === "wrap" || one.made ? { ...one, own: "this" as const } : one), make: DMake = { k: "new", n: n === "new" ? "constructor" : n, main: true, p };
    for (const one of p) if (one.own === "this" && (one.made || d.form === "wrap")) d.d.push(this.keep({ k: "field", n: one.n, ...(one.t ? { t: one.t } : {}) }, at, at + 1));
    d.d.push(this.keep(make, at, at)); return make;
  }
  private class(into: DDecl[], m: DMark[], from: number): boolean {
    const start = this.at, w: string[] = [];
    while (this.read.kind[this.at] === 0 && ["abstract", "base", "final", "interface", "sealed", "mixin", "macro", "augment"].includes(this.read.text[this.at]) && this.read.kind[this.at + 1] === 0 && !(this.is("mixin") && !this.is("class", this.at + 1))) w.push(this.read.text[this.at++]);
    const word = this.read.kind[this.at] === 0 ? this.read.text[this.at] : "";
    if (!["class", "mixin", "enum", "extension"].includes(word) || this.read.kind[this.at + 1] !== 0 && !(word === "extension" && this.is("<", this.at + 1))) { this.at = start; return false; }
    this.at += 1; let form = word as DClass["form"]; const more = { ...(w.length ? { w } : {}), ...(m.length ? { m } : {}) };
    if (word === "extension" && this.is("type") && this.read.kind[this.at + 1] === 0) { this.at += 1; form = "wrap"; }
    if (this.is("const") && this.read.kind[this.at + 1] === 0) this.at += 1;
    const name = this.at, n = form === "extension" && (this.is("<") || this.is("on") && !this.is("on", this.at + 1)) ? "" : this.name(), g = this.generics(), d: DClass = { k: "class", n, form, ...(g ? { g } : {}), d: [], ...more };
    const main = form === "extension" || form === "mixin" ? undefined : this.beside(d);
    if (form === "class" && this.eat("=")) { d.up = this.type(); this.need("with"); d.with = this.several(); if (this.eat("implements")) d.as = this.several(); this.need(";"); into.push(this.keep(d, from, name)); return true; }
    if (this.eat("extends")) d.up = this.type();
    const on = this.at + 1; if (this.eat("on")) d.on = this.several();
    if (this.eat("with")) d.with = this.several();
    if (this.eat("implements")) d.as = this.several();
    if (form === "extension" && !n) d.n = `extension on ${this.read.text.slice(on, this.at).join("")}`;
    if (this.eat(";")) { into.push(this.keep(d, from, name)); return true; }
    this.need("{");
    if (form === "enum") {
      while (this.word() || this.is("@")) {
        const at = this.at, marks = this.marks(), own = this.at, one: DEntry = { k: "entry", n: this.name(), ...(marks.length ? { m: marks } : {}) };
        if (this.is("<")) one.g = this.types(); if (this.eat(".")) one.c = this.name(); if (this.is("(")) one.a = this.args();
        d.d.push(this.keep(one, at, own)); if (!this.eat(",")) break;
      }
      this.eat(";");
    }
    while (!this.is("}")) { if (this.eat(";")) continue; const at = this.at, marks = this.marks(); if (main && this.is("this") && (this.is(":", this.at + 1) || this.is("{", this.at + 1) || this.is(";", this.at + 1))) { this.at += 1; this.first(main); this.body(main); this.eat(";"); continue; } this.member(d.d, marks, at, form === "extension" ? undefined : n); }
    this.need("}"); into.push(this.keep(d, from, name)); return true;
  }
  private several(): DType[] { const list = [this.type()]; while (this.eat(",")) list.push(this.type()); return list; }
  file(): Omit<DartFacts, "chains" | "shape"> {
    const facts: Omit<DartFacts, "chains" | "shape"> = { language: "dart", imports: [], decls: [] }, { text, kind, line } = this.read;
    while (this.at < this.size) {
      const from = this.at, m = this.marks(), word = kind[this.at] === 0 ? text[this.at] : "", next = kind[this.at + 1];
      if (word === "library" && (next === 0 || this.is(";", this.at + 1))) { this.at += 1; let n = ""; while (!this.eat(";")) n += text[this.at++] ?? this.need(";"); facts.name = n; continue; }
      if ((word === "import" || word === "export" || word === "part") && (next === 1 || word === "part" && this.is("of", this.at + 1) || word === "import" && this.is("augment", this.at + 1))) {
        this.at += 1; if (word === "part" && this.eat("of")) { let n = ""; while (!this.eat(";")) n += text[this.at++] ?? this.need(";"); facts.of = n.replace(/^['"]|['"]$/g, ""); continue; }
        this.eat("augment"); const files: Array<[string, number]> = [], one = () => { if (kind[this.at] !== 1) throw new Unreadable(); files.push([text[this.at].replace(/^r?(['"]{1,3})([^]*)\1$/, "$2"), line[this.at]]); this.at += 1; while (kind[this.at] === 1) this.at += 1; }; one();
        while (this.eat("if")) { this.at = this.read.jump[this.at] + 1; one(); }
        const names: Pick<DImport, "as" | "show" | "hide"> = {};
        for (;;) { if (this.eat("deferred")) continue; if (this.eat("as")) names.as = this.name(); else if (this.is("show") || this.is("hide")) { const which = text[this.at++] as "show", list = [this.name()]; while (this.eat(",")) list.push(this.name()); names[which] = names[which] && which === "show" ? names[which]!.filter(item => list.includes(item)) : [...names[which] ?? [], ...list]; } else break; }
        this.need(";"); for (const [specifier, at] of files) facts.imports.push({ k: word, specifier, line: at, ...names }); continue;
      }
      if (word === "typedef" && next !== 2) {
        this.at += 1; let name = this.at; const short = this.attempt(() => { const n = this.name(), g = this.generics(); return this.eat("=") ? { n, g } : undefined; }); let d: DAlias;
        if (short) d = { k: "alias", n: short.n, ...(short.g ? { g: short.g } : {}), t: this.type(), ...(m.length ? { m } : {}) };
        else { const bare = this.word() && (this.is("(", this.at + 1) || this.is("<", this.at + 1) && this.attempt(() => { this.at += 1; this.generics(); return this.is("(") ? true : undefined; })), r = bare ? (this.at = name, undefined) : this.type(); name = this.at; const n = this.name(), g = this.generics(), p = this.params(); d = { k: "alias", n, ...(g ? { g } : {}), t: { p, ...(r ? { r } : {}) }, ...(m.length ? { m } : {}) }; }
        this.need(";"); facts.decls.push(this.keep(d, from, name)); continue;
      }
      if (this.class(facts.decls, m, from)) continue;
      if (this.eat(";")) continue;
      this.member(facts.decls as Array<DDecl | DMember>, m, from);
    }
    return facts;
  }
}

export function readDartFile(content: string): { facts: DartFacts; reader: { read: { text: string[]; line: number[] }; spans: Map<object, Span> } } | undefined {
  if (content.length > MAX_SIZE) return undefined;
  try { const reader = new Reader(tokens(content)), facts = reader.file(); return { facts: { ...facts, chains: new Map(), shape: "" }, reader }; }
  catch (error) { if (error instanceof Unreadable) return undefined; throw error; }
}
/** What other files can see of this one. The inside of a function is its own affair; a field without a type gets it from its value. */
const seen = function (this: unknown, key: string, value: unknown): unknown {
  const d = this as { k?: string; n?: string; t?: DType };
  if (d.k === "fun" && (key === "b" || key === "x" && d.n !== "") || d.k === "new" && (key === "b" || key === "i" || key === "x")) return undefined;
  if (key === "x" && d.k === "field" && d.t) return undefined;
  return value;
};
export function readDartFlow(content: string): Flow | undefined {
  const found = readDartFile(content);
  if (!found) return undefined;
  const { facts, reader } = found, parts = new Map<string, { name: string; line: number; spans: Array<[number, number]>; chains: Map<string, DWork> }>();
  const define = (name: string, one: object, work: DWork) => {
    const span = reader.spans.get(one)!; let part = parts.get(name);
    if (!part) parts.set(name, part = { name, line: reader.read.line[span.name] ?? 1, spans: [], chains: new Map() });
    part.spans.push([span.from, span.to]); part.chains.set(String(part.chains.size), work);
  };
  for (const one of facts.decls) { define(one.n, one, { d: one }); if (one.k === "class") for (const item of one.d) define(item.k === "new" && item.main ? one.n : `${one.n}.${item.n}`, item, { in: one, d: item }); }
  facts.shape = digest(JSON.stringify([facts.imports, facts.of, facts.name, facts.decls], seen));
  return flowFrom(parts, reader.read.text, facts);
}
