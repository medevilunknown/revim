// Which part of a Go package uses which other one. Parses declarations, statements and scopes, and keeps every expression with its types. Nothing is executed.
import { flowFrom, type Part } from "./classes.js";
import { digest } from "./facts.js";
import type { Flow } from "./uses.js";

/** A type as written. */
export type GoType =
  | { k: "n"; n: string; /** The package before the dot. */ p?: string; a?: GoType[] }
  | { k: "ptr" | "list" | "chan"; e: GoType } | { k: "map"; key: GoType; e: GoType }
  | { k: "func"; p: GoType[]; r: GoType[]; many?: true }
  | { k: "struct"; f: Array<{ n: string; t: GoType; e?: true }>; /** The definition it stands in. A field of a type at the top is a part of its own. */ at: string; top?: true }
  | { k: "face"; m: Array<{ n: string; t: GoType }>; e: GoType[]; at: string; top?: true }
  | { k: "union"; l: GoType[] }
  /** A type parameter: what it must fulfil, or, for a method, which parameter of its type it is. */
  | { k: "param"; n: string; c?: GoType; of?: string; i?: number }
  /** A type declared inside a function. */
  | { k: "local"; n: string; u?: GoType };
/** An expression. `loc` is a name of the function itself, with the expression that gave it its type. */
export type GoExpr =
  | { k: "id"; n: string } | { k: "loc"; x: GoExpr | null } | { k: "basic"; n: string }
  | { k: "sel"; x: GoExpr; n: string } | { k: "call"; f: GoExpr; a: GoExpr[] } | { k: "idx"; x: GoExpr; i: GoExpr[] }
  | { k: "star" | "addr" | "recv" | "same" | "of"; x: GoExpr } | { k: "bin"; l: GoExpr[]; bool?: true }
  | { k: "type" | "typed"; t: GoType } | { k: "as"; x: GoExpr; t: GoType }
  | { k: "lit"; t?: GoExpr; el: Array<{ key?: GoExpr; n?: string; v: GoExpr }> }
  | { k: "res"; x: GoExpr; i: number } | { k: "each"; x: GoExpr; i: number };
export interface GoDecl { k: "func" | "type" | "var" | "const"; t?: GoType; x?: GoExpr; i?: number; tp?: Array<{ n: string; c: GoType }>; alias?: true }
export interface GoMethod { of: string; n: string; /** What the type parameters of the type are called here. */ rp?: string[]; t: GoType }
export interface GoFacts { language: "go"; package: string; /** The systems this file is built for, one bit each. */ systems: number; imports: Array<{ path: string; line: number; n?: string }>; decls: Map<string, GoDecl>; methods: GoMethod[]; chains: Map<string, GoExpr[]>; shape: string }

const UNIX = new Set(["linux", "darwin", "freebsd", "openbsd", "netbsd", "dragonfly", "solaris", "aix", "android", "ios", "illumos", "hurd"]);
const SYSTEMS = [["linux", "amd64"], ["darwin", "arm64"], ["windows", "amd64"], ["linux", "arm64"], ["freebsd", "amd64"], ["openbsd", "amd64"], ["netbsd", "amd64"], ["solaris", "amd64"], ["aix", "ppc64"], ["android", "arm64"], ["js", "wasm"], ["plan9", "amd64"], ["linux", "386"], ["wasip1", "wasm"], ["linux", "arm"], ["windows", "arm64"]];
const OS = new Set([...UNIX, "windows", "js", "plan9", "wasip1", "nacl", "zos"]), ARCH = new Set("386 amd64 arm arm64 loong64 mips mipsle mips64 mips64le ppc64 ppc64le riscv64 s390x wasm sparc64".split(" "));
/** For which systems a file is built, from its name and its `//go:build` line. */
export function goSystems(file: string, content: string): number {
  const words = file.slice(file.lastIndexOf("/") + 1).replace(/\.go$/, "").replace(/_test$/, "").split("_").slice(1), last = words.at(-1) ?? "", before = words.at(-2) ?? "";
  const arch = ARCH.has(last) ? last : undefined, os = arch ? OS.has(before) ? before : undefined : OS.has(last) ? last : undefined;
  const line = /^\/\/go:build[ \t]+([^\n]+)/m.exec(content.slice(0, Math.max(0, content.search(/^package\s/m))))?.[1];
  const parts = line && line.length < 1000 ? line.match(/&&|\|\||[!()]|[\w.]+/g) : undefined;
  let mask = 0;
  SYSTEMS.forEach(([system, machine], bit) => {
    const on = (tag: string) => tag === system || tag === machine || tag === "gc" || tag === "unix" && UNIX.has(system) || tag === "linux" && system === "android" || /^go1\.\d+$/.test(tag);
    let at = 0;
    const one = (): boolean => { const word = parts![at++]; if (word === "!") return !one(); if (word === "(") { const value = any(); at += 1; return value; } return word !== undefined && on(word); };
    const all = (): boolean => { let value = one(); while (parts![at] === "&&") { at += 1; value = one() && value; } return value; };
    const any = (): boolean => { let value = all(); while (parts![at] === "||") { at += 1; value = all() || value; } return value; };
    if ((!os || on(os)) && (!arch || on(arch)) && (!parts || any())) mask |= 1 << bit;
  });
  return mask;
}

