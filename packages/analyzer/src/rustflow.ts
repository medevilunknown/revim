// Reads Rust completely: what a file declares and what every part of it asks for. Macros are not run; what is given to them is read where it is ordinary code.
import { digest } from "./facts.js";
import { flowFrom } from "./classes.js";
import type { Flow } from "./uses.js";

export interface RSegment { n: string; a?: RType[]; /** `Iterator<Item = T>`. */ b?: Array<[string, RType]>; /** `Fn(A) -> B`. */ f?: { p: RType[]; r?: RType } }
export interface RPath { s: RSegment[]; /** Starts with `::`. */ top?: true; /** `<T as Trait>::name`. */ q?: { t: RType; as?: RPath } }
export type RType = { k: "path"; p: RPath } | { k: "ref" | "ptr"; t: RType; /** `&mut`. */ m?: true } | { k: "tup"; l: RType[] } | { k: "arr"; t: RType; x?: RExpr } | { k: "fn"; p: RType[]; r?: RType } | { k: "dyn" | "impl"; b: RType[] } | { k: "any" };
export interface RGeneric { n: string; b?: RType[]; /** `const N: usize`. */ t?: RType; d?: RType }
export interface RWhere { t: RType; b: RType[] }
export interface RMark { /** `derive` names. */ derive?: RPath[]; /** Not part of the program on an ordinary computer. */ off?: true; path?: string; /** Its macros are for others too. */ shared?: true }
export type RPattern =
  | { k: "bind"; n: string; ref?: true; p?: RPattern } | { k: "path"; p: RPath } | { k: "of"; p: RPath; l: RPattern[] } | { k: "rec"; p: RPath; f: Array<[string, RPattern | undefined]> } | { k: "tup" | "arr" | "or"; l: RPattern[] }
  | { k: "ref"; p: RPattern } | { k: "lit"; x?: RExpr; y?: RExpr } | { k: "any" } | { k: "rest" } | { k: "mac"; x: RExpr };
export interface RArm { p: RPattern; g?: RExpr; x: RExpr }
export type RExpr =
  | { k: "lit"; n: string } | { k: "path"; p: RPath } | { k: "call"; x: RExpr; a: RExpr[] } | { k: "meth"; x: RExpr; n: string; g?: RType[]; a: RExpr[] } | { k: "field"; x: RExpr; n: string } | { k: "idx"; x: RExpr; i: RExpr }
  | { k: "un"; o: string; x: RExpr } | { k: "bin"; o: string; x: RExpr; y: RExpr } | { k: "set"; o: string; l: RExpr; x: RExpr } | { k: "as"; x: RExpr; t: RType } | { k: "try" | "wait"; x: RExpr } | { k: "range"; x?: RExpr; y?: RExpr }
  | { k: "tup" | "arr"; l: RExpr[] } | { k: "rep"; x: RExpr; c: RExpr } | { k: "make"; p: RPath; f: Array<[string, RExpr | undefined]>; x?: RExpr } | { k: "block"; b: RBlock; later?: true } | { k: "if"; c: RExpr; t: RExpr; e?: RExpr }
  | { k: "let"; p: RPattern; x: RExpr } | { k: "match"; x: RExpr; a: RArm[] } | { k: "loop"; b: RBlock } | { k: "while"; c: RExpr; b: RBlock } | { k: "for"; p: RPattern; x: RExpr; b: RBlock }
  | { k: "fn"; p: Array<{ p: RPattern; t?: RType }>; r?: RType; x: RExpr; later?: true } | { k: "ret" | "break"; x?: RExpr } | { k: "next" } | { k: "mac"; m: RMacro };
/** `name!(…)`. What stands inside is read as code when it looks like code; otherwise only the names in it are known. */
export interface RMacro { p: RPath; x?: RExpr[]; b?: RBlock; m?: RArm; d?: RItem[]; names?: RPath[] }
export interface RBlock { s: RStatement[]; x?: RExpr }
export type RStatement = { k: "let"; p: RPattern; t?: RType; x?: RExpr; e?: RBlock } | { k: "x"; x: RExpr } | { k: "item"; d: RItem };
interface Marked { m?: RMark }
export interface RFun extends Marked { k: "fun"; n: string; g?: RGeneric[]; w?: RWhere[]; /** `self`, `&self`, `&mut self` or `self: Box<Self>`. */ self?: "own" | "ref" | "mut" | RType; p: Array<{ p: RPattern; t: RType }>; r?: RType; b?: RBlock; later?: true }
export interface RField { k: "part"; n: string; t: RType; m?: RMark }
export interface RVariant extends Marked { k: "variant"; n: string; f: RField[]; form: "unit" | "tuple" | "record"; x?: RExpr }
export interface RStruct extends Marked { k: "struct"; n: string; g?: RGeneric[]; w?: RWhere[]; f: RField[]; form: "unit" | "tuple" | "record" }
export interface REnum extends Marked { k: "enum"; n: string; g?: RGeneric[]; w?: RWhere[]; v: RVariant[] }
export interface RTrait extends Marked { k: "trait"; n: string; g?: RGeneric[]; w?: RWhere[]; up?: RType[]; d: RMember[] }
export interface RImpl extends Marked { k: "impl"; /** What the type is called on the map. */ n: string; g?: RGeneric[]; w?: RWhere[]; t: RType; as?: RPath; not?: true; d: RMember[] }
export interface RConst extends Marked { k: "const"; n: string; t?: RType; x?: RExpr; lazy?: true }
export interface RAlias extends Marked { k: "type"; n: string; g?: RGeneric[]; w?: RWhere[]; b?: RType[]; t?: RType }
export interface RMod extends Marked { k: "mod"; n: string; d?: RItem[] }
export interface RUse extends Marked { k: "use"; l: Array<{ p: string[]; top?: true; as?: string; all?: true }>; pub?: true }
export interface RRules extends Marked { k: "rules"; n: string }
export interface RCall extends Marked { k: "mac"; x: RMacro }
export type RMember = RFun | RConst | RAlias | RCall;
export type RItem = RFun | RStruct | REnum | RTrait | RImpl | RConst | RAlias | RMod | RUse | RRules | RCall;
/** One definition, and what stands around it. */
export interface RWork { in?: RImpl | RTrait | RStruct; d: Exclude<RItem, RMod | RUse> | RMember | RVariant | RField; /** The modules inside the file, from the outside in. */ at: RMod[] }
export interface RustFacts { language: "rust"; items: RItem[]; chains: Map<string, RWork[]>; shape: string }

interface Read { text: string[]; kind: number[]; line: number[]; tight: boolean[]; jump: number[] }
/** Kinds: 0 a word, 1 a string, 2 a sign, 3 a number, 4 a lifetime, 5 a character, 6 bytes. Signs that can also end a type stay single. */
const WORD = /[\p{ID_Start}_][\p{ID_Continue}]*/uy, SIGN = /\.\.=|\.\.\.|\.\.|::|->|=>|==|!=|\+=|-=|\*=|\/=|%=|\^=|[^]/y, NUMBER = /0[xob][\da-fA-F_]+(?:[iu](?:8|16|32|64|128|size))?|\d[\d_]*(?:\.(?![._\p{ID_Start}])[\d_]*)?(?:[eE][+-]?[\d_]+)?(?:_*(?:[iu](?:8|16|32|64|128|size)|f(?:16|32|64|128)))?/uy;
const MAX_SIZE = 4_000_000, MAX_DEPTH = 160, MAX_MACROS = 24;
/** Thrown very often while trying what something could be, so it does not collect where it came from. */
class Unreadable {}
type Span = { from: number; to: number; name: number };

