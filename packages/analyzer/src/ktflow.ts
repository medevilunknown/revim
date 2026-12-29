// Reads Kotlin: its tokens, declarations and expressions. What the names mean is decided in `ktindex.ts`. Nothing is executed.
import { flowFrom, type Part } from "./classes.js";
import { digest } from "./facts.js";
import type { Flow } from "./uses.js";

/** A type as written: a name with its arguments, or a function. `*` stands for any type. */
export type KtType = { n: string; a?: KtType[] } | { p: KtType[]; r: KtType; on?: KtType };
export interface KtGeneric { n: string; c?: KtType[] }
export interface KtArg { n?: string; x: KtExpr; /** Handed over with `*`. */ many?: true }
export interface KtBind { n: string; t?: KtType }
export type KtStep =
  | { k: "sel"; n: string } | { k: "call"; g?: KtType[]; a: KtArg[]; /** The last one stands behind the brackets. */ last?: true }
  | { k: "idx"; i: KtExpr[] } | { k: "inc" } | { k: "ref"; n: string };
export interface KtWhen { /** Empty for `else`. */ c: Array<{ k: "x" | "in"; x: KtExpr } | { k: "is"; t: KtType; not?: true }>; /** Behind `if`. */ only?: KtExpr; x: KtExpr }
export type KtExpr =
  | { k: "lit"; n: string; /** The text itself, without anything put into it. */ v?: string } | { k: "str"; x: KtExpr[] } | { k: "id"; n: string } | { k: "this"; l?: string } | { k: "super"; l?: string; t?: KtType }
  | { k: "post"; x: KtExpr; s: KtStep[] } | { k: "bin"; x: KtExpr; s: Array<{ o: string; x: KtExpr }> } | { k: "un"; o: string; x: KtExpr }
  | { k: "is"; x: KtExpr; t: KtType; not?: true } | { k: "as"; x: KtExpr; t: KtType; safe?: true } | { k: "and" | "or" | "else"; l: KtExpr[] }
  | { k: "lam"; p?: Array<{ b: KtBind[]; apart?: true }>; b: KtStatement[]; l?: string } | { k: "fun"; f: KtFun } | { k: "obj"; c: KtClass }
  | { k: "if"; c: KtExpr; t: KtExpr; e?: KtExpr } | { k: "when"; n?: KtBind; x?: KtExpr; b: KtWhen[] } | { k: "try"; b: KtExpr; c: Array<{ n: string; t: KtType; b: KtExpr }>; f?: KtExpr }
  | { k: "block"; b: KtStatement[] } | { k: "ref"; t?: KtType; n: string } | { k: "jump"; x?: KtExpr; back?: true; l?: string } | { k: "list"; l: KtExpr[] };
export type KtStatement =
  | KtExpr | { k: "val"; b: KtBind[]; apart?: true; x?: KtExpr; by?: KtExpr; m?: KtMark[] } | { k: "own"; d: KtFun | KtClass | KtAlias } | { k: "set"; l: KtExpr; o: string; x: KtExpr }
  | { k: "for"; b: KtBind[]; apart?: true; x: KtExpr; s: KtExpr } | { k: "while"; c: KtExpr; s: KtExpr; first?: true };
export interface KtMark { t: KtType; a?: KtArg[] }
export interface KtParam { k?: undefined; n: string; t?: KtType; d?: KtExpr; many?: true; /** `val` or `var`: a property of the class too. */ own?: "val" | "var"; w?: string[]; m?: KtMark[] }
export interface KtBody { x?: KtExpr; b?: KtStatement[] }
export interface KtFun extends KtBody { k: "fun"; n: string; g?: KtGeneric[]; on?: KtType; p: KtParam[]; r?: KtType; m?: KtMark[]; w?: string[] }
export interface KtProp { k: "prop"; n: string; g?: KtGeneric[]; on?: KtType; t?: KtType; x?: KtExpr; by?: KtExpr; get?: KtBody; set?: KtBody & { p?: string }; var?: true; m?: KtMark[]; w?: string[] }
export interface KtAlias { k: "alias"; n: string; g?: KtGeneric[]; t: KtType; m?: KtMark[]; w?: string[] }
export interface KtEntry { k: "entry"; n: string; a?: KtArg[]; c?: KtClass; m?: KtMark[]; w?: string[] }
export interface KtClass {
  k: "class"; n: string; form: "class" | "interface" | "object" | "enum" | "annotation"; g?: KtGeneric[]; up: Array<{ t: KtType; a?: KtArg[]; by?: KtExpr }>; p?: KtParam[]; d: KtDecl[]; m?: KtMark[]; w?: string[];
  /** Its main constructor is private. */ shut?: true; /** Written in Java. */ java?: true;
}
export type KtDecl = KtFun | KtProp | KtAlias | KtEntry | KtClass | { k: "init"; n: ""; b: KtStatement[]; w?: string[] } | { k: "new"; n: "constructor"; p: KtParam[]; to?: "this" | "super"; a?: KtArg[]; b?: KtStatement[]; m?: KtMark[]; w?: string[] };
/** What one definition consists of: a declaration, and the classes around it. `head` leaves out its parts. */
export interface KtWork { in: KtClass[]; d: KtDecl | KtParam; head?: true }
export interface KtFacts { language: "kotlin"; package: string; imports: Array<{ path: string; star?: true; as?: string }>; decls: KtDecl[]; marks: KtMark[]; chains: Map<string, KtWork[]>; /** A digest of everything here that other files can notice. */ shape: string }