type Kind = 0 | 1 | 2; // name, literal, operator
interface Tokens { text: string[]; kind: Kind[]; line: number[]; jump: number[] }
const WORD = /[\p{L}_][\p{L}\p{Nd}_]*/uy, NUMBER = /\.?\d(?:[\w.]|(?<=[eEpP])[+-])*/y, STRING = /"(?:[^"\\\n]|\\.)*"/y, RAW = /`[^`]*`/y, RUNE = /'(?:[^'\\\n]|\\.[^'\n]*)'/uy;
const OPERATOR = /<<=|>>=|&\^=|\.\.\.|&&|\|\||<-|\+\+|--|==|!=|<=|>=|:=|[+\-*/%&|^]=|<<|>>|&\^|[^\s]/uy;
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
/** Undefined when a bracket, a text or a comment does not close. A line that ends a statement gets its `;`. */
export function goTokens(content: string): Tokens | undefined {
  const text: string[] = [], kind: Kind[] = [], lines: number[] = [], jump: number[] = [], open: number[] = [];
  let at = 0, line = 1;
  const take = (rule: RegExp) => { rule.lastIndex = at; return rule.exec(content)?.[0]; };
  const end = () => { const last = text.length - 1; if (last >= 0 && (kind[last] === 1 || kind[last] === 0 && (!KEYWORDS.has(text[last]) || /^(?:break|continue|fallthrough|return)$/.test(text[last])) || kind[last] === 2 && /^(?:\+\+|--|[)\]}])$/.test(text[last]))) { text.push(";"); kind.push(2); lines.push(line); } };
  while (at < content.length) {
    const char = content[at];
    if (char === "\n") { end(); line += 1; at += 1; continue; }
    if (/\s|\ufeff/.test(char)) { at += 1; continue; }
    if (char === "/" && content[at + 1] === "/") { const stop = content.indexOf("\n", at); at = stop < 0 ? content.length : stop; continue; }
    if (char === "/" && content[at + 1] === "*") { const stop = content.indexOf("*/", at + 2); if (stop < 0) return undefined; if (content.slice(at, stop).includes("\n")) end(); for (let next = at; (next = content.indexOf("\n", next)) >= 0 && next < stop; next += 1) line += 1; at = stop + 2; continue; }
    if (char === '"' || char === "'" || char === "`") {
      const found = take(char === '"' ? STRING : char === "'" ? RUNE : RAW);
      if (!found) return undefined;
      text.push(found); kind.push(1); lines.push(line); at += found.length;
      if (char === "`") for (let next = 0; (next = found.indexOf("\n", next)) >= 0; next += 1) line += 1;
      continue;
    }
    const word = take(WORD);
    if (word) { text.push(word); kind.push(0); lines.push(line); at += word.length; continue; }
    const number = /[\d.]/.test(char) ? take(NUMBER) : undefined;
    if (number) { text.push(number); kind.push(1); lines.push(line); at += number.length; continue; }
    const sign = take(OPERATOR)!;
    if (sign === "(" || sign === "[" || sign === "{") open.push(text.length);
    else if (sign in PAIRS) {
      // The `;` before a closing bracket says nothing, and depends on how the code is laid out.
      if (text.at(-1) === ";") { text.pop(); kind.pop(); lines.pop(); }
      const from = open.pop(); if (from === undefined || text[from] !== PAIRS[sign]) return undefined;
      jump[from] = text.length; jump[text.length] = from;
    }
    text.push(sign); kind.push(2); lines.push(line); at += sign.length;
  }
  end();
  return open.length ? undefined : { text, kind, line: lines, jump };
}

const KEYWORDS = new Set("break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var".split(" "));
const BINARY = new Set("+ - * / % & | ^ << >> &^ && || == != < <= > >=".split(" ")), COMPARES = new Set("&& || == != < <= > >=".split(" "));
const ASSIGNS = new Set("= += -= *= /= %= &= |= ^= <<= >>= &^=".split(" "));
/** Deepest nesting that is read. Real code stays far below. */
const MAX_NEST = 200;
const UNKNOWN: GoExpr = { k: "loc", x: null };
type Bound = { x: GoExpr | null } | { t: GoType };

/** Undefined when the file cannot be parsed. */
export function readGoFlow(file: string, content: string): Flow | undefined {
  const tokens = goTokens(content);
  if (!tokens) return undefined;
  try { return new GoReader(tokens, { language: "go", package: "", systems: goSystems(file, content), imports: [], decls: new Map(), methods: [], chains: new Map(), shape: "" }).read(); } catch (error) { if (error instanceof Refused) return undefined; throw error; }
}
class Refused extends Error {}