function tokens(source: string): Read {
  const read: Read = { text: [], kind: [], line: [], tight: [], jump: [] }, open: number[] = [];
  let at = /^\uFEFF?#!(?!\s*\[)/.test(source) ? Math.max(0, source.indexOf("\n")) : 0, line = 1, last = -1;
  const count = (from: number, to: number) => { for (let i = from; i < to; i += 1) if (source.charCodeAt(i) === 10) line += 1; };
  const put = (text: string, kind: number, end: number) => { read.text.push(text); read.kind.push(kind); read.line.push(line); read.tight.push(last === at); read.jump.push(-1); count(at, end); at = last = end; };
  while (at < source.length) {
    const c = source[at], next = source[at + 1];
    if (c === " " || c === "\n" || c === "\t" || c === "\r" || c === "\uFEFF" || c === "\f") { if (c === "\n") line += 1; at += 1; continue; }
    if (c === "/" && next === "/") { const end = source.indexOf("\n", at); at = end < 0 ? source.length : end; continue; }
    if (c === "/" && next === "*") {
      let depth = 1, end = at + 2; const mark = /\/\*|\*\//g; mark.lastIndex = end;
      while (depth) { const found = mark.exec(source); if (!found) throw new Unreadable(); depth += found[0] === "/*" ? 1 : -1; end = mark.lastIndex; }
      count(at, end); at = end; continue;
    }
    if (c === '"' || c === "r" || c === "b" || c === "c") {
      const head = /(?:[bc]?r(#*)|[bc]?)"/y; head.lastIndex = at; const found = head.exec(source);
      if (found) {
        let end = head.lastIndex; const raw = found[1];
        if (raw !== undefined) { const close = source.indexOf(`"${raw}`, end); if (close < 0) throw new Unreadable(); end = close + 1 + raw.length; }
        else for (;;) { if (end >= source.length) throw new Unreadable(); if (source[end] === "\\") { end += 2; continue; } if (source[end++] === '"') break; }
        put(source.slice(at, end), c === "b" ? 6 : 1, end); continue;
      }
    }
    if (c === "'" || c === "b" && next === "'") {
      const char = /b?'(?:\\(?:x[\da-fA-F]{2}|u\{[\da-fA-F_]+\}|[^])|[^\\'])'/uy; char.lastIndex = at;
      if (char.exec(source)) { put("''", c === "b" ? 3 : 5, char.lastIndex); continue; }
      WORD.lastIndex = source.startsWith("'r#", at) ? at + 3 : at + 1; const life = WORD.exec(source); if (!life) throw new Unreadable(); put(`'${life[0]}`, 4, WORD.lastIndex); continue;
    }
    if (c === "r" && next === "#") { WORD.lastIndex = at + 2; const raw = WORD.exec(source); if (raw) { put(`r#${raw[0]}`, 0, WORD.lastIndex); continue; } }
    WORD.lastIndex = at; const word = WORD.exec(source); if (word) { put(word[0], 0, WORD.lastIndex); continue; }
    if (c >= "0" && c <= "9") {
      // `pair.0.1` asks twice; it is not a number with a point.
      if (read.text.at(-1) === "." && read.kind.at(-1) === 2) { let end = at; while (source[end] >= "0" && source[end] <= "9") end += 1; put(source.slice(at, end), 3, end); continue; }
      NUMBER.lastIndex = at; const found = NUMBER.exec(source)!; put(found[0], 3, NUMBER.lastIndex); continue;
    }
    SIGN.lastIndex = at; const sign = SIGN.exec(source)![0], here = read.text.length; put(sign, 2, SIGN.lastIndex);
    if (sign === "(" || sign === "[" || sign === "{") open.push(here);
    else if (sign === ")" || sign === "]" || sign === "}") { const from = open.pop(); if (from === undefined || "([{".indexOf(read.text[from]) !== ")]}".indexOf(sign)) throw new Unreadable(); read.jump[from] = here; }
  }
  if (open.length) throw new Unreadable();
  return read;
}