type Kind = 0 | 1 | 2 | 3 | 4; // name, literal, operator, text, keyword
interface Tokens { text: string[]; kind: Kind[]; line: number[]; /** Starts on a new line, where that matters. */ fresh: boolean[]; /** Starts right behind the one before it. */ tight: boolean[]; inner: Map<number, Tokens[]> }
const WORD = /[\p{ID_Start}_][\p{ID_Continue}]*/uy, QUOTED = /`[^`\n]+`/y, NUMBER = /0[xXbB][\da-fA-F_]+[uUL]*|(?:\d[\d_]*)?\.?\d[\d_]*(?:[eE][+-]?\d+)?[fFuUL]*/y, CHAR = /'(?:[^'\\\n]|\\u[\da-fA-F]{4}|\\.)'/y;
const OPERATOR = /!(?:in|is)(?![\p{ID_Continue}])|===|!==|\.\.<|\?(?=::)|\?\.|\?:|!!|::|\.\.|->|&&|\|\||\+\+|--|[=!<>+\-*/%]=|[^\s]/uy;
const KEYWORDS = new Set("as break class continue do else false for fun if in interface is null object package return super this throw true try typealias val var when while".split(" "));
const MODIFIERS = new Set("public private protected internal abstract final open sealed override lateinit const inner enum annotation data value companion inline noinline crossinline tailrec external suspend operator infix vararg reified expect actual".split(" "));
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
const MAX_DEPTH = 160, MAX_TEXTS = 12;

/** Undefined when a bracket, a text or a comment does not close. With `inside`, reads up to the bracket that ends `${`. */
function ktTokens(content: string, start = { at: 0, line: 1 }, inside = 0): Tokens | undefined {
  const out: Tokens = { text: [], kind: [], line: [], fresh: [], tight: [], inner: new Map() }, open: string[] = [];
  let { at, line } = start, fresh = false, ended = -1;
  const take = (rule: RegExp) => { rule.lastIndex = at; return rule.exec(content)?.[0]; };
  const put = (value: string, kind: Kind, size = value.length) => { out.text.push(value); out.kind.push(kind); out.line.push(line); out.fresh.push(fresh && open.at(-1) !== "(" && open.at(-1) !== "["); out.tight.push(at === ended); fresh = false; at += size; ended = at; };
  if (inside > MAX_TEXTS) return undefined;
  while (at < content.length) {
    const char = content[at];
    if (char === "\n") { line += 1; at += 1; fresh = true; continue; }
    if (/\s|\ufeff/.test(char)) { at += 1; continue; }
    if (char === "/" && content[at + 1] === "/" || char === "#" && content[at + 1] === "!" && at === 0) { const end = content.indexOf("\n", at); at = end < 0 ? content.length : end; continue; }
    if (char === "/" && content[at + 1] === "*") {
      let level = 0;
      for (; at < content.length; at += 1) { if (content[at] === "\n") { line += 1; fresh = true; } else if (content[at] === "/" && content[at + 1] === "*") { level += 1; at += 1; } else if (content[at] === "*" && content[at + 1] === "/") { at += 1; if (--level === 0) break; } }
      if (level) return undefined;
      at += 1; continue;
    }
    // `$$"…"` needs two of them in front of a name.
    const dollars = char === "$" ? /\$+(?=")/y : undefined; if (dollars) dollars.lastIndex = at;
    const wanted = dollars?.exec(content)?.[0].length ?? 0;
    if (char === '"' || wanted) {
      const from = at, sign = "$".repeat(wanted || 1); at += wanted; const triple = content.startsWith('"""', at), own = line, was: boolean = fresh, parts: Tokens[] = []; at += triple ? 3 : 1;
      for (;;) {
        if (at >= content.length || !triple && content[at] === "\n") return undefined;
        if (triple ? content.startsWith('"""', at) : content[at] === '"') { at += triple ? 3 : 1; while (triple && content[at] === '"') at += 1; break; }
        if (!triple && content[at] === "\\") { at += 2; continue; }
        if (content[at] === "$" && !content.startsWith(sign, at)) { at += 1; continue; }
        if (content.startsWith(`${sign}{`, at)) {
          const spot = { at: at + sign.length + 1, line }, inner = ktTokens(content, spot, inside + 1);
          if (!inner) return undefined;
          parts.push(inner); at = spot.at; line = spot.line; continue;
        }
        if (content[at] === "$") { at += sign.length; const name = take(WORD) ?? take(QUOTED); if (name) { parts.push({ text: [name.replaceAll("`", "")], kind: [name === "this" ? 4 : 0], line: [line], fresh: [false], tight: [false], inner: new Map() }); at += name.length; } continue; }
        if (content[at] === "\n") line += 1;
        at += 1;
      }
      const end = at, last = line; at = from; line = own; fresh = was; put(content.slice(from, end), 3); line = last;
      if (parts.length) out.inner.set(out.text.length - 1, parts);
      continue;
    }
    if (char === "'") { const found = take(CHAR); if (!found) return undefined; put(found, 1); continue; }
    if (char === "`") { const found = take(QUOTED); if (!found) return undefined; put(found.slice(1, -1), 0, found.length); continue; }
    const word = take(WORD);
    if (word) {
      put(word, KEYWORDS.has(word) ? 4 : 0);
      // `return@name` and `name@ {`
      if (content[at] === "@") put(/[\p{ID_Start}_`]/u.test(content[at + 1] ?? "") ? "@@" : "@:", 2, 1);
      continue;
    }
    const number = /\d/.test(char) || char === "." && /\d/.test(content[at + 1] ?? "") ? take(NUMBER) : undefined;
    if (number) { put(number, 1); continue; }
    const operator = take(OPERATOR)!;
    if ("([{".includes(operator)) { put(operator, 2); open.push(operator); continue; }
    if (operator in PAIRS) { if (!open.length && operator === "}" && inside) { start.at = at + 1; start.line = line; return out; } if (open.pop() !== PAIRS[operator]) return undefined; }
    put(operator, 2);
  }
  return open.length || inside ? undefined : out;
}

/** Thrown very often while trying what something could be, so it does not collect where it came from. */
class Unreadable {}
const OPENS = new Set(["class", "interface", "object", "fun", "val", "var", "typealias"]);
const COMPARE = new Set(["<", ">", "<=", ">="]), EQUAL = new Set(["==", "!=", "===", "!=="]), ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%="]);
/** What can stand behind `name<A, B>` when those are types and not a comparison. */
const AFTER_TYPES = new Set(["(", "{", ".", "?.", "::", ")", "]", "}", ":", ";", ",", "!!", "?:", "==", "!="]);

class Reader {
  at = 0; private depth = 0; private lost = 0; private bare = false; readonly size: number;
  constructor(readonly read: Tokens, private readonly level = 0) { this.size = read.text.length; }
  is(value: string, at = this.at): boolean { const kind = this.read.kind[at]; return (kind === 2 || kind === 4) && this.read.text[at] === value; }
  soft(value: string, at = this.at): boolean { return this.read.kind[at] === 0 && this.read.text[at] === value; }
  word(at = this.at): boolean { return this.read.kind[at] === 0; }
  fresh(at = this.at): boolean { return at >= this.size || this.read.fresh[at]; }
  eat(value: string): boolean { if (!this.is(value)) return false; this.at += 1; return true; }
  need(value: string): void { if (!this.eat(value)) throw new Unreadable(); }
  name(): string { if (!this.word()) throw new Unreadable(); return this.read.text[this.at++]; }
  private deep<T>(run: () => T): T { if ((this.depth += 1) > MAX_DEPTH) throw new Unreadable(); const found = run(); this.depth -= 1; return found; }
  /** Tries to read something. Goes back when it is not there. Going back over and over means that the file was not written to be read. */
  private attempt<T>(run: () => T | undefined): T | undefined { const { at, depth } = this; try { const found = run(); if (found !== undefined) return found; } catch (error) { if (!(error instanceof Unreadable)) throw error; } if ((this.lost += Math.max(0, this.at - at)) > this.size * 4 + 10_000) throw new Unreadable(); this.at = at; this.depth = depth; return undefined; }

  // Types

  type(): KtType {
    return this.deep(() => {
      this.marks(); while (this.soft("suspend") || this.is("in") || this.soft("out") && !this.is(",", this.at + 1) && !this.is(">", this.at + 1)) this.at += 1;
      this.marks();
      if (this.eat("*")) return { n: "*" };
      if (this.soft("context") && this.is("(", this.at + 1)) { this.at += 1; this.typesIn(); }
      let found: KtType;
      if (this.is("(")) {
        const inside = this.typesIn();
        if (this.eat("->")) return { p: inside, r: this.type() };
        if (inside.length !== 1) throw new Unreadable();
        [found] = inside;
      } else found = this.named();
      for (;;) {
        if (this.eat("?")) continue;
        if (this.is(".") && this.is("(", this.at + 1) || this.is("?.") && this.is("(", this.at + 1)) { this.at += 1; const p = this.typesIn(); this.need("->"); return { p, r: this.type(), on: found }; }
        if (this.is("&") && !this.fresh()) { this.at += 1; this.type(); continue; }
        return found;
      }
    });
  }
  /** `(A, name: B)` */
  private typesIn(): KtType[] { const list: KtType[] = []; this.need("("); while (!this.is(")")) { this.marks(); if (this.word() && this.is(":", this.at + 1)) this.at += 2; list.push(this.type()); if (!this.eat(",")) break; } this.need(")"); return list; }
  private named(): KtType {
    let n = this.name(), a: KtType[] | undefined;
    for (;;) { if (this.is("<")) a = this.typeList(); if (this.is(".") && this.word(this.at + 1)) { this.at += 1; n += `.${this.name()}`; } else return { n, ...(a ? { a } : {}) }; }
  }
  private typeList(): KtType[] { const list: KtType[] = []; this.need("<"); while (!this.is(">")) { list.push(this.type()); if (!this.eat(",")) break; } this.need(">"); return list; }
  /** `<A, in B : C>` */
  private generics(): KtGeneric[] | undefined {
    if (!this.eat("<")) return undefined;
    const list: KtGeneric[] = [];
    while (!this.is(">")) { this.marks(); while (this.is("in") || (this.soft("out") || this.soft("reified")) && this.word(this.at + 1)) this.at += 1; const n = this.name(); list.push({ n, ...(this.eat(":") ? { c: [this.type()] } : {}) }); if (!this.eat(",")) break; }
    this.need(">"); return list;
  }
  private where(g: KtGeneric[] | undefined): void { if (!this.soft("where")) return; do { this.at += 1; this.marks(); const n = this.name(); this.need(":"); const t = this.type(), own = g?.find(item => item.n === n); if (own) (own.c ??= []).push(t); } while (this.is(",")); }

  marks(): KtMark[] {
    const list: KtMark[] = [];
    while (this.is("@") && (this.word(this.at + 1) || this.is("[", this.at + 1))) {
      this.at += 1; if (this.word() && this.is(":", this.at + 1)) this.at += 2;
      const many = this.eat("[");
      do { const t = this.named(); list.push({ t, ...(this.is("(") && this.read.tight[this.at] ? { a: this.args() } : {}) }); } while (many && !this.is("]"));
      if (many) this.need("]");
    }
    return list;
  }

  // Expressions

  /** Between brackets, the rules of what stands around them do not count. */
  private within<T>(run: () => T): T { const { bare } = this; this.bare = false; const found = run(); this.bare = bare; return found; }
  args(): KtArg[] { return this.within(() => this.argList()); }
  private argList(): KtArg[] {
    const list: KtArg[] = []; this.need("(");
    while (!this.is(")")) { this.marks(); const n = this.word() && this.is("=", this.at + 1) ? this.name() : undefined; if (n !== undefined) this.at += 1; const many = this.eat("*"), x = this.expr(); list.push({ ...(n === undefined ? {} : { n }), x, ...(many ? { many } : {}) }); if (!this.eat(",")) break; }
    this.need(")"); return list;
  }
  expr(): KtExpr { return this.deep(() => { this.marks(); const l = [this.both()]; while (this.eat("||")) l.push(this.both()); return l.length > 1 ? { k: "or", l } : l[0]; }); }
  private both(): KtExpr { const l = [this.equal()]; while (this.eat("&&")) l.push(this.equal()); return l.length > 1 ? { k: "and", l } : l[0]; }
  private row(next: () => KtExpr, wanted: () => string | undefined): KtExpr { const x = next(), s: Array<{ o: string; x: KtExpr }> = []; for (let o; !this.fresh() && (o = wanted()) !== undefined;) { this.at += 1; s.push({ o, x: next() }); } return s.length ? { k: "bin", x, s } : x; }
  private operator(set: Set<string>): string | undefined { return this.read.kind[this.at] === 2 && set.has(this.read.text[this.at]) ? this.read.text[this.at] : undefined; }
  private equal(): KtExpr { return this.row(() => this.row(() => this.check(), () => this.operator(COMPARE)), () => this.operator(EQUAL)); }
  private check(): KtExpr {
    let x = this.orElse();
    while (!this.fresh()) {
      const not = this.is("!in") || this.is("!is");
      if (this.eat("in") || this.eat("!in")) x = { k: "bin", x, s: [{ o: "in", x: this.orElse() }] };
      else if (this.eat("is") || this.eat("!is")) x = { k: "is", x, t: this.type(), ...(not ? { not } : {}) };
      else break;
    }
    return x;
  }
  private orElse(): KtExpr { const l = [this.infix()]; while (this.eat("?:")) l.push(this.infix()); return l.length > 1 ? { k: "else", l } : l[0]; }
  private infix(): KtExpr { return this.row(() => this.row(() => this.row(() => this.row(() => this.cast(), () => this.operator(new Set(["*", "/", "%"]))), () => this.operator(new Set(["+", "-"]))), () => this.operator(new Set(["..", "..<"]))), () => this.word() && !this.is("@:", this.at + 1) ? `#${this.read.text[this.at]}` : undefined); }
  private cast(): KtExpr { let x = this.prefix(), count = 0; while (this.eat("as")) { if ((count += 1) > MAX_DEPTH) throw new Unreadable(); const safe = this.eat("?"); x = { k: "as", x, t: this.type(), ...(safe ? { safe } : {}) }; } return x; }
  private prefix(): KtExpr {
    return this.deep(() => {
      this.marks();
      for (const o of ["-", "+", "!", "++", "--", "!!"]) if (this.eat(o)) return { k: "un", o, x: this.prefix() };
      if (this.word() && this.is("@:", this.at + 1)) { const l = this.name(); this.at += 1; const x = this.prefix(); if (x.k === "lam") x.l = l; return x; }
      return this.postfix(this.primary());
    });
  }
  private postfix(x: KtExpr): KtExpr {
    const s: KtStep[] = [];
    for (;;) {
      if (this.is(".") || this.is("?.")) {
        this.at += 1;
        if (this.is("(") || this.is("{")) { s.push({ k: "sel", n: "invoke" }); continue; }
        if (this.read.kind[this.at] !== 0 && this.read.kind[this.at] !== 4) throw new Unreadable();
        s.push({ k: "sel", n: this.read.text[this.at++] }); continue;
      }
      if (this.is("::")) { this.at += 1; s.push({ k: "ref", n: this.eat("class") ? "class" : this.name() }); continue; }
      if (this.fresh()) break;
      if (this.eat("!!")) continue;
      if (this.eat("++") || this.eat("--")) { s.push({ k: "inc" }); continue; }
      if (this.eat("[")) { const i: KtExpr[] = []; while (!this.is("]")) { i.push(this.expr()); if (!this.eat(",")) break; } this.need("]"); s.push({ k: "idx", i }); continue; }
      const g = this.is("<") ? this.attempt(() => { const list = this.typeList(); return this.at >= this.size || this.fresh() || this.read.kind[this.at] !== 0 && AFTER_TYPES.has(this.read.text[this.at]) ? list : undefined; }) : undefined;
      if (this.is("(") && !this.fresh() || this.opensLambda()) {
        const a = this.is("(") ? this.args() : []; let last = false;
        if (this.opensLambda()) { a.push({ x: this.lambda() }); last = true; }
        s.push({ k: "call", ...(g ? { g } : {}), a, ...(last ? { last } : {}) });
        while (this.opensLambda()) s.push({ k: "call", a: [{ x: this.lambda() }], last: true });
        continue;
      }
      if (g) { if (!this.is("::") && !this.is(".")) break; continue; }
      break;
    }
    return s.length ? { k: "post", x, s } : x;
  }
  private opensLambda(): boolean { if (this.fresh() || this.bare) return false; let at = this.at; if (this.word(at) && this.is("@:", at + 1)) at += 2; return this.is("{", at); }
  private lambda(): KtExpr & { k: "lam" } {
    const l = this.word() ? this.name() : undefined; if (l !== undefined) this.at += 1;
    this.need("{");
    const p = this.attempt(() => {
      const list: Array<{ b: KtBind[]; apart?: true }> = [];
      while (!this.is("->")) { this.marks(); if (this.is("(")) { list.push({ b: this.apart(), apart: true }); if (this.eat(":")) this.type(); } else list.push({ b: [this.bind()] }); if (!this.eat(",")) break; }
      return this.eat("->") ? list : undefined;
    });
    const b = this.statements(); this.need("}");
    return { k: "lam", ...(p ? { p } : {}), b, ...(l === undefined ? {} : { l }) };
  }
  private bind(): KtBind { const n = this.name(); return { n, ...(this.eat(":") ? { t: this.type() } : {}) }; }
  private apart(): KtBind[] { const list: KtBind[] = []; this.need("("); while (!this.is(")")) { this.marks(); if (this.is("val")) this.at += 1; list.push(this.bind()); if (!this.eat(",")) break; } this.need(")"); return list; }
  private label(): { l?: string } { return this.eat("@@") ? { l: this.name() } : {}; }
  private primary(): KtExpr {
    const { text, kind, inner } = this.read, at = this.at, token = text[at];
    if (at >= this.size) throw new Unreadable();
    if (kind[at] === 1) { this.at += 1; return { k: "lit", n: token[0] === "'" ? "Char" : /^0[xXbB]/.test(token) || /^[\d_]+$/.test(token) ? "Int" : /[fF]$/.test(token) ? "Float" : /L$/.test(token) ? "Long" : /[uU]$/.test(token) ? "UInt" : "Double" }; }
    if (kind[at] === 3) {
      this.at += 1; const parts = inner.get(at);
      return parts ? { k: "str", x: parts.map(part => { const reader = new Reader(part, this.level + 1); reader.depth = this.depth; const b = reader.statements(); if (reader.at < reader.size) throw new Unreadable(); return b.length === 1 && b[0].k !== "val" ? b[0] as KtExpr : { k: "block", b }; }) } : { k: "lit", n: "String", v: token.replace(/^"+|"+$/g, "").slice(0, 200) };
    }
    if (kind[at] === 0) { this.at += 1; return { k: "id", n: token }; }
    if (this.is("{")) return this.lambda();
    this.at += 1;
    switch (token) {
      case "(": return this.within(() => { const x = this.expr(); this.need(")"); return x; });
      case "[": { const l: KtExpr[] = []; while (!this.is("]")) { l.push(this.expr()); if (!this.eat(",")) break; } this.need("]"); return { k: "list", l }; }
      case "true": case "false": return { k: "lit", n: "Boolean" };
      case "null": return { k: "lit", n: "null" };
      case "this": return { k: "this", ...this.label() };
      case "super": { let t: KtType | undefined; if (this.eat("<")) { t = this.type(); this.need(">"); } if (this.eat("@")) return { k: "super", ...(t ? { t } : {}), l: this.name() }; return { k: "super", ...(t ? { t } : {}), ...this.label() }; }
      case "::": return { k: "ref", n: this.eat("class") ? "class" : this.name() };
      case "if": {
        this.need("("); const c = this.expr(); this.need(")");
        const t = this.is("else") || this.is(";") && this.is("else", this.at + 1) ? { k: "block", b: [] } as KtExpr : this.branch(), back = this.at; while (this.is(";")) this.at += 1;
        if (this.is("else") && !this.is("->", this.at + 1)) { this.at += 1; return { k: "if", c, t, e: this.is(";") || this.is("}") ? { k: "block", b: [] } : this.branch() }; }
        this.at = back; return { k: "if", c, t };
      }
      case "when": {
        let n: KtBind | undefined, x: KtExpr | undefined; const b: KtWhen[] = [];
        if (this.eat("(")) { this.marks(); if (this.eat("val")) { n = this.bind(); this.need("="); } x = this.expr(); this.need(")"); }
        this.need("{");
        while (!this.is("}")) {
          if (this.eat(";")) continue;
          const c: KtWhen["c"] = [];
          if (this.eat("else")) { /* Everything that is left. */ } else do {
            if (this.is("->")) break;
            const not = this.is("!is");
            if (this.eat("in") || this.eat("!in")) c.push({ k: "in", x: this.expr() }); else if (this.eat("is") || this.eat("!is")) c.push({ k: "is", t: this.type(), ...(not ? { not } : {}) }); else c.push({ k: "x", x: this.expr() });
          } while (this.eat(","));
          const only = this.eat("if") ? this.expr() : undefined;
          this.need("->"); b.push({ c, ...(only ? { only } : {}), x: this.branch() });
        }
        this.need("}"); return { k: "when", ...(n ? { n } : {}), ...(x ? { x } : {}), b };
      }
      case "try": {
        const b = this.block(), c: Array<{ n: string; t: KtType; b: KtExpr }> = []; let f: KtExpr | undefined;
        while (this.soft("catch") && this.is("(", this.at + 1)) { this.at += 2; this.marks(); const n = this.name(); this.need(":"); const t = this.type(); this.eat(","); this.need(")"); c.push({ n, t, b: this.block() }); }
        if (this.soft("finally") && this.is("{", this.at + 1)) { this.at += 1; f = this.block(); }
        return { k: "try", b, c, ...(f ? { f } : {}) };
      }
      case "return": case "throw": case "break": case "continue": {
        const label = this.label(), ends = this.fresh() || this.at >= this.size || token === "break" || token === "continue" || [";", "}", ")", "]", ",", "else", "?:"].some(end => this.is(end));
        return { k: "jump", ...label, ...(token === "return" ? { back: true } : {}), ...(ends ? {} : { x: this.expr() }) };
      }
      case "object": return this.within(() => ({ k: "obj", c: this.klass("object", [], [], true) }));
      case "fun": return { k: "fun", f: this.fun([], [], true) };
    }
    throw new Unreadable();
  }
  private block(): KtExpr { this.need("{"); const b = this.statements(); this.need("}"); return { k: "block", b }; }
  /** What stands behind `if (…)`, `else` or `->`: there `{` opens a block. */
  private branch(): KtExpr {
    return this.deep(() => {
      this.marks();
      if (this.is("{") && !(this.word(this.at + 1) && (this.is("->", this.at + 2) || this.is(",", this.at + 2)))) return this.block();
      const one = this.statement(); return isExpr(one) ? one : { k: "block", b: [one] };
    });
  }

  // Statements

  statements(): KtStatement[] { const list: KtStatement[] = []; for (;;) { while (this.eat(";")); if (this.at >= this.size || this.is("}")) return list; const before = this.at; list.push(this.statement()); if (this.at < this.size && !this.is("}") && !this.is(";") && !this.fresh() || this.at === before) throw new Unreadable(); } }
  /** Whether a declaration starts here, behind its modifiers. */
  private declares(): boolean {
    let at = this.at;
    while (this.word(at) && MODIFIERS.has(this.read.text[at]) && at < this.size) at += 1;
    if (this.read.kind[at] !== 4 || !OPENS.has(this.read.text[at])) return false;
    if (this.is("object", at)) return this.word(at + 1);
    return !this.is("fun", at) || !this.is("(", at + 1) && !(this.word(at + 1) && this.is(".", at + 2) && this.is("(", at + 3));
  }
  private statement(): KtStatement {
    return this.deep((): KtStatement => {
      const m = this.marks();
      if (this.word() && this.is("@:", this.at + 1) && [["for"], ["while"], ["do"]].some(([loop]) => this.is(loop, this.at + 2))) this.at += 2;
      if (this.declares()) {
        const w = this.modifiers();
        if (this.is("val") || this.is("var")) {
          this.at += 1; this.generics(); this.marks();
          const apart = this.is("("), b = apart ? this.apart() : [this.bind()], by = !apart && this.soft("by");
          if (by) this.at += 1;
          return { k: "val", b, ...(apart ? { apart: true } : {}), ...(by ? { by: this.expr() } : this.eat("=") ? { x: this.expr() } : {}), ...(m.length ? { m } : {}) };
        }
        return { k: "own", d: this.declaration(m, w) as KtFun | KtClass | KtAlias };
      }
      if (this.eat("for")) {
        this.need("("); this.marks(); const apart = this.is("("), b = apart ? this.apart() : [this.bind()]; this.need("in"); const x = this.expr(); this.need(")");
        return { k: "for", b, ...(apart ? { apart: true } : {}), x, s: this.eat(";") ? { k: "block", b: [] } : this.branch() };
      }
      if (this.eat("while")) { this.need("("); const c = this.expr(); this.need(")"); return { k: "while", c, s: this.eat(";") ? { k: "block", b: [] } : this.branch() }; }
      if (this.eat("do")) { const s = this.is("while") ? { k: "block", b: [] } as KtExpr : this.branch(); this.eat(";"); this.need("while"); this.need("("); const c = this.expr(); this.need(")"); return { k: "while", c, s, first: true }; }
      const x = this.expr(), o = this.fresh() ? undefined : this.operator(ASSIGN);
      if (o === undefined) return x;
      this.at += 1; return { k: "set", l: x, o, x: this.expr() };
    });
  }

  // Declarations

  modifiers(into: KtMark[] = []): string[] {
    const list: string[] = [];
    for (;;) {
      if (this.is("@")) { const before = this.at; into.push(...this.marks()); if (this.at === before) throw new Unreadable(); continue; }
      const next = this.at + 1;
      if (this.soft("context") && this.is("(", next)) { this.at += 1; this.typesIn(); continue; }
      if (this.word() && MODIFIERS.has(this.read.text[this.at]) && (this.word(next) || this.is("@", next) || this.read.kind[next] === 4 && (OPENS.has(this.read.text[next])))) { list.push(this.name()); continue; }
      return list;
    }
  }
  /** `Outer<A>.name`, `(() -> A).name` or `name`: what is extended, and the name. */
  private extended(): { on?: KtType; n: string } {
    this.marks();
    if (this.is("(")) { const on = this.type(); if (!this.eat(".")) this.need("?."); return { on, n: this.name() }; }
    let n = this.name(), on: KtType | undefined;
    for (;;) {
      const a = this.is("<") ? this.typeList() : undefined; let maybe = false; while (this.eat("?")) maybe = true;
      if (!this.is(".") && !this.is("?.")) { if (a || maybe) throw new Unreadable(); return { ...(on ? { on } : {}), n }; }
      this.at += 1;
      on = { n: on && "n" in on ? `${on.n}.${n}` : n, ...(a ? { a } : {}) }; n = this.name();
    }
  }
  private params(): KtParam[] { const list: KtParam[] = []; this.need("("); while (!this.is(")")) { const from = this.at, [one, name] = this.param(); this.spans.set(one, { from, name, to: this.at }); list.push(one); if (!this.eat(",")) break; } this.need(")"); return list; }
  private body(): KtBody { if (this.eat("=")) return { x: this.expr() }; if (this.is("{")) { this.at += 1; const b = this.statements(); this.need("}"); return { b }; } return {}; }
  /** Behind `fun`. */
  private fun(m: KtMark[], w: string[], unnamed = false): KtFun {
    let g = this.generics(), on: KtType | undefined, n = "";
    if (!unnamed) ({ on, n } = this.extended() as { on: KtType | undefined; n: string });
    else if (!this.is("(")) { on = this.attempt(() => { const found = this.named(); return this.eat(".") ? found : undefined; }); if (!on) this.name(); }
    g ??= this.generics();
    const p = this.params(), r = this.eat(":") ? this.type() : undefined; this.where(g);
    return { k: "fun", n, ...(g ? { g } : {}), ...(on ? { on } : {}), p, ...(r ? { r } : {}), ...this.body(), ...(m.length ? { m } : {}), ...(w.length ? { w } : {}) };
  }
  private property(m: KtMark[], w: string[]): KtProp {
    const mutable = this.read.text[this.at++] === "var"; let g = this.generics(); const { on, n } = this.extended();
    const t = this.eat(":") ? this.type() : undefined; this.where(g);
    const out: KtProp = { k: "prop", n, ...(g ? { g } : {}), ...(on ? { on } : {}), ...(t ? { t } : {}), ...(mutable ? { var: true } : {}), ...(m.length ? { m } : {}), ...(w.length ? { w } : {}) };
    if (this.eat("=")) out.x = this.expr(); else if (this.soft("by")) { this.at += 1; out.by = this.expr(); }
    for (;;) {
      const back = this.at; this.eat(";"); const marks: KtMark[] = []; let hidden: string[] = [];
      if (this.is("@") || this.word()) { const found = this.attempt(() => { hidden = []; for (;;) { if (this.is("@")) marks.push(...this.marks()); else if (this.word() && MODIFIERS.has(this.read.text[this.at])) hidden.push(this.name()); else return true; } }); if (!found) { this.at = back; break; } }
      const form = this.soft("get") ? "get" : this.soft("set") ? "set" : undefined;
      if (!form || !(this.is("(", this.at + 1) && !this.fresh(this.at + 1) || this.fresh(this.at + 1) || this.is("}", this.at + 1) || this.is(";", this.at + 1))) { this.at = back; break; }
      this.at += 1; let p: string | undefined;
      if (this.eat("(")) { if (!this.is(")")) { this.modifiers(); p = this.bind().n; this.eat(","); } this.need(")"); if (this.eat(":")) { const back = this.type(); if (form === "get") out.t ??= back; } }
      const body = this.is("=") || this.is("{") ? this.body() : {};
      if (form === "get") out.get = body; else out.set = { ...body, ...(p === undefined ? {} : { p }) };
      if (marks.length) out.m = [...(out.m ?? []), ...marks];
    }
    return out;
  }
  /** The parts of a class, with where each one is written. */
  readonly spans = new Map<object, { from: number; name: number; to: number }>();
  /** Behind `class`, `interface` or `object`. */
  private klass(form: KtClass["form"], m: KtMark[], w: string[], unnamed = false): KtClass {
    return this.deep(() => {
      const n = !unnamed && this.word() ? this.name() : form === "object" && !unnamed ? "Companion" : "", g = this.generics(), out: KtClass = { k: "class", n, form, ...(g ? { g } : {}), up: [], d: [], ...(m.length ? { m } : {}), ...(w.length ? { w } : {}) };
      const head = this.at, marks: KtMark[] = [];
      if (!unnamed && form !== "object" && !this.is("(")) { const found = this.attempt(() => { if (this.modifiers(marks).includes("private")) out.shut = true; while (this.word() && MODIFIERS.has(this.read.text[this.at])) if (this.name() === "private") out.shut = true; return this.soft("constructor") ? true : undefined; }); if (found) this.at += 1; else this.at = head; }
      if (this.is("(") && !unnamed) out.p = this.params();
      if (this.eat(":")) do { this.marks(); const t = this.type(), a = this.is("(") ? this.args() : undefined, by = this.soft("by"); if (by) this.at += 1; out.up.push({ t, ...(a ? { a } : {}), ...(by ? { by: this.behindBy() } : {}) }); } while (this.eat(","));
      this.where(g);
      if (!this.eat("{")) return out;
      if (form === "enum") while (!this.is(";") && !this.is("}")) {
        const from = this.at, marks = this.marks(), name = this.at, one: KtEntry = { k: "entry", n: this.name(), ...(this.is("(") ? { a: this.args() } : {}), ...(marks.length ? { m: marks } : {}) };
        if (this.eat("{")) { one.c = { k: "class", n: "", form: "object", up: [], d: this.members() }; this.need("}"); }
        this.spans.set(one, { from, name, to: this.at }); out.d.push(one); if (!this.eat(",")) break;
      }
      out.d.push(...this.members()); this.need("}"); return out;
    });
  }
  /** In `class A : B by c {`, the bracket opens the class. */
  private behindBy(): KtExpr { this.bare = true; const x = this.expr(); this.bare = false; return x; }
  private param(): [KtParam, number] {
    const m: KtMark[] = [], w = this.modifiers(m), own = this.eat("val") ? "val" : this.eat("var") ? "var" : undefined, name = this.at, n = this.name();
    return [{ n, ...(this.eat(":") ? { t: this.type() } : {}), ...(this.eat("=") ? { d: this.expr() } : {}), ...(w.includes("vararg") ? { many: true } : {}), ...(own ? { own } : {}), ...(own && w.length ? { w } : {}), ...(m.length ? { m } : {}) }, name];
  }
  members(): KtDecl[] {
    const list: KtDecl[] = [];
    for (;;) {
      while (this.eat(";"));
      if (this.at >= this.size || this.is("}")) return list;
      const from = this.at, m: KtMark[] = [], w = this.modifiers(m); let one: KtDecl, name = this.at + 1;
      if (this.soft("init") && this.is("{", this.at + 1)) { this.at += 2; one = { k: "init", n: "", b: this.statements() }; this.need("}"); }
      else if (this.soft("constructor")) {
        this.at += 1; const p = this.params(); let to: "this" | "super" | undefined, a: KtArg[] | undefined;
        if (this.eat(":")) { to = this.is("this") ? "this" : "super"; this.at += 1; a = this.args(); }
        one = { k: "new", n: "constructor", p, ...(to ? { to } : {}), ...(a ? { a } : {}), ...(this.is("{") ? this.body() as { b: KtStatement[] } : {}), ...(m.length ? { m } : {}), ...(w.length ? { w } : {}) };
      } else one = this.declaration(m, w, at => { name = at; });
      if (this.at < this.size && !this.is("}") && !this.is(";") && !this.fresh()) throw new Unreadable();
      this.spans.set(one, { from, name, to: this.at }); list.push(one);
    }
  }
  /** Behind the modifiers. */
  declaration(m: KtMark[], w: string[], named: (at: number) => void = () => undefined): KtDecl {
    named(this.at + 1);
    if (this.is("val") || this.is("var")) return this.property(m, w);
    if (this.eat("fun")) { if (this.eat("interface")) { named(this.at); return this.klass("interface", m, w); } return this.fun(m, w); }
    if (this.eat("class")) return this.klass(w.includes("enum") ? "enum" : w.includes("annotation") ? "annotation" : "class", m, w);
    if (this.eat("interface")) return this.klass("interface", m, w);
    if (this.eat("object")) return this.klass("object", m, w);
    if (this.eat("typealias")) { const n = this.name(), g = this.generics(); this.need("="); return { k: "alias", n, ...(g ? { g } : {}), t: this.type(), ...(m.length ? { m } : {}), ...(w.length ? { w } : {}) }; }
    throw new Unreadable();
  }
  dotted(): { path: string; star?: true } { let path = ""; for (;;) { if (this.eat("*")) return { path: path.slice(0, -1), star: true }; if (this.read.kind[this.at] !== 0 && this.read.kind[this.at] !== 4) throw new Unreadable(); path += this.read.text[this.at++]; if (!this.eat(".")) return { path }; path += "."; } }
}
const STATEMENTS = new Set(["val", "own", "set", "for", "while"]);
export const isExpr = (one: KtStatement): one is KtExpr => !STATEMENTS.has(one.k);

/** What other files can notice of a declaration. The inside of a function counts only when its type comes from it. */
const seen = (_key: string, value: unknown): unknown => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  const one = value as Record<string, unknown>;
  if (one.k === "fun" && one.n) return { ...one, b: undefined, x: one.r ? undefined : one.x };
  if (one.k === "prop") return { ...one, get: one.t ? one.get && 1 : one.get, set: one.set && 1, x: one.t ? undefined : one.x, by: one.t ? undefined : one.by };
  if (one.k === "init") return 0;
  if (one.k === "new") return { ...one, a: undefined, b: undefined };
  return one.k === undefined && one.d !== undefined ? { ...one, d: 1 } : value;
};

export function readKtFile(content: string): { facts: KtFacts; reader: Reader } | undefined {
  const read = ktTokens(content);
  if (!read) return undefined;
  const reader = new Reader(read), facts: KtFacts = { language: "kotlin", package: "", imports: [], decls: [], marks: [], chains: new Map(), shape: "" };
  try {
    while (reader.is("@") && reader.soft("file", reader.at + 1)) facts.marks.push(...reader.marks());
    if (reader.eat("package")) { facts.package = reader.dotted().path; reader.eat(";"); }
    while (reader.soft("import")) { reader.at += 1; const found = reader.dotted(); facts.imports.push({ ...found, ...(reader.eat("as") ? { as: reader.name() } : {}) }); while (reader.eat(";")); }
    facts.decls = reader.members();
    if (reader.at < reader.size) return undefined;
  } catch (error) { if (error instanceof Unreadable) return undefined; throw error; }
  return { facts, reader };
}

export function readKotlinFlow(content: string): Flow | undefined {
  const found = readKtFile(content);
  if (!found) return undefined;
  const { facts, reader } = found, parts = new Map<string, Part<KtWork>>();
  const define = (name: string, one: object, work: KtWork) => {
    const span = reader.spans.get(one)!; let part = parts.get(name);
    if (!part) parts.set(name, part = { name, line: reader.read.line[span.name] ?? 1, spans: [], chains: new Map() });
    part.spans.push([span.from, span.to]); part.chains.set(String(part.chains.size), work);
  };
  const members = (top: string, c: KtClass, inside: KtClass[]) => {
    for (const one of c.p ?? []) if (one.own) define(`${top}.${one.n}`, one, { in: inside, d: one });
    for (const one of c.d) {
      if (one.k === "init") { const part = parts.get(top)!; part.chains.set(String(part.chains.size), { in: inside, d: one }); }
      else if (one.k === "class" && one.w?.includes("companion")) { define(top, one, { in: inside, d: one, head: true }); parts.get(top)!.spans.pop(); members(top, one, [...inside, one]); }
      else define(`${top}.${one.n}`, one, { in: inside, d: one });
    }
  };
  for (const one of facts.decls) {
    if (one.k === "init" || one.k === "new") continue;
    if (one.k === "class") { define(one.n, one, { in: [], d: one, head: true }); members(one.n, one, [one]); } else define(one.n, one, { in: [], d: one });
  }
  facts.shape = digest(JSON.stringify([facts.package, facts.imports, facts.marks, facts.decls], seen));
  return flowFrom(parts, reader.read.text, facts);
}