class GoReader {
  private at = 0;
  private depth = 0;
  /** Below zero in the head of `if`, `for` and `switch`, where `{` starts the body. */
  private level = 0;
  private scopes: Array<Map<string, Bound>> = [];
  private readonly parts = new Map<string, Part<GoExpr>>();
  private current: Part<GoExpr>[] = [];
  private place = "";
  private readonly text: string[];
  /** The text can get more behind this, for constants that count. */
  private readonly count: number;
  constructor(private readonly tokens: Tokens, private readonly facts: GoFacts) { this.text = tokens.text; this.count = tokens.text.length; }

  private is(sign: string, at = this.at): boolean { return this.text[at] === sign && this.tokens.kind[at] !== 1; }
  private accept(sign: string): boolean { if (!this.is(sign)) return false; this.at += 1; return true; }
  private expect(sign: string): void { if (!this.accept(sign)) throw new Refused(); }
  private isName(at = this.at): boolean { return this.tokens.kind[at] === 0 && !KEYWORDS.has(this.text[at]); }
  private name(): string { if (!this.isName()) throw new Refused(); return this.text[this.at++]; }
  private end(): void { if (!this.accept(";") && !this.is(")") && !this.is("}") && this.at < this.count) throw new Refused(); }
  private nested<T>(run: () => T): T { if ((this.depth += 1) > MAX_NEST) throw new Refused(); const result = run(); this.depth -= 1; return result; }

  private part(name: string, line: number, spans: Array<[number, number]>): Part<GoExpr> {
    const key = name === "_" ? "" : name, known = this.parts.get(key);
    if (known) { known.spans.push(...spans); return known; }
    const made: Part<GoExpr> = { name: key, line, spans, chains: new Map() };
    this.parts.set(key, made); return made;
  }
  private uses(expression: GoExpr): void { if (expression.k !== "basic" && expression.k !== "loc") for (const part of this.current) part.chains.set(String(part.chains.size), expression); }
  private mentions(type: GoType): void { this.uses({ k: "type", t: type }); }
  /** What is read by `run` belongs to these parts. */
  private within<T>(parts: Part<GoExpr>[], place: string, run: () => T): T { const before = this.current, old = this.place; this.current = parts; this.place = place; const result = run(); this.current = before; this.place = old; return result; }

  private find(name: string): Bound | undefined { for (let at = this.scopes.length - 1; at >= 0; at -= 1) { const found = this.scopes[at].get(name); if (found) return found; } return undefined; }
  private bind(name: string, bound: Bound): void { if (name !== "_") this.scopes.at(-1)?.set(name, bound); }
  private scope<T>(run: () => T): T { this.scopes.push(new Map()); const result = run(); this.scopes.pop(); return result; }

  read(): Flow {
    while (this.accept(";")) { /* Nothing before the package. */ }
    this.expect("package"); this.facts.package = this.name(); this.end();
    while (this.at < this.count) {
      if (this.accept(";")) continue;
      if (this.is("import")) this.group(() => this.import());
      else if (this.is("func")) this.func();
      else if (this.is("type")) this.group(() => this.type());
      else if (this.is("var")) this.group(() => this.values("var"));
      else if (this.is("const")) this.constants();
      else throw new Refused();
    }
    const { facts } = this;
    facts.shape = digest(JSON.stringify([facts.package, facts.systems, facts.imports.map(({ path, n }) => [path, n]), [...facts.decls], facts.methods]));
    return flowFrom(this.parts, this.text, facts);
  }
  /** `var x` or `var ( x; y )`. */
  private group(one: (index: number) => void): void {
    this.at += 1;
    if (!this.accept("(")) { one(0); this.end(); return; }
    for (let index = 0; !this.accept(")"); index += 1) { if (this.accept(";")) continue; one(index); this.end(); }
  }
  private import(): void {
    const n = this.accept(".") ? "." : this.isName() ? this.name() : undefined, line = this.tokens.line[this.at], path = this.text[this.at++];
    if (this.tokens.kind[this.at - 1] !== 1) throw new Refused();
    if (n !== "_") this.facts.imports.push({ path: path.slice(1, -1), line, ...(n ? { n } : {}) });
  }