const KEYWORDS = new Set("as break const continue else enum extern false fn for if impl in let loop match mod move mut pub ref return static struct trait true type unsafe use where while async await dyn".split(" "));
/** From loose to tight. Comparisons do not chain. */
const LEVELS = [["||"], ["&&"], ["==", "!=", "<", ">", "<=", ">="], ["|"], ["^"], ["&"], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
const LEVEL = new Map(LEVELS.flatMap((list, level) => list.map(sign => [sign, level] as const)));
const ON = new Set(["unix", "test", "debug_assertions", "panic", "feature", "target_has_atomic", "target_pointer_width", "std"]), OFF = new Set(["windows", "miri", "loom", "wasm", "fuzzing", "docsrs", "doc", "doctest", "kani", "tokio_unstable"]);
const plain = (name: string): string => name.startsWith("r#") ? name.slice(2) : name;

class Reader {
  readonly spans = new Map<object, Span>();
  private at = 0;
  private depth = 0;
  private readonly size: number;
  private end: number;
  private tries = 0;
  /** Between `if` and `{`, a name before `{` does not make a struct. */
  private bare = false;
  constructor(readonly read: Read) { this.size = this.end = read.text.length; }

  private is(value: string, at = this.at): boolean { return at < this.end && this.read.text[at] === value && this.read.kind[at] !== 1; }
  private eat(value: string): boolean { if (!this.is(value)) return false; this.at += 1; return true; }
  private need(value: string): void { if (!this.eat(value)) throw new Unreadable(); }
  private word(at = this.at): boolean { return at < this.end && this.read.kind[at] === 0 && !KEYWORDS.has(this.read.text[at]); }
  private name(): string { if (!this.word()) throw new Unreadable(); return plain(this.read.text[this.at++]); }
  private deep<T>(run: () => T): T { if (this.depth >= MAX_DEPTH) throw new Unreadable(); this.depth += 1; try { return run(); } finally { this.depth -= 1; } }
  private attempt<T>(run: () => T | undefined): T | undefined {
    if ((this.tries += 1) > this.size * 4 + 10_000) throw new Unreadable();
    const { at, depth, bare, end } = this; try { const found = run(); if (found !== undefined) return found; } catch (error) { if (!(error instanceof Unreadable)) throw error; }
    this.at = at; this.depth = depth; this.bare = bare; this.end = end; return undefined;
  }
  private list<T>(open: string, close: string, one: () => T, by = ","): T[] {
    this.need(open); const found: T[] = []; while (!this.is(close)) { found.push(one()); if (!this.eat(by)) break; } this.need(close); return found;
  }
  /** The sign at this place, put together from single ones. */
  private sign(at = this.at): string {
    if (at >= this.end || this.read.kind[at] !== 2) return ""; const { text, tight, kind } = this.read, one = text[at], two = at + 1 < this.end && kind[at + 1] === 2 && tight[at + 1] ? text[at + 1] : "";
    const after = (n: number) => at + n < this.end && tight[at + n] && kind[at + n] === 2 ? text[at + n] : "";
    switch (one) {
      case "<": case ">": return two === one ? after(2) === "=" ? `${one}${one}=` : one + one : two === "=" ? `${one}=` : two === "==" ? `${one}=` : one;
      case "&": case "|": return two === one ? one + one : two === "=" ? `${one}=` : one;
      default: return one;
    }
  }
  private skip(sign: string): void { this.at += this.read.text[this.at].length === sign.length ? 1 : sign.length; }

  // Paths and types

  private angle(): Pick<RSegment, "a" | "b"> {
    const a: RType[] = [], b: Array<[string, RType]> = []; this.need("<");
    while (!this.is(">")) {
      if (this.read.kind[this.at] === 4) this.at += 1;
      else if (this.word() && this.is("=", this.at + 1)) { const n = this.name(); this.at += 1; b.push([n, this.argument()]); }
      else if (this.word() && this.is(":", this.at + 1)) { const n = this.name(); this.at += 1; b.push([n, { k: "impl", b: this.bounds() }]); }
      else {
        const kept = this.at, t = this.argument();
        // `Item<'a> = T` and `Item<T>: Bound` say something about a name that has its own arguments.
        if ((this.is("=") || this.is(":")) && t.k === "path" && t.p.s.length === 1) { const own = this.eat("="); if (!own) this.at += 1; b.push([t.p.s[0].n, own ? this.argument() : { k: "impl", b: this.bounds() }]); } else if (this.at === kept) throw new Unreadable(); else a.push(t);
      }
      if (!this.eat(",")) break;
    }
    this.need(">"); return { ...(a.length ? { a } : {}), ...(b.length ? { b } : {}) };
  }
  private argument(): RType {
    if (this.is("{")) { this.block(); return { k: "any" }; }
    if (this.read.kind[this.at] === 3 || this.read.kind[this.at] === 5 || this.read.kind[this.at] === 1 || this.is("true") || this.is("false")) { this.at += 1; return { k: "any" }; }
    if (this.is("-")) { this.at += 2; return { k: "any" }; }
    return this.type();
  }
  /** `code`: generics need `::<` in front, as in expressions. */
  private path(code: boolean): RPath { return this.deep(() => {
    const s: RSegment[] = []; let q: RPath["q"], top: true | undefined;
    if (this.is("<")) { this.at += 1; const t = this.type(), as = this.eat("as") ? this.path(false) : undefined; this.need(">"); q = { t, ...(as ? { as } : {}) }; this.need("::"); }
    else if (this.eat("::")) top = true;
    for (;;) {
      if (this.is("$") && this.is("crate", this.at + 1)) this.at += 1;
      const one: RSegment = { n: this.name() }; s.push(one);
      if (!code && this.is("<") && !(this.read.tight[this.at + 1] && (this.is("=", this.at + 1) || this.is("==", this.at + 1)))) Object.assign(one, this.angle());
      else if (this.is("::") && this.is("<", this.at + 1)) { this.at += 1; Object.assign(one, this.angle()); }
      if (!code && this.is("(") && /^Fn(?:Mut|Once)?$|^AsyncFn/.test(one.n)) { const p = this.list("(", ")", () => this.type()), r = this.eat("->") ? this.type(true) : undefined; one.f = { p, ...(r ? { r } : {}) }; }
      if (this.is("::") && this.word(this.at + 1)) { this.at += 1; continue; }
      return { s, ...(top ? { top } : {}), ...(q ? { q } : {}) };
    }
  }); }
  private lives(): void { if (this.is("for") && this.is("<", this.at + 1)) { this.at += 1; this.generics(); } }
  private bounds(): RType[] {
    const list: RType[] = [];
    for (;;) {
      if (this.read.kind[this.at] === 4) this.at += 1;
      else if (this.is("use") && this.is("<", this.at + 1)) { this.at += 1; let depth = 0; do { if (this.is("<")) depth += 1; else if (this.is(">")) depth -= 1; this.at += 1; } while (depth && this.at < this.end); }
      else if (this.is("(")) { this.at += 1; list.push(...this.bounds()); this.need(")"); }
      else {
        const no = this.eat("?"); if (this.eat("~") || this.is("[")) { if (this.is("[")) this.at = this.read.jump[this.at] + 1; } this.eat("const"); this.eat("async"); this.lives();
        if (this.word() || this.is("::") || this.is("<")) { const p = this.path(false); if (!no) list.push(this.is("!") ? this.macroType(p) : { k: "path", p }); } else break;
      }
      if (!this.eat("+")) break;
    }
    return list;
  }
  private macroType(p: RPath): RType { this.need("!"); if (this.read.jump[this.at] < 0) throw new Unreadable(); this.at = this.read.jump[this.at] + 1; void p; return { k: "any" }; }
  /** `one`: without `+`, as after `->` and `&`. */
  private type(one = false): RType { return this.deep((): RType => {
    if (this.is("(")) { const at = this.at, l = this.list("(", ")", () => this.type()); return l.length === 1 && !this.is(",", this.at - 2) && at >= 0 ? l[0] : { k: "tup", l }; }
    if (this.is("!")) { this.at += 1; return { k: "any" }; }
    if (this.is("&")) { this.at += 1; if (this.read.kind[this.at] === 4) this.at += 1; const m = this.eat("mut"); return { k: "ref", t: this.type(true), ...(m ? { m } : {}) }; }
    if (this.is("*")) { this.at += 1; if (!this.eat("const")) this.need("mut"); return { k: "ptr", t: this.type(true) }; }
    if (this.is("[")) { this.at += 1; const t = this.type(), x = this.eat(";") ? this.free(() => this.expr()) : undefined; this.need("]"); return { k: "arr", t, ...(x ? { x } : {}) }; }
    if (this.is("_")) { this.at += 1; return { k: "any" }; }
    this.lives();
    if (this.is("impl") || this.is("dyn") && !this.is("::", this.at + 1)) { const k = this.read.text[this.at++] as "impl"; if (!one) return { k, b: this.bounds() }; const b = this.only(); return { k, b }; }
    if (this.is("unsafe") || this.is("extern") || this.is("fn")) {
      this.eat("unsafe"); if (this.eat("extern") && this.read.kind[this.at] === 1) this.at += 1; this.need("fn");
      const p = this.list("(", ")", (): RType => { this.marks(); if (this.eat("...")) return { k: "any" }; if ((this.word() || this.is("_")) && this.is(":", this.at + 1)) this.at += 2; return this.type(); }), r = this.eat("->") ? this.type(true) : undefined;
      return { k: "fn", p, ...(r ? { r } : {}) };
    }
    if (this.is("$")) { this.at += 1; if (!this.is("crate")) throw new Unreadable(); }
    const p = this.path(false); if (this.is("!") && this.read.jump[this.at + 1] >= 0) return this.macroType(p);
    if (!one && this.is("+") && !this.is("=", this.at + 1)) { const more = this.attempt(() => { this.at += 1; const b = this.bounds(); return b.length || this.read.kind[this.at - 1] === 4 ? b : undefined; }); if (more) return { k: "dyn", b: [{ k: "path", p }, ...more] }; }
    return { k: "path", p };
  }); }
  /** The bounds after `impl` or `dyn` where `+` is unusual but allowed after `->`. */
  private only(): RType[] { return this.bounds(); }
  private generics(): RGeneric[] | undefined {
    if (!this.is("<")) return undefined; this.at += 1; const found: RGeneric[] = [];
    while (!this.is(">")) {
      this.marks();
      if (this.read.kind[this.at] === 4) { this.at += 1; if (this.eat(":")) while (this.read.kind[this.at] === 4 || this.is("+")) this.at += 1; }
      else if (this.eat("const")) { const n = this.name(); this.need(":"); const t = this.type(); if (this.eat("=")) this.argument(); found.push({ n, t }); }
      else { const n = this.name(), b = this.eat(":") ? this.bounds() : undefined, d = this.eat("=") ? this.type() : undefined; found.push({ n, ...(b?.length ? { b } : {}), ...(d ? { d } : {}) }); }
      if (!this.eat(",")) break;
    }
    this.need(">"); return found;
  }
  private where(): RWhere[] | undefined {
    if (!this.eat("where")) return undefined; const list: RWhere[] = [];
    while (!this.is("{") && !this.is(";") && !this.is("=") && this.at < this.end) {
      if (this.read.kind[this.at] === 4) { this.at += 1; this.need(":"); while (this.read.kind[this.at] === 4 || this.is("+")) this.at += 1; }
      else { this.lives(); const t = this.type(); this.need(":"); list.push({ t, b: this.bounds() }); }
      if (!this.eat(",")) break;
    }
    return list;
  }

  // Marks: `#[…]`

  /** Whether a condition such as `cfg(unix)` holds on an ordinary computer; `undefined` when that is not known. */
  private holds(at: number, to: number): boolean | undefined {
    const { text, jump } = this.read, name = text[at];
    if ((name === "all" || name === "any" || name === "not") && jump[at + 1] >= 0) {
      const parts: Array<boolean | undefined> = []; for (let from = at + 2; from < jump[at + 1];) { let end = from; while (end < jump[at + 1] && text[end] !== ",") end = jump[end] >= 0 ? jump[end] + 1 : end + 1; parts.push(this.holds(from, end)); from = end + 1; }
      if (name === "not") return parts[0] === undefined ? undefined : !parts[0];
      return name === "all" ? parts.includes(false) ? false : parts.includes(undefined) ? undefined : true : parts.includes(true) ? true : parts.includes(undefined) ? undefined : false;
    }
    if (at + 1 < to && text[at + 1] === "=") { const value = text[at + 2]; if (name === "feature") return true; if (name === "target_family") return value === '"unix"'; if (name === "target_os") return value === '"macos"' ? undefined : value === '"linux"' ? undefined : false; if (name === "target_arch") return /wasm|arm"|mips|riscv|s390/.test(value) ? false : undefined; if (name === "target_pointer_width") return value === '"64"'; return undefined; }
    return ON.has(name) ? true : OFF.has(name) ? false : undefined;
  }
  /** Marks of a whole file or block, `#![…]`. What follows without `!` belongs to the first item. */
  private inner(): void { while (this.is("#") && this.is("!", this.at + 1)) this.marks(true); }
  private marks(once?: true): RMark {
    const found: RMark = {}, { text, jump } = this.read;
    for (let first = true; this.is("#") && (first || !once); first = false) {
      this.at += 1; this.eat("!"); if (!this.is("[")) throw new Unreadable(); const open = this.at, end = jump[open]; let at = open + 1; if (text[at] === "unsafe" && text[at + 1] === "(") at += 2;
      if (text[at] === "cfg" && this.holds(at + 2, jump[at + 1]) === false) found.off = true;
      else if (text[at] === "derive" && jump[at + 1] >= 0) { this.at = at + 1; const list = this.attempt(() => this.list("(", ")", () => this.path(false))); if (list) (found.derive ??= []).push(...list); }
      else if (text[at] === "path" && text[at + 1] === "=") found.path = text[at + 2].replace(/^r?#*"|"#*$/g, "");
      else if (text[at] === "cfg_attr") { for (let i = at; i < end; i += 1) if (text[i] === "path" && text[i + 1] === "=" && this.holds(at + 2, i - 1) !== false) found.path = text[i + 2].replace(/^r?#*"|"#*$/g, ""); else if (text[i] === "derive" && jump[i + 1] >= 0) { this.at = i + 1; const list = this.attempt(() => this.list("(", ")", () => this.path(false))); if (list) (found.derive ??= []).push(...list); } }
      else if (text[at] === "macro_export" || text[at] === "macro_use") found.shared = true;
      this.at = end + 1;
    }
    return found;
  }

  // Patterns

  pattern(): RPattern { return this.deep(() => { this.eat("|"); const l = [this.one()]; while (this.is("|") && this.sign() === "|") { this.at += 1; l.push(this.one()); } return l.length > 1 ? { k: "or", l } : l[0]; }); }
  private one(): RPattern {
    const { kind } = this.read;
    if (this.is("_")) { this.at += 1; return { k: "any" }; }
    if (this.is("..") && !this.bound(this.at + 1)) { this.at += 1; return { k: "rest" }; }
    if (this.is("&")) { const two = this.sign() === "&&"; this.at += two ? 2 : 1; this.eat("mut"); const p: RPattern = { k: "ref", p: this.one() }; return two ? { k: "ref", p } : p; }
    if (this.is("(")) { const l = this.list("(", ")", () => this.pattern()); return l.length === 1 && l[0].k !== "rest" && !this.is(",", this.at - 2) ? l[0] : { k: "tup", l }; }
    if (this.is("[")) return { k: "arr", l: this.list("[", "]", () => this.pattern()) };
    if (this.is("box") && this.word(this.at + 1)) { this.at += 1; return this.one(); }
    if (this.is("const") && this.is("{", this.at + 1)) { this.at += 1; return { k: "lit", x: { k: "block", b: this.block() } }; }
    if (this.is("ref") || this.is("mut") || this.word() && !this.is("::", this.at + 1) && !this.is("(", this.at + 1) && !this.is("{", this.at + 1) && !this.is("!", this.at + 1) && !this.is("..=", this.at + 1) && !this.is("..", this.at + 1) && !this.is("...", this.at + 1) && !(this.is("<", this.at + 1))) {
      const ref = this.eat("ref"); this.eat("mut"); const n = this.name(), p = this.eat("@") ? this.one() : undefined; return { k: "bind", n, ...(ref ? { ref } : {}), ...(p ? { p } : {}) };
    }
    if (kind[this.at] === 0 && !KEYWORDS.has(this.read.text[this.at]) || this.is("::") || this.is("<")) {
      const p = this.path(true);
      if (this.is("!")) return { k: "mac", x: this.macro(p) };
      if (this.is("(")) return { k: "of", p, l: this.list("(", ")", () => this.pattern()) };
      if (this.is("{")) return { k: "rec", p, f: this.list("{", "}", (): [string, RPattern | undefined] => {
        this.marks(); if (this.eat("..")) return ["..", undefined]; if (kind[this.at] === 3) { const n = this.read.text[this.at]; this.at += 1; this.need(":"); return [n, this.pattern()]; }
        if (this.word() && this.is(":", this.at + 1)) { const n = this.name(); this.at += 1; return [n, this.pattern()]; }
        const own = this.one(); if (own.k !== "bind") throw new Unreadable(); return [own.n, undefined];
      }).filter(([n]) => n !== "..") };
      if (this.is("..=") || this.is("..") || this.is("...")) return this.range({ k: "path", p }); return { k: "path", p };
    }
    if (this.is("..=") || this.is("..")) return this.range(undefined);
    const x = this.edge(); return this.is("..=") || this.is("..") || this.is("...") ? this.range(x) : { k: "lit", x };
  }
  private bound(at: number): boolean { return at < this.end && (this.read.kind[at] === 3 || this.read.kind[at] === 5 || this.word(at) || this.is("-", at)); }
  private edge(): RExpr { const minus = this.eat("-"), { kind } = this.read; if ([1, 3, 5, 6].includes(kind[this.at]) || this.is("true") || this.is("false")) return this.literal(); if (minus || !this.word() && !this.is("::") && !this.is("<")) throw new Unreadable(); return { k: "path", p: this.path(true) }; }
  private range(x: RExpr | undefined): RPattern { this.at += 1; const y = this.bound(this.at) ? this.edge() : undefined; return { k: "lit", ...(x ? { x } : {}), ...(y ? { y } : {}) }; }

  // Expressions

  /** Inside brackets a struct can stand again, also after `if`. */
  private free<T>(run: () => T): T { const { bare } = this; this.bare = false; try { return run(); } finally { this.bare = bare; } }
  private strict<T>(run: () => T): T { const { bare } = this; this.bare = true; try { return run(); } finally { this.bare = bare; } }
  expr(): RExpr { return this.deep((): RExpr => {
    this.marks(); const l = this.spread(), o = this.read.kind[this.at] === 2 ? this.sign() : "";
    if (o === "=" || o.length > 1 && o.endsWith("=") && !["==", "!=", "<=", ">=", "..="].includes(o)) { this.skip(o); return { k: "set", o: o === "=" ? "" : o.slice(0, -1), l, x: this.expr() }; }
    return l;
  }); }
  private starts(): boolean { if (this.at >= this.end) return false; const { kind, text } = this.read; return kind[this.at] !== 2 ? !["as", "else", "in", "where"].includes(text[this.at]) : this.is("{") ? !this.bare : ["(", "[", "-", "!", "*", "&", "|", "<", "::", "#", ".."].includes(text[this.at]); }
  private spread(): RExpr {
    if (this.is("..") || this.is("..=")) { this.at += 1; const y = this.starts() ? this.binary(0) : undefined; return { k: "range", ...(y ? { y } : {}) }; }
    const x = this.binary(0); if (!this.is("..") && !this.is("..=")) return x;
    this.at += 1; const y = this.starts() ? this.binary(0) : undefined; return { k: "range", x, ...(y ? { y } : {}) };
  }
  private binary(level: number): RExpr {
    let x = this.unary();
    // One loop with a stack, so that a long sum does not go deep.
    const held: Array<{ x: RExpr; o: string; level: number }> = [];
    for (;;) {
      if (this.is("as")) { this.at += 1; x = { k: "as", x, t: this.type(true) }; continue; }
      const o = this.at < this.end && this.read.kind[this.at] === 2 ? this.sign() : "", own = LEVEL.get(o) ?? -1;
      while (held.length && (own < level || held.at(-1)!.level >= own)) { const last = held.pop()!; x = { k: "bin", o: last.o, x: last.x, y: x }; }
      if (own < level) return x;
      this.skip(o); held.push({ x, o, level: own }); x = this.unary();
    }
  }
  private unary(): RExpr {
    const signs: string[] = [];
    for (;;) {
      if (this.is("-") || this.is("!") || this.is("*")) signs.push(this.read.text[this.at++]);
      else if (this.is("&")) { this.at += 1; if (this.is("raw") && (this.is("const", this.at + 1) || this.is("mut", this.at + 1))) this.at += 2; else if (this.eat("mut")) { signs.push("&mut"); continue; } signs.push("&"); }
      else break;
      if (signs.length > 2000) throw new Unreadable();
    }
    let x = this.after(this.primary()); while (signs.length) x = { k: "un", o: signs.pop()!, x }; return x;
  }
  private args(): RExpr[] { return this.free(() => this.list("(", ")", () => this.expr())); }
  private after(x: RExpr): RExpr {
    for (;;) {
      if (this.at >= this.end) return x;
      if (this.is("?")) { this.at += 1; x = { k: "try", x }; }
      else if (this.is("(")) x = { k: "call", x, a: this.args() };
      else if (this.is("[")) { this.at += 1; const i = this.free(() => this.expr()); this.need("]"); x = { k: "idx", x, i }; }
      else if (this.is(".")) {
        this.at += 1;
        if (this.eat("await")) { x = { k: "wait", x }; continue; }
        if (this.read.kind[this.at] === 3) { x = { k: "field", x, n: this.read.text[this.at++] }; continue; }
        const n = this.is("match") ? (this.at += 1, "match") : this.name();
        if (this.is("::")) { this.at += 1; const { a } = this.angle(); x = { k: "meth", x, n, ...(a ? { g: a } : {}), a: this.args() }; }
        else if (this.is("(")) x = { k: "meth", x, n, a: this.args() }; else x = { k: "field", x, n };
      } else return x;
    }
  }
  private literal(): RExpr {
    const text = this.read.text[this.at], kind = this.read.kind[this.at]; this.at += 1;
    if (kind === 1) return { k: "lit", n: "str" }; if (kind === 6) return { k: "lit", n: "bytes" }; if (kind === 5) return { k: "lit", n: "char" }; if (kind === 0) return { k: "lit", n: "bool" }; if (text === "''") return { k: "lit", n: "u8" };
    const suffix = /(?:[iu](?:8|16|32|64|128|size)|f(?:16|32|64|128))$/.exec(/^0x/.test(text) ? text.replace(/f\d+$/, "") : text)?.[0]; return { k: "lit", n: suffix ?? (!/^0[xob]/.test(text) && /[.eE]/.test(text) ? "float" : "int") };
  }
  private closure(later: boolean): RExpr {
    this.eat("static"); this.eat("move"); const p: Array<{ p: RPattern; t?: RType }> = [];
    if (this.sign() === "||") this.at += 2;
    else { this.need("|"); while (!this.is("|")) { this.marks(); const one = this.one(), t = this.eat(":") ? this.type() : undefined; p.push({ p: one, ...(t ? { t } : {}) }); if (!this.eat(",")) break; } this.need("|"); }
    const r = this.eat("->") ? this.type(true) : undefined, x: RExpr = r ? { k: "block", b: this.free(() => this.block()) } : this.expr();
    return { k: "fn", p, ...(r ? { r } : {}), x, ...(later ? { later: true as const } : {}) };
  }
  private condition(): RExpr { return this.strict(() => this.expr()); }
  private branch(): RExpr {
    this.need("if"); const c = this.condition(), t: RExpr = { k: "block", b: this.free(() => this.block()) };
    const e: RExpr | undefined = this.eat("else") ? this.is("if") ? this.deep(() => this.branch()) : { k: "block", b: this.free(() => this.block()) } : undefined; return { k: "if", c, t, ...(e ? { e } : {}) };
  }
  private primary(): RExpr {
    if (this.at >= this.end) throw new Unreadable();
    const { text, kind } = this.read, word = kind[this.at] === 0 ? text[this.at] : "";
    if ([1, 3, 5, 6].includes(kind[this.at]) || word === "true" || word === "false") return this.literal();
    if (kind[this.at] === 4) { if (!this.is(":", this.at + 1)) throw new Unreadable(); this.at += 2; return this.primary(); }
    if (this.is("(")) { const l = this.args(); return l.length === 1 && !this.is(",", this.at - 2) ? l[0] : { k: "tup", l }; }
    if (this.is("[")) return this.free((): RExpr => { this.at += 1; if (this.eat("]")) return { k: "arr", l: [] }; const x = this.expr(); if (this.eat(";")) { const c = this.expr(); this.need("]"); return { k: "rep", x, c }; } const l = [x]; while (this.eat(",") && !this.is("]")) l.push(this.expr()); this.need("]"); return { k: "arr", l }; });
    if (this.is("{")) return { k: "block", b: this.free(() => this.block()) };
    if (this.is("|")) return this.closure(false);
    switch (word) {
      case "if": return this.branch();
      case "let": { this.at += 1; const p = this.pattern(); this.need("="); return { k: "let", p, x: this.strict(() => this.binary(2)) }; }
      case "match": {
        this.at += 1; const x = this.condition(); this.need("{"); this.marks(); const a: RArm[] = [];
        this.free(() => { while (!this.is("}")) { this.marks(); const p = this.pattern(), g = this.eat("if") ? this.expr() : undefined; this.need("=>"); this.marks(); const own = this.is("{"), one = own ? this.statement() : this.expr(); a.push({ p, ...(g ? { g } : {}), x: one }); if (!this.eat(",") && !this.is("}") && !own) throw new Unreadable(); } }); this.need("}"); return { k: "match", x, a };
      }
      case "loop": this.at += 1; return { k: "loop", b: this.free(() => this.block()) };
      case "while": { this.at += 1; const c = this.condition(); return { k: "while", c, b: this.free(() => this.block()) }; }
      case "for": { if (this.is("<", this.at + 1)) { this.lives(); return this.closure(false); } this.at += 1; const p = this.pattern(); this.need("in"); const x = this.condition(); return { k: "for", p, x, b: this.free(() => this.block()) }; }
      case "unsafe": case "const": if (this.is("{", this.at + 1)) { this.at += 1; return { k: "block", b: this.free(() => this.block()) }; } if (word === "const") { this.at += 1; return this.closure(false); } throw new Unreadable();
      case "async": { this.at += 1; const move = this.is("move"); if (this.is("{", this.at + (move ? 1 : 0))) { if (move) this.at += 1; return { k: "block", b: this.free(() => this.block()), later: true }; } return this.closure(true); }
      case "move": case "static": return this.closure(false);
      case "return": case "break": { this.at += 1; if (word === "break" && kind[this.at] === 4) this.at += 1; const x = this.starts() ? this.expr() : undefined; return { k: word === "return" ? "ret" : "break", ...(x ? { x } : {}) }; }
      case "continue": this.at += 1; if (this.at < this.end && kind[this.at] === 4) this.at += 1; return { k: "next" };
      case "_": this.at += 1; return { k: "tup", l: [] };
    }
    if (this.is("$") && this.is("crate", this.at + 1) || word && !KEYWORDS.has(word) || this.is("::") || this.is("<")) {
      if (word === "builtin" && this.is("#", this.at + 1)) throw new Unreadable();
      const p = this.path(true);
      if (this.is("!") && this.at + 1 < this.end && this.read.jump[this.at + 1] >= 0) return this.macro(p);
      if (this.is("{") && !this.bare) { const made = this.record(p); if (made) return made; }
      return { k: "path", p };
    }
    throw new Unreadable();
  }
  private record(p: RPath): RExpr | undefined {
    let x: RExpr | undefined;
    return this.free(() => {
      this.need("{"); const f: Array<[string, RExpr | undefined]> = [];
      while (!this.is("}")) {
        this.marks(); if (this.eat("..")) { if (!this.is("}")) x = this.expr(); break; }
        const n = this.read.kind[this.at] === 3 ? this.read.text[this.at++] : this.name(); f.push([n, this.eat(":") ? this.expr() : undefined]); if (!this.eat(",")) break;
      }
      this.need("}"); return { k: "make", p, f, ...(x ? { x } : {}) };
    });
  }

  // Macros

  /** Runs on the tokens between two brackets only, and has to use them all. */
  private within<T>(from: number, to: number, run: () => T): T | undefined {
    const { at, end } = this; this.at = from; this.end = to;
    const found = this.attempt(() => { const value = this.free(run); return this.at === to ? value : undefined; }); this.at = at; this.end = end; return found;
  }
  private macros = 0;
  private inside(p: RPath): RMacro { this.macros += 1; try { return this.content(p); } finally { this.macros -= 1; } }
  private content(p: RPath): RMacro {
    const open = this.at, to = this.read.jump[open], from = open + 1, name = p.s.at(-1)!.n; if (to < 0) throw new Unreadable(); this.at = to + 1;
    const { text, kind } = this.read;
    if (name === "matches" || name.endsWith("assert_matches")) { const m = this.within(from, to, () => { const x = this.expr(); this.need(","); const p = this.pattern(), g = this.eat("if") ? this.expr() : undefined; if (this.eat(",")) while (this.at < this.end) { this.expr(); if (!this.eat(",")) break; } return { p, ...(g ? { g } : {}), x }; }); if (m) return { p, m }; }
    if (name === "cfg_if") { const d: RItem[] = []; let good = true; for (let at = from; at < to; at += 1) if (this.read.jump[at] >= 0) { if (text[at] === "{") { const found = this.within(at + 1, this.read.jump[at], () => this.items()); if (found) d.push(...found); else good = false; } at = this.read.jump[at]; } if (good) return { p, d }; }
    if (from === to) return { p, x: [] }; if (this.macros > MAX_MACROS) return { p, names: [] };
    const x = this.within(from, to, () => { const list: RExpr[] = []; while (this.at < this.end) { if (this.word() && this.is("=", this.at + 1)) this.at += 2; list.push(this.expr()); if (!this.eat(",") && !this.eat(";")) break; } return list; });
    if (x) {
      // `"{name}"` names a value too.
      for (let at = from; at < to; at += 1) if (kind[at] === 1) for (const [, one] of text[at].matchAll(/(?<!\{)(?:\{\{)*\{([\p{ID_Start}_][\p{ID_Continue}]*)(?::[^{}]*)?\}/gu)) x.push({ k: "path", p: { s: [{ n: one }] } });
      return { p, x };
    }
    const d = this.within(from, to, () => this.items()); if (d) return { p, d };
    const b = this.within(from, to, () => this.lines()); if (b) return { p, b };
    const names: RPath[] = [];
    for (let at = from; at < to && names.length < 500; at += 1) if (kind[at] === 0 && !KEYWORDS.has(text[at]) && !(text[at - 1] === "." && kind[at - 1] === 2) && text[at - 1] !== "$") { const s = [{ n: plain(text[at]) }]; while (text[at + 1] === "::" && at + 2 < to && kind[at + 2] === 0) { at += 2; s.push({ n: plain(text[at]) }); } names.push({ s }); }
    return { p, names };
  }
  private macro(p: RPath): RExpr { this.need("!"); return { k: "mac", m: this.inside(p) }; }

  // Statements

  block(): RBlock { return this.deep(() => { this.need("{"); this.inner(); const b = this.lines(); this.need("}"); return b; }); }
  private lines(): RBlock {
    const s: RStatement[] = []; let x: RExpr | undefined;
    while (this.at < this.end && !this.is("}")) {
      if (this.eat(";")) continue; const from = this.at, m = this.marks();
      if (this.is("let")) { this.at += 1; const p = this.pattern(), t = this.eat(":") ? this.type() : undefined, value = this.eat("=") ? this.expr() : undefined, e = this.eat("else") ? this.block() : undefined; this.need(";"); s.push({ k: "let", p, ...(t ? { t } : {}), ...(value ? { x: value } : {}), ...(e ? { e } : {}) }); continue; }
      const d = this.item(m, from, true); if (d) { s.push({ k: "item", d }); continue; }
      const one = this.statement(); if (this.eat(";")) { s.push({ k: "x", x: one }); continue; }
      if (this.at >= this.end || this.is("}")) { x = one; break; }
      if (!this.blocky(one)) throw new Unreadable(); s.push({ k: "x", x: one });
    }
    return { s, ...(x ? { x } : {}) };
  }
  private blocky(x: RExpr): boolean { return x.k === "block" || x.k === "if" || x.k === "match" || x.k === "loop" || x.k === "while" || x.k === "for" || x.k === "mac"; }
  /** An expression where a block ends the line: `if a { } *b = 1` are two. */
  private statement(): RExpr {
    const { text, kind } = this.read; let start = this.at; if (kind[start] === 4 && this.is(":", start + 1)) start += 2;
    const word = kind[start] === 0 ? text[start] : "";
    if (this.is("{", start) || ["if", "match", "loop", "while"].includes(word) || word === "for" && !this.is("<", start + 1) || (word === "unsafe" || word === "const") && this.is("{", start + 1)) {
      const x = this.primary(); if (!this.is(".") && !this.is("?")) return x; return this.rest(this.after(x));
    }
    const mark = this.at, x = this.expr();
    if (x.k === "mac" && text[this.at - 1] === "}") return x; void mark;
    return x;
  }
  /** Goes on after something that was read already: `match x { }.a() + 1`. */
  private rest(x: RExpr): RExpr {
    for (;;) {
      if (this.is("as")) { this.at += 1; x = { k: "as", x, t: this.type(true) }; continue; }
      const o = this.at < this.end && this.read.kind[this.at] === 2 ? this.sign() : "", level = LEVEL.get(o);
      if (level !== undefined) { this.skip(o); x = { k: "bin", o, x, y: this.binary(level + 1) }; continue; }
      if (o === "=" || o.length > 1 && o.endsWith("=") && o !== "..=") { this.skip(o); return { k: "set", o: o === "=" ? "" : o.slice(0, -1), l: x, x: this.expr() }; }
      if (o === ".." || o === "..=") { this.at += 1; const y = this.starts() ? this.binary(0) : undefined; return { k: "range", x, ...(y ? { y } : {}) }; }
      return x;
    }
  }

  // Declarations

  private keep<const T extends RItem | RVariant | RField>(d: T, from: number, name: number): T { this.spans.set(d, { from, to: this.at, name }); return d; }
  private shown(): boolean {
    if (this.is("crate") && !this.is("::", this.at + 1)) { this.at += 1; return true; }
    if (!this.eat("pub")) return false; if (this.is("(") && (this.is("crate", this.at + 1) || this.is("self", this.at + 1) || this.is("super", this.at + 1) || this.is("in", this.at + 1))) this.at = this.read.jump[this.at] + 1; return true;
  }
  private fields(): RField[] { return this.list("{", "}", () => { const from = this.at, m = this.marks(); this.shown(); this.eat("unsafe"); const name = this.at, n = this.name(); this.need(":"); const t = this.type(); if (this.eat("=")) this.expr(); return this.keep({ k: "part", n, t, ...(m.off ? { m } : {}) }, from, name); }); }
  private pair(): RField[] { let at = 0; return this.list("(", ")", () => { this.marks(); this.shown(); return { k: "part" as const, n: String(at++), t: this.type() }; }); }
  private tree(l: RUse["l"], before: string[], top?: true): void { this.deep(() => {
    const p = [...before]; if (!before.length && this.eat("::")) top = true; const more = top ? { top } : {};
    for (;;) {
      if (this.is("{")) { this.list("{", "}", () => this.tree(l, p, top)); return; }
      if (this.eat("*")) { l.push({ p, all: true, ...more }); return; }
      if (this.is("$")) this.at += 1; p.push(this.name());
      if (this.eat("::")) continue; const as = this.eat("as") ? this.is("_") ? (this.at += 1, "_") : this.name() : undefined; l.push({ p, ...(as ? { as } : {}), ...more }); return;
    }
  }); }
  /** What a type is called on the map: `Vec<T>` is `Vec`, `&mut T` is `T`. */
  private called(from: number, to: number): string {
    const { text, kind } = this.read; let at = from;
    while (at < to && (text[at] === "&" || text[at] === "*" || text[at] === "mut" || text[at] === "const" || text[at] === "dyn" || kind[at] === 4 || text[at] === "::")) at += 1;
    if (kind[at] === 0) { let n = text[at]; while (text[at + 1] === "::" && at + 2 < to && kind[at + 2] === 0) { at += 2; n = text[at]; } return plain(n); }
    return text.slice(at, to).filter((_, index) => kind[at + index] !== 4).join("").replaceAll(".", "") || "?";
  }
  private fun(more: Marked, later: boolean): RFun {
    this.need("fn"); const n = this.name(), g = this.generics(); let self: RFun["self"]; this.need("("); const p: RFun["p"] = [];
    while (!this.is(")")) {
      this.marks(); const at = this.at;
      if (this.is("&")) { this.at += 1; if (this.read.kind[this.at] === 4) this.at += 1; const m = this.eat("mut"); if (this.is("self") && !this.is(":", this.at + 1)) { this.at += 1; self = m ? "mut" : "ref"; if (!this.eat(",")) break; continue; } this.at = at; }
      else if (this.is("self") || this.is("mut") && this.is("self", this.at + 1)) { this.eat("mut"); this.at += 1; self = this.eat(":") ? this.type() : "own"; if (!this.eat(",")) break; continue; }
      if (this.eat("...")) break;
      // Before 2018 a trait could leave out the name.
      const named = this.attempt(() => { const one = this.one(); if (!this.eat(":")) return undefined; if (this.eat("...")) return { p: one, t: { k: "any" } as RType }; return { p: one, t: this.type() }; }); p.push(named ?? { p: { k: "any" }, t: this.type() });
      if (!this.eat(",")) break;
    }
    this.need(")"); const r = this.eat("->") ? this.type() : undefined, w = this.where();
    const d: RFun = { k: "fun", n, ...(g?.length ? { g } : {}), ...(w?.length ? { w } : {}), ...(self ? { self } : {}), p, ...(r ? { r } : {}), ...(later ? { later: true as const } : {}), ...more };
    if (this.is("{")) d.b = this.block(); else this.need(";"); return d;
  }
  private members(): RMember[] {
    const list: RMember[] = []; this.need("{"); this.inner();
    while (!this.is("}")) { if (this.eat(";")) continue; const from = this.at, m = this.marks(), d = this.item(m, from, false); if (!d || d.k !== "fun" && d.k !== "const" && d.k !== "type" && d.k !== "mac") throw new Unreadable(); list.push(d); }
    this.need("}"); return list;
  }
  items(): RItem[] { const list: RItem[] = []; while (this.at < this.end && !this.is("}")) { if (this.eat(";")) continue; const from = this.at, m = this.marks(); if (this.at >= this.end) break; const d = this.item(m, from, false); if (!d) throw new Unreadable(); if (Array.isArray(d)) list.push(...d); else list.push(d); } return list; }
  /** `code`: between statements, where `name!(…)` and `const { }` are expressions. */
  private item(m: RMark, from: number, code: boolean): RItem | undefined {
    const start = this.at, { text, kind } = this.read, more: Marked = Object.keys(m).length ? { m } : {}, back = (): undefined => { this.at = start; return undefined; };
    if (kind[start] !== 0 && !this.is("::") && !this.is("$")) return back();
    const pub = this.shown(); if (this.is("default") && kind[this.at + 1] === 0 && !this.is("!", this.at + 1)) this.at += 1;
    let later = false; const first = this.at;
    while (kind[this.at] === 0 && ["const", "async", "unsafe", "safe", "extern", "gen"].includes(text[this.at])) {
      let ahead = this.at + 1; if (text[this.at] === "extern" && kind[ahead] === 1) ahead += 1;
      if (kind[ahead] !== 0 || !["fn", "const", "async", "unsafe", "safe", "extern", "gen", "trait", "impl", "auto", "static", "mod"].includes(text[ahead])) break;
      if (text[this.at] === "async") later = true; this.at = ahead;
    }
    const word = kind[this.at] === 0 ? text[this.at] : ""; const name = this.at + 1;
    switch (word) {
      case "fn": return this.keep(this.fun(more, later), from, name);
      case "struct": case "union": {
        if (!this.word(name) || word === "union" && !(this.is("{", name + 1) || this.is("<", name + 1) || this.is("where", name + 1))) return back(); this.at += 1; const n = this.name(), g = this.generics(); let w = this.where(), f: RField[] = [], form: RStruct["form"] = "unit";
        if (this.is("{")) { f = this.fields(); form = "record"; } else { if (this.is("(")) { f = this.pair(); form = "tuple"; w ??= this.where(); } this.need(";"); }
        return this.keep({ k: "struct", n, ...(g?.length ? { g } : {}), ...(w?.length ? { w } : {}), f, form, ...more }, from, name);
      }
      case "enum": {
        this.at += 1; const n = this.name(), g = this.generics(), w = this.where();
        const v = this.list("{", "}", () => { const at = this.at, own = this.marks(); this.shown(); const place = this.at, one: RVariant = { k: "variant", n: this.name(), f: [], form: "unit", ...(own.off ? { m: own } : {}) }; if (this.is("{")) { one.f = this.fields(); one.form = "record"; } else if (this.is("(")) { one.f = this.pair(); one.form = "tuple"; } if (this.eat("=")) one.x = this.expr(); return this.keep(one, at, place); });
        return this.keep({ k: "enum", n, ...(g?.length ? { g } : {}), ...(w?.length ? { w } : {}), v, ...more }, from, name);
      }
      case "auto": case "trait": {
        if (word === "auto") { if (!this.is("trait", name)) return back(); this.at += 1; } this.at += 1; const place = this.at, n = this.name(), g = this.generics(), up = this.eat(":") ? this.bounds() : undefined;
        if (this.eat("=")) { const b = this.bounds(), w = this.where(); this.need(";"); return this.keep({ k: "trait", n, ...(g?.length ? { g } : {}), ...(w?.length ? { w } : {}), up: b, d: [], ...more }, from, place); }
        const w = this.where(); return this.keep({ k: "trait", n, ...(g?.length ? { g } : {}), ...(w?.length ? { w } : {}), ...(up?.length ? { up } : {}), d: this.members(), ...more }, from, place);
      }
      case "impl": {
        this.at += 1; const g = this.is("<") && !this.is("<", this.at + 1) ? this.generics() : undefined; this.eat("const"); const not = this.is("!") && !this.is("{", this.at + 1) && this.eat("!"); let place = this.at, t = this.type(true), end = this.at, as: RPath | undefined;
        if (this.eat("for")) { if (t.k !== "path") throw new Unreadable(); as = t.p; place = this.at; t = this.type(); end = this.at; }
        const n = this.called(place, end), w = this.where(); return this.keep({ k: "impl", n, ...(g?.length ? { g } : {}), ...(w?.length ? { w } : {}), t, ...(as ? { as } : {}), ...(not ? { not: true as const } : {}), d: this.members(), ...more }, from, place);
      }
      case "const": case "static": {
        if (code && (this.is("{", name) || this.is("|", name) || this.is("move", name) || this.is("async", name))) return back(); this.at += 1; this.eat("mut"); const lazy = this.eat("ref"), place = this.at; let n = "_"; if (this.is("_")) this.at += 1; else n = this.name(); this.generics();
        const t = this.eat(":") ? this.type() : undefined; let x = this.eat("=") ? this.expr() : undefined; this.where(); if (!x && this.eat("=")) x = this.expr(); if (this.at < this.end) this.need(";"); return this.keep({ k: "const", n, ...(t ? { t } : {}), ...(x ? { x } : {}), ...(lazy ? { lazy: true as const } : {}), ...more }, from, place);
      }
      case "type": { this.at += 1; const n = this.name(), g = this.generics(), b = this.eat(":") ? this.bounds() : undefined; let w = this.where(); const t = this.eat("=") ? this.type() : undefined; w ??= this.where(); this.need(";"); return this.keep({ k: "type", n, ...(g?.length ? { g } : {}), ...(w?.length ? { w } : {}), ...(b?.length ? { b } : {}), ...(t ? { t } : {}), ...more }, from, name); }
      case "mod": { this.at += 1; const n = this.name(); if (this.eat(";")) return this.keep({ k: "mod", n, ...more }, from, name); this.need("{"); this.inner(); const d = this.free(() => this.items()); this.need("}"); return this.keep({ k: "mod", n, d, ...more }, from, name); }
      case "use": { this.at += 1; const l: RUse["l"] = []; this.tree(l, []); this.need(";"); return { k: "use", l, ...(pub ? { pub } : {}), ...more }; }
      case "extern": {
        this.at += 1; if (this.eat("crate")) { const n = this.is("self") ? (this.at += 1, "crate") : this.name(), as = this.eat("as") ? this.is("_") ? (this.at += 1, "_") : this.name() : undefined; this.need(";"); return { k: "use", l: [{ p: [n], top: true, ...(as ? { as } : n === "crate" ? { as: n } : {}) }], ...(pub ? { pub } : {}), ...more }; }
        if (kind[this.at] === 1) this.at += 1; this.need("{"); this.inner(); const d = this.items(); this.need("}"); return { k: "mac", x: { p: { s: [{ n: "extern" }] }, d }, ...more };
      }
      case "unsafe": if (this.is("extern", name)) { this.at += 1; return this.item(m, from, code); } return back();
      case "macro_rules": { if (!this.is("!", name) || kind[name + 1] !== 0) break; this.at += 2; const place = this.at, n = plain(text[this.at++]); if (this.read.jump[this.at] < 0) throw new Unreadable(); const round = !this.is("{"); this.at = this.read.jump[this.at] + 1; if (round) this.eat(";"); return this.keep({ k: "rules", n, ...more }, from, place); }
      case "macro": { if (!this.word(name)) break; this.at += 1; const place = this.at, n = this.name(); while (this.read.jump[this.at] >= 0) this.at = this.read.jump[this.at] + 1; return this.keep({ k: "rules", n, ...more, m: { ...m, shared: true as const } }, from, place); }
    }
    if (pub || this.at !== first) return back();
    if (!code && (this.word() || this.is("::") || this.is("$"))) { const p = this.path(true); if (!this.eat("!")) return back(); if (this.word()) this.at += 1; const round = !this.is("{"), x = this.inside(p); if (round) this.need(";"); return this.keep({ k: "mac", x, ...more }, from, start); }
    return back();
  }
  file(): RItem[] { this.inner(); const list = this.items(); if (this.at < this.size) throw new Unreadable(); return list; }
}

export function readRustFile(content: string): { items: RItem[]; reader: { read: { text: string[]; line: number[] }; spans: Map<object, Span> } } | undefined {
  if (content.length > MAX_SIZE) return undefined;
  try { const reader = new Reader(tokens(content)); return { items: reader.file(), reader }; }
  catch (error) { if (error instanceof Unreadable) return undefined; throw error; }
}
/** What other files can see of this one. The inside of a function is its own affair, and the type of a constant is written down. */
const seen = function (this: unknown, key: string, value: unknown): unknown { const d = this as { k?: string }; return d.k === "fun" && key === "b" || d.k === "const" && key === "x" ? undefined : value; };
export function readRustFlow(content: string): Flow | undefined {
  const found = readRustFile(content); if (!found) return undefined;
  const { items, reader } = found, parts = new Map<string, { name: string; line: number; spans: Array<[number, number]>; chains: Map<string, RWork> }>();
  const facts: RustFacts = { language: "rust", items, chains: new Map(), shape: digest(JSON.stringify(items, seen)) };
  const define = (name: string, one: object, work: RWork) => {
    const span = reader.spans.get(one); if (!span) return; let part = parts.get(name);
    if (!part) parts.set(name, part = { name, line: reader.read.line[span.name] ?? 1, spans: [], chains: new Map() });
    part.spans.push([span.from, span.to]); part.chains.set(String(part.chains.size), work);
  };
  const each = (list: RItem[], at: RMod[]): void => { for (const d of list) {
    if (d.k === "use" || d.k === "const" && d.n === "_") continue;
    if (d.k === "mod") { if (d.d) each(d.d, [...at, d]); continue; }
    if (d.k === "mac") { if (d.x.d) each(d.x.d, at); continue; }
    define(d.n, d, { d, at });
    if (d.k === "struct" && d.form === "record") for (const one of d.f) define(`${d.n}.${one.n}`, one, { in: d, d: one, at });
    if (d.k === "enum") for (const one of d.v) define(`${d.n}.${one.n}`, one, { d: one, at });
    if (d.k === "impl" || d.k === "trait") for (const one of d.d) if (one.k !== "mac") define(`${d.n}.${one.n}`, one, { in: d, d: one, at }); else for (const own of one.x.d ?? []) if (own.k === "fun" || own.k === "const" || own.k === "type") define(`${d.n}.${own.n}`, own, { in: d, d: own, at });
  } };
  each(items, []);
  return flowFrom(parts, reader.read.text, facts);
}