  private func(): void {
    const from = this.at, line = this.tokens.line[from]; this.at += 1;
    this.scope(() => {
      let of: string | undefined, rp: string[] | undefined, receiver: { n?: string; t: GoType } | undefined;
      if (this.is("(")) {
        const close = this.tokens.jump[this.at]; let at = this.at + 1;
        const given = this.isName(at) && !this.is(".", at + 1) && !this.is("[", at + 1) && at + 1 !== close ? this.text[at++] : undefined;
        while (this.is("*", at) || this.is("(", at)) at += 1;
        if (!this.isName(at)) throw new Refused();
        of = this.text[at];
        if (this.is("[", at + 1)) { rp = []; for (let next = at + 2; next < this.tokens.jump[at + 1]; next += 1) if (this.isName(next)) rp.push(this.text[next]); rp.forEach((n, i) => this.bind(n, { t: { k: "param", n, of: of!, i } })); }
        const base: GoType = { k: "n", n: of, ...(rp ? { a: rp.map((n, i) => ({ k: "param", n, of: of!, i })) } : {}) };
        receiver = { ...(given ? { n: given } : {}), t: this.is("*", this.at + (given ? 2 : 1)) ? { k: "ptr", e: base } : base };
        this.at = close + 1;
      }
      const own = this.name(), name = of ? `${of}.${own}` : own, part = this.part(name, line, []);
      this.within([part], name, () => {
        if (of) this.mentions({ k: "n", n: of });
        const tp = this.is("[") ? this.parameters() : undefined, { type, bind } = this.signature();
        if (receiver?.n) this.bind(receiver.n, { x: { k: "typed", t: receiver.t } });
        if (of) this.facts.methods.push({ of, n: own, t: type, ...(rp ? { rp } : {}) });
        else if (own !== "init" && own !== "_") this.facts.decls.set(own, { k: "func", t: type, ...(tp ? { tp } : {}) });
        this.mentions(type); bind();
        if (this.is("{")) this.block();
      });
      part.spans.push([from, this.at]);
    });
    this.end();
  }
  /** `[T any, S ~[]T]`. */
  private parameters(): Array<{ n: string; c: GoType }> {
    const list: Array<{ n: string; c: GoType }> = []; this.expect("[");
    // Every parameter can stand in what the others must fulfil.
    const close = this.tokens.jump[this.at - 1], known = new Map<string, GoType & { k: "param" }>();
    for (let at = this.at, first = true; at < close; at += 1) { if (first && this.isName(at)) { const param: GoType & { k: "param" } = { k: "param", n: this.text[at] }; known.set(param.n, param); this.bind(param.n, { t: { k: "param", n: param.n } }); } first = this.is(",", at); if (this.tokens.jump[at] > at) at = this.tokens.jump[at]; }
    while (this.at < close) {
      const names = [this.name()]; while (this.accept(",")) names.push(this.name());
      const c = this.constraint(); this.mentions(c);
      for (const n of names) list.push({ n, c });
      if (!this.accept(",")) break;
    }
    this.expect("]");
    for (const { n, c } of list) this.bind(n, { t: { k: "param", n, c } });
    return list;
  }
  private constraint(): GoType {
    const list: GoType[] = [];
    do { this.accept("~"); list.push(this.typeOf()); } while (this.accept("|"));
    return list.length > 1 ? { k: "union", l: list } : list[0];
  }
  private signature(): { type: GoType & { k: "func" }; bind: () => void } {
    return this.nested(() => {
      const type: GoType & { k: "func" } = { k: "func", p: [], r: [] }, names: Array<[string, GoType]> = [];
      const list = (into: GoType[]) => {
        this.expect("(");
        const items: Array<{ n?: string; t?: GoType; many?: boolean }> = [];
        while (!this.is(")")) {
          const next = this.at + 1;
          // `a T`, and not `T`, `p.T` or `T[int]`.
          const named = this.isName() && !this.is(",", next) && !this.is(")", next) && !this.is(".", next) && !(this.is("[", next) && next + 1 !== this.tokens.jump[next] && (this.is(",", this.tokens.jump[next] + 1) || this.is(")", this.tokens.jump[next] + 1)));
          const n = named ? this.name() : undefined, many = this.accept("...");
          items.push({ ...(n ? { n } : {}), t: this.typeOf(), many });
          if (!this.accept(",")) break;
        }
        this.expect(")");
        if (items.some(item => item.n)) for (let at = items.length - 1, t = items.at(-1)!; at >= 0; at -= 1) { const item = items[at]; if (item.n) t = item; else { item.n = item.t?.k === "n" ? item.t.n : item.t?.k === "param" || item.t?.k === "local" ? item.t.n : "_"; item.t = t.t; item.many = t.many; } }
        for (const item of items) { const t: GoType = item.many ? { k: "list", e: item.t! } : item.t!; into.push(t); if (item.many) type.many = true; if (item.n) names.push([item.n, t]); }
      };
      list(type.p);
      if (this.is("(")) list(type.r); else { const result = this.maybeType(); if (result) type.r.push(result); }
      return { type, bind: () => { for (const [name, t] of names) this.bind(name, { x: { k: "typed", t } }); } };
    });
  }

  private typeOf(): GoType { const type = this.maybeType(); if (!type) throw new Refused(); return type; }
  private maybeType(): GoType | undefined {
    return this.nested(() => {
      if (this.isName()) {
        const n = this.name();
        if (this.is(".") && this.isName(this.at + 1)) { this.at += 1; const inner = this.name(); return { k: "n", n: inner, p: n, ...this.typeArguments() } as GoType; }
        const bound = this.find(n);
        if (bound && "t" in bound) return bound.t;
        return { k: "n", n, ...this.typeArguments() } as GoType;
      }
      if (this.accept("*")) return { k: "ptr", e: this.typeOf() };
      if (this.accept("(")) { const inner = this.typeOf(); this.expect(")"); return inner; }
      if (this.is("[")) {
        const close = this.tokens.jump[this.at]; this.at += 1;
        if (this.at !== close && !this.accept("...")) { const level = this.level; this.level = 0; this.uses(this.expression()); this.level = level; }
        this.expect("]"); return { k: "list", e: this.typeOf() };
      }
      if (this.accept("map")) { this.expect("["); const key = this.typeOf(); this.expect("]"); return { k: "map", key, e: this.typeOf() }; }
      if (this.accept("chan")) { this.accept("<-"); return { k: "chan", e: this.typeOf() }; }
      if (this.is("<-") && this.is("chan", this.at + 1)) { this.at += 2; return { k: "chan", e: this.typeOf() }; }
      if (this.accept("func")) return this.signature().type;
      if (this.is("struct")) return this.struct(this.place);
      if (this.is("interface")) return this.face(this.place);
      return undefined;
    });
  }
  private typeArguments(): { a?: GoType[] } {
    if (!this.is("[") || this.tokens.jump[this.at] === this.at + 1) return {};
    this.at += 1; const a: GoType[] = [];
    while (!this.is("]")) { a.push(this.typeOf()); if (!this.accept(",")) break; }
    this.expect("]"); return { a };
  }
  /** `own` is called for every field of a type at the top, which is a part of its own. */
  private struct(at: string, own?: (names: string[], from: number, read: () => void) => void): GoType {
    const type: GoType & { k: "struct" } = { k: "struct", f: [], at, ...(own ? { top: true } : {}) };
    this.expect("struct"); this.expect("{");
    while (!this.accept("}")) {
      if (this.accept(";")) continue;
      const from = this.at, level = this.level; this.level = 0;
      const next = this.at + 1, plain = this.isName() && !this.is(".", next) && !this.is(";", next) && !this.is("}", next) && this.tokens.kind[next] !== 1 && !(this.is("[", next) && next + 1 !== this.tokens.jump[next] && /^[;}]$|^["`]/.test(this.text[this.tokens.jump[next] + 1] ?? ""));
      const add = (names: string[], read: () => GoType, embedded?: true) => { let t: GoType; const run = () => { t = read(); if (own) this.mentions(t); }; if (own) own(names, from, run); else run(); for (const n of names) type.f.push({ n, t: t!, ...(embedded ? { e: true } : {}) }); };
      if (plain) { const names = [this.name()]; while (this.accept(",")) names.push(this.name()); add(names, () => this.typeOf()); }
      else { let end = this.at; while (this.is("*", end) || this.is("(", end)) end += 1; const name = this.is(".", end + 1) ? this.text[end + 2] : this.text[end]; if (!this.isName(end)) throw new Refused(); add([name], () => this.typeOf(), true); }
      if (this.tokens.kind[this.at] === 1) this.at += 1;
      this.level = level; this.end();
    }
    return type;
  }
  private face(at: string, own?: (names: string[], from: number, read: () => void) => void): GoType {
    const type: GoType & { k: "face" } = { k: "face", m: [], e: [], at, ...(own ? { top: true } : {}) };
    this.expect("interface"); this.expect("{");
    while (!this.accept("}")) {
      if (this.accept(";")) continue;
      const from = this.at;
      if (this.isName() && this.is("(", this.at + 1)) { const n = this.name(), read = () => { const t = this.signature().type; if (own) this.mentions(t); type.m.push({ n, t }); }; if (own) own([n], from, read); else read(); }
      else { const t = this.constraint(); if (own) this.mentions(t); type.e.push(t); }
      this.end();
    }
    return type;
  }
  private type(): void {
    const from = this.at, line = this.tokens.line[from], name = this.name(), whole = this.part(name, line, []);
    this.scope(() => this.within([whole], name, () => {
      const tp = this.hasParameters() ? this.parameters() : undefined, alias = this.accept("=");
      const own = (names: string[], start: number, read: () => void) => { const parts = names.map(item => this.part(`${name}.${item}`, this.tokens.line[start], [])); this.within(parts, `${name}.${names[0]}`, read); for (const part of parts) part.spans.push([start, this.at]); };
      const t = this.is("struct") ? this.struct(name, own) : this.is("interface") ? this.face(name, own) : this.typeOf();
      if (t.k !== "struct" && t.k !== "face") this.mentions(t);
      this.facts.decls.set(name, { k: "type", t, ...(tp ? { tp } : {}), ...(alias ? { alias: true } : {}) });
    }));
    whole.spans.push([from, this.at]);
  }
  /** `type A[T any]`, and not `type A [n]T`. */
  private hasParameters(): boolean {
    if (!this.is("[") || !this.isName(this.at + 1)) return false;
    const next = this.at + 2;
    return this.isName(next) || this.is(",", next) || /^(?:~|interface|\[|\*|func|map|chan|\()$/.test(this.text[next]) && this.tokens.kind[next] !== 1 && !(this.is("*", next) && this.tokens.kind[next + 1] === 1);
  }
  private values(k: "var" | "const", more: Array<[number, number]> = []): { t?: GoType; list: GoExpr[] } {
    const from = this.at, line = this.tokens.line[from], names = [this.name()]; while (this.accept(",")) names.push(this.name());
    const parts = names.map(name => this.part(name, line, []));
    return this.within(parts, names[0], () => {
      const t = this.is("=") || this.is(";") || this.is(")") ? undefined : this.typeOf();
      if (t) this.mentions(t);
      const list = this.accept("=") ? this.expressions() : [];
      for (const item of list) this.uses(item);
      names.forEach((name, at) => { if (name !== "_") this.facts.decls.set(name, { k, ...(t ? { t } : list.length === names.length ? { x: list[at] } : list.length ? { x: list[0], i: at } : {}) }); });
      for (const part of parts) part.spans.push([from, this.at], ...more);
      return { ...(t ? { t } : {}), list };
    });
  }
  /** Without a value, a constant repeats the line above. One that counts with `iota` also depends on its place. */
  private constants(): void {
    let last: { t?: GoType; list: GoExpr[]; from: number; to: number; counts: boolean } | undefined;
    this.group(index => {
      const from = this.at; let end = this.at, counts = false;
      while (end < this.count && !this.is(";", end) && !this.is(")", end)) end = this.tokens.jump[end] > end ? this.tokens.jump[end] + 1 : end + 1;
      for (let at = from; at < end; at += 1) if (this.is("iota", at)) counts = true;
      let bare = this.at + 1; while (this.is(",", bare)) bare += 2;
      const repeats = bare === end && last !== undefined, more: Array<[number, number]> = [];
      if (repeats ? last!.counts : counts) { more.push([this.text.length, this.text.length + 1]); this.text.push(`iota=${index}`); }
      if (repeats) more.push([last!.from, last!.to]);
      const names: string[] = []; for (let at = from; at < bare; at += 2) names.push(this.text[at]);
      const read = this.values("const", more);
      if (repeats) names.forEach((name, at) => { if (name !== "_") this.facts.decls.set(name, { k: "const", ...(last!.t ? { t: last!.t } : last!.list[at] ? { x: last!.list[at] } : {}) }); });
      else last = { ...read, from, to: this.at, counts };
    });
  }

  // Statements

  private block(): void {
    this.nested(() => { const level = this.level; this.level = 0; this.expect("{"); this.scope(() => { this.statements(); }); this.expect("}"); this.level = level; });
  }
  private statements(): void { while (!this.is("}") && !this.is("case") && !this.is("default")) { if (this.at >= this.count) throw new Refused(); if (this.accept(";")) continue; this.statement(); this.end(); } }
  private statement(): void {
    const word = this.tokens.kind[this.at] === 0 ? this.text[this.at] : this.text[this.at] === "{" ? "{" : "";
    switch (word) {
      case "{": this.block(); return;
      case "var": case "const": this.localValues(); return;
      case "type": this.group(() => this.localType()); this.back(); return;
      case "if": this.if(); return;
      case "for": this.for(); return;
      case "switch": this.switch(); return;
      case "select": this.at += 1; this.expect("{"); while (!this.accept("}")) this.scope(() => { if (!this.accept("default")) { this.expect("case"); this.simple(); } this.expect(":"); this.statements(); }); return;
      case "return": this.at += 1; if (!this.is(";") && !this.is("}")) for (const item of this.expressions()) this.uses(item); return;
      case "go": case "defer": this.at += 1; this.uses(this.expression()); return;
      case "break": case "continue": case "goto": this.at += 1; if (this.isName()) this.at += 1; return;
      case "fallthrough": this.at += 1; return;
      default:
        if (this.isName() && this.is(":", this.at + 1)) { this.at += 2; if (!this.is("}") && !this.accept(";")) this.statement(); return; }
        this.simple();
    }
  }
  /** `group` has taken the end of the statement already. */
  private back(): void { if (this.is(";", this.at - 1)) this.at -= 1; }
  private localValues(): void {
    let before: { t?: GoType; list: GoExpr[] } | undefined;
    this.group(() => {
      const names = [this.name()]; while (this.accept(",")) names.push(this.name());
      const t = this.is("=") || this.is(";") || this.is(")") || this.is("}") ? undefined : this.typeOf();
      if (t) this.mentions(t);
      let list = this.accept("=") ? this.expressions() : [];
      for (const item of list) this.uses(item);
      if (t || list.length) before = { ...(t ? { t } : {}), list }; else if (before) list = before.list;
      const type = t ?? (list === before?.list ? before.t : undefined);
      if (type) for (const name of names) this.bind(name, { x: { k: "typed", t: type } }); else this.define(names, list, true);
    });
    this.back();
  }
  private localType(): void {
    const n = this.name(), local: GoType & { k: "local" } = { k: "local", n };
    this.bind(n, { t: local });
    this.scope(() => { if (this.hasParameters()) this.parameters(); this.accept("="); local.u = this.typeOf(); this.mentions(local.u); });
  }
  private define(names: string[], list: GoExpr[], fresh = false): void {
    const made = names.map((name, at): [string, GoExpr | null] => [name, list.length === names.length ? list[at] : list.length === 1 ? { k: "res", x: list[0], i: at } : null]);
    for (const [name, x] of made) if (fresh || !this.scopes.at(-1)!.has(name)) this.bind(name, { x });
  }
  /** An expression, an assignment, `:=`, `<-`, `++` or `range`. Says what a type switch looks at. */
  private simple(): { x: GoExpr; name?: string } | undefined {
    if (this.accept("range")) { this.uses(this.expression()); return undefined; }
    const from = this.at, list = this.expressions();
    if (this.is(":=")) {
      const names: string[] = []; for (let at = from; at < this.at; at += 2) { if (!this.isName(at)) throw new Refused(); names.push(this.text[at]); }
      this.at += 1;
      if (this.accept("range")) { const over = this.expression(); this.uses(over); names.forEach((name, i) => this.bind(name, { x: { k: "each", x: over, i } })); return undefined; }
      const values = this.expressions(); for (const item of values) this.uses(item);
      const [value] = values;
      if (values.length === 1 && value.k === "same" && this.isSwitch(value)) return { x: value.x, name: names[0] };
      this.define(names, values); return undefined;
    }
    for (const item of list) this.uses(item);
    if (ASSIGNS.has(this.text[this.at]) && this.tokens.kind[this.at] === 2) { this.at += 1; if (this.accept("range")) this.uses(this.expression()); else for (const item of this.expressions()) this.uses(item); }
    else if (this.accept("<-")) this.uses(this.expression());
    else if (!this.accept("++")) this.accept("--");
    const [first] = list;
    return first?.k === "same" && this.isSwitch(first) ? { x: first.x } : undefined;
  }
  private readonly switches = new WeakSet<GoExpr>();
  private isSwitch(item: GoExpr): boolean { return this.switches.has(item); }
  private head<T>(run: () => T): T { const level = this.level; this.level = -1; const result = run(); this.level = level; return result; }
  private if(): void {
    this.nested(() => {
      this.expect("if");
      this.scope(() => {
        this.head(() => { if (!this.is(";")) this.simple(); if (this.accept(";")) this.simple(); });
        this.block();
        if (this.accept("else")) { if (this.is("if")) this.if(); else this.block(); }
      });
    });
  }
  private for(): void {
    this.expect("for");
    this.scope(() => { this.head(() => { if (this.is("{")) return; if (!this.is(";")) this.simple(); if (this.accept(";")) { if (!this.is(";")) this.simple(); if (this.accept(";") && !this.is("{")) this.simple(); } }); this.block(); });
  }
  private switch(): void {
    this.expect("switch");
    this.scope(() => {
      const over = this.head(() => { if (this.is("{")) return undefined; let found = this.is(";") ? undefined : this.simple(); if (this.accept(";")) found = this.is("{") ? undefined : this.simple(); return found; });
      this.nested(() => {
        const level = this.level; this.level = 0; this.expect("{");
        while (!this.accept("}")) this.scope(() => {
          let cases: GoExpr[] = [];
          if (!this.accept("default")) { this.expect("case"); cases = this.expressions(); for (const item of cases) this.uses(item); }
          this.expect(":");
          if (over?.name) this.bind(over.name, { x: cases.length === 1 && !(cases[0].k === "id" && cases[0].n === "nil") ? { k: "of", x: cases[0] } : over.x });
          this.statements();
        });
        this.level = level;
      });
    });
  }

  // Expressions

  private expressions(): GoExpr[] { const list = [this.expression()]; while (this.accept(",")) list.push(this.expression()); return list; }
  private expression(): GoExpr {
    return this.nested(() => {
      const first = this.unary();
      if (this.tokens.kind[this.at] !== 2 || !BINARY.has(this.text[this.at])) return first;
      const l = [first]; let bool = false;
      // The type of `a << b` and `a + b` is that of the operands, so their order does not matter here.
      while (this.tokens.kind[this.at] === 2 && BINARY.has(this.text[this.at])) { if (COMPARES.has(this.text[this.at])) bool = true; this.at += 1; l.push(this.unary()); }
      return { k: "bin", l, ...(bool ? { bool: true as const } : {}) };
    });
  }
  private unary(): GoExpr {
    return this.nested((): GoExpr => {
      if (this.tokens.kind[this.at] === 2) {
        const sign = this.text[this.at];
        if (sign === "<-" && this.is("chan", this.at + 1)) return this.after({ k: "type", t: this.typeOf() });
        if (sign === "*" || sign === "&" || sign === "<-") { this.at += 1; return { k: sign === "*" ? "star" : sign === "&" ? "addr" : "recv", x: this.unary() }; }
        if (sign === "+" || sign === "-" || sign === "!" || sign === "^" || sign === "~") { this.at += 1; const x = this.unary(); return sign === "!" ? { k: "bin", l: [x], bool: true } : { k: "bin", l: [x] }; }
      }
      return this.after(this.operand());
    });
  }
  private operand(): GoExpr {
    const { kind } = this.tokens, word = this.text[this.at];
    if (kind[this.at] === 1) { this.at += 1; return { k: "basic", n: /^["`]/.test(word) ? "string" : word[0] === "'" ? "rune" : /^0[xX]|^[\d_]+$/.test(word) ? "int" : "float64" }; }
    if (this.isName()) {
      this.at += 1; const bound = this.find(word);
      if (!bound) return { k: "id", n: word };
      return "t" in bound ? { k: "type", t: bound.t } : bound.x ? { k: "loc", x: bound.x } : UNKNOWN;
    }
    if (this.is("(")) { const level = this.level; this.level = 0; this.at += 1; const x = this.expression(); this.expect(")"); this.level = level; return x; }
    if (this.is("func")) {
      this.at += 1;
      return this.scope((): GoExpr => { const { type, bind } = this.signature(); if (!this.is("{")) return { k: "type", t: type }; this.mentions(type); bind(); this.block(); return { k: "typed", t: type }; });
    }
    if (this.is("[") || this.is("struct") || this.is("map") || this.is("chan") || this.is("interface")) return { k: "type", t: this.typeOf() };
    throw new Refused();
  }
  private after(start: GoExpr): GoExpr {
    let x = start, steps = 0;
    for (;;) {
      if (this.tokens.kind[this.at] !== 2) return x;
      if ((steps += 1) > MAX_NEST) throw new Refused();
      const sign = this.text[this.at];
      if (sign === ".") {
        this.at += 1;
        if (!this.accept("(")) { x = { k: "sel", x, n: this.name() }; continue; }
        if (this.accept("type")) { x = { k: "same", x }; this.switches.add(x); } else x = { k: "as", x, t: this.typeOf() };
        this.expect(")");
      } else if (sign === "(") {
        const level = this.level, a: GoExpr[] = []; this.level = 0; this.at += 1;
        while (!this.is(")")) { a.push(this.expression()); this.accept("..."); if (!this.accept(",")) break; }
        this.expect(")"); this.level = level; x = { k: "call", f: x, a };
      } else if (sign === "[") {
        const level = this.level, i: GoExpr[] = []; let slice = false; this.level = 0; this.at += 1;
        while (!this.is("]")) { if (this.accept(":")) { slice = true; continue; } i.push(this.expression()); if (!this.accept(",") && !this.is(":")) break; }
        this.expect("]"); this.level = level;
        if (slice) { for (const item of i) this.uses(item); x = { k: "same", x }; } else x = { k: "idx", x, i };
      } else if (sign === "{" && this.takesLiteral(x)) x = this.literal(x);
      else return x;
    }
  }
  private takesLiteral(x: GoExpr): boolean {
    if (x.k === "type" && x.t.k !== "n" && x.t.k !== "local" && x.t.k !== "param") return x.t.k === "list" || x.t.k === "map" || x.t.k === "struct";
    return this.level >= 0 && (x.k === "id" || x.k === "type" || x.k === "sel" && x.x.k === "id" || x.k === "idx" && (x.x.k === "id" || x.x.k === "sel" && x.x.x.k === "id"));
  }
  private literal(t?: GoExpr): GoExpr {
    return this.nested(() => {
      const level = this.level, el: Array<{ key?: GoExpr; n?: string; v: GoExpr }> = []; this.level = 0; this.expect("{");
      const one = () => this.is("{") ? this.literal() : this.expression();
      while (!this.is("}")) {
        const from = this.at, first = one();
        if (this.accept(":")) el.push({ key: first, ...(this.at === from + 2 && this.isName(from) ? { n: this.text[from] } : {}), v: one() }); else el.push({ v: first });
        if (!this.accept(",")) break;
      }
      this.expect("}"); this.level = level;
      return { k: "lit", ...(t ? { t } : {}), el };
    });
  }
}
