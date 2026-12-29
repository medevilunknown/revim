// Finds what every part of a Dart project uses, by name and by type. Names are looked up as Dart does: around the place, in the class, in the library and its imports, then in what the class inherits.
import { answered } from "./classes.js";
import { digest } from "./facts.js";
import { DART_LIBRARY } from "./dartlibrary.js";
import { readDartFile, type DAlias, type DArg, type DartFacts, type DCase, type DClass, type DDecl, type DEntry, type DExpr, type DField, type DFun, type DGeneric, type DItem, type DLoop, type DMake, type DMark, type DMember, type DName, type DParam, type DPattern, type DStatement, type DStep, type DType, type DWork } from "./dartflow.js";

interface Lib { files: string[]; own: Map<string, Found[]>; /** What the library passes on, by name. */ out: Map<string, Found[]>; imports: Array<{ lib: Lib; as?: string; show?: string[]; hide?: string[] }>; exports: Array<{ lib: Lib; show?: string[]; hide?: string[] }>; /** Classes that extend others, as extensions, by the name of a member. */ helpers?: Map<string, Cls[]>; plain?: true }
interface Found { d: DDecl; lib: Lib; id?: string }
interface Cls { d: DClass; lib: Lib; id?: string; parts: Map<string, DMember[]>; /** The types it is built on, the nearest first. */ up?: Type[]; /** How many of them hand down code: mixins and the class above. */ sure?: number; /** Known by name only. */ far?: true }
type Env = Map<DGeneric, Maybe>;
type Type =
  | { k: "cls"; c: Cls; a: Maybe[] } | { k: "fn"; p: Array<{ n: string; t: Maybe; by?: true }>; r: Maybe; g?: DGeneric[] } | { k: "par"; g: DGeneric; b?: Type } | { k: "rec"; l: Array<{ n?: string; t: Maybe }> } | { k: "any" };
type Maybe = Type | undefined;
/** What a name can stand for besides a value: a class, or the name given to an import. */
type Thing = { t: Maybe } | { c: Cls; a?: Maybe[]; via?: Env } | { pre: Array<Lib["imports"][number]> } | { make: DMake | undefined; c: Cls; a?: Maybe[] };
interface Frame { up?: Frame; lib: Lib; names?: Map<string, { t: Maybe }>; casts?: Map<string, Type>; types?: Map<string, DGeneric>; cls?: Cls; self?: Type; fixed?: true; /** What cascades speak to. */ it?: Maybe; /** What `return` gives back. */ back?: Maybe[]; want?: Maybe }
interface Member { d: DMember; c: Cls; env: Env }

const MAX_DEPTH = 90, NONE: Env = new Map(), ANY: Type = { k: "any" };
const isFun = (t: DType): t is Extract<DType, { p: DParam[] }> => "p" in t, isRec = (t: DType): t is Extract<DType, { l: unknown }> => "l" in t;
const NUMBERS = new Set(["int", "double", "num"]);

export class DartIndex {
  private readonly files = new Map<string, DartFacts>();
  private readonly libs = new Map<string, Lib>();
  private readonly classes = new WeakMap<DClass, Cls>();
  private readonly results = new WeakMap<object, { t?: Type }>();
  private readonly busy = new Set<object>();
  private readonly outside = new Map<string, Cls>();
  private readonly core: Lib;
  private readonly project: string;
  private depth = 0;

  constructor(files: Array<[string, DartFacts]>, private readonly resolve: (file: string, reference: { specifier: string; line: number }) => string | undefined) {
    this.core = { files: [], own: new Map(), out: new Map(), imports: [], exports: [] };
    this.project = files.length ? digest(files.map(([file, { shape }]) => `${file}\0${shape}`).join("\n")) : "";
    if (!files.length) return;
    this.add(this.core, undefined, library());
    for (const [file, facts] of files) this.files.set(file, facts);
    // Files that are part of one library share everything, also what is private.
    const owner = new Map<string, string>(), named = new Map<string, string>();
    for (const [file, facts] of files) { if (facts.name) named.set(facts.name, file); for (const item of facts.imports) if (item.k === "part") { const part = resolve(file, item); if (part && part !== file) owner.set(part, file); } }
    for (const [file, facts] of files) if (facts.of && !owner.has(file)) { const up = resolve(file, { specifier: facts.of, line: 1 }) ?? named.get(facts.of); if (up && up !== file) owner.set(file, up); }
    const top = (file: string) => { let at = file; for (let count = 0; count < 5 && owner.has(at); count += 1) at = owner.get(at)!; return at; };
    for (const [file] of files) { const main = top(file); let lib = this.libs.get(main); if (!lib) this.libs.set(main, lib = { files: [], own: new Map(), out: new Map(), imports: [], exports: [] }); this.libs.set(file, lib); lib.files.push(file); }
    for (const [file, facts] of files) this.add(this.libs.get(file)!, file, facts);
    for (const [file, facts] of files) for (const item of facts.imports) {
      if (item.k === "part") continue; const target = resolve(file, item), to = target !== undefined ? this.libs.get(target) : undefined; if (!to) continue;
      const names = { ...(item.show ? { show: item.show } : {}), ...(item.hide ? { hide: item.hide } : {}) }, lib = this.libs.get(file)!;
      if (item.k === "export") lib.exports.push({ lib: to, ...names }); else lib.imports.push({ lib: to, ...(item.as ? { as: item.as } : {}), ...names });
    }
  }
  private add(lib: Lib, file: string | undefined, facts: DartFacts): void {
    for (const d of facts.decls) {
      const id = file === undefined ? undefined : `${file}\0${d.n}`, one: Found = { d, lib, ...(id ? { id } : {}) }, list = lib.own.get(d.n); if (list) list.push(one); else lib.own.set(d.n, [one]);
      if (d.k !== "class") continue;
      const parts = new Map<string, DMember[]>(); for (const item of d.d) { const same = parts.get(item.n); if (same) same.push(item); else parts.set(item.n, [item]); }
      this.classes.set(d, { d, lib, ...(id ? { id } : {}), parts });
    }
  }
  private use(id: string | undefined, into?: Set<string>): void { if (id && into) into.add(id); }
  private guard<T>(run: () => T): T | undefined { if (this.depth >= MAX_DEPTH) return undefined; this.depth += 1; try { return run(); } finally { this.depth -= 1; } }

  // Names of a library

  private given(names: { show?: string[]; hide?: string[] }, name: string): boolean { return (!names.show || names.show.includes(name)) && !names.hide?.includes(name); }
  /** What a library passes on under this name. */
  private passed(lib: Lib, name: string, seen = new Set<Lib>()): Found[] {
    const kept = lib.out.get(name); if (kept) return kept;
    if (seen.has(lib)) return []; seen.add(lib);
    const list = name.startsWith("_") ? [] : [...lib.own.get(name) ?? []];
    if (!list.length) for (const item of lib.exports) if (this.given(item, name)) { const found = this.passed(item.lib, name, seen); if (found.length) { list.push(...found); break; } }
    if (seen.size === 1 || list.length) lib.out.set(name, list); return list;
  }
  private imported(imports: Lib["imports"], name: string): Found[] { for (const item of imports) if (this.given(item, name)) { const found = this.passed(item.lib, name); if (found.length) return found; } return []; }
  private top(lib: Lib, name: string): Found[] {
    const own = lib.own.get(name); if (own?.length) return own;
    const found = this.imported(lib.imports.filter(item => !item.as), name); if (found.length) return found;
    return this.core.own.get(name) ?? [];
  }
  private far(name: string): Cls { let c = this.outside.get(name); if (!c) this.outside.set(name, c = { d: { k: "class", n: name, form: "class", d: [] }, lib: this.core, parts: new Map(), far: true }); return c; }
  private known(name: string, a: Maybe[] = []): Maybe { const d = this.core.own.get(name)?.[0].d; const c = d?.k === "class" ? this.classes.get(d) : undefined; return c && { k: "cls", c, a }; }

  // Types

  private frame(c: Cls): Frame { return { up: { lib: c.lib }, lib: c.lib, cls: c, ...(c.d.g ? { types: new Map(c.d.g.map(g => [g.n, g])) } : {}) }; }
  private generics(g: DGeneric[] | undefined, s: Frame): Frame { return g?.length ? { up: s, lib: s.lib, types: new Map(g.map(one => [one.n, one])) } : s; }
  /** The class or alias that a written type names. */
  private named(name: string, s: Frame, into?: Set<string>): Found | { g: DGeneric } | undefined {
    const dot = name.indexOf(".");
    if (dot > 0) { const pre = s.lib.imports.filter(item => item.as === name.slice(0, dot)); const found = this.imported(pre, name.slice(dot + 1))[0]; if (found) this.use(found.id, into); return found; }
    for (let at: Frame | undefined = s; at; at = at.up) { const g = at.types?.get(name); if (g) return { g }; }
    const found = this.top(s.lib, name).find(({ d }) => d.k === "class" || d.k === "alias"); if (found) this.use(found.id, into); return found;
  }
  private type(t: DType | undefined, s: Frame, into?: Set<string>): Maybe {
    if (!t) return undefined;
    return this.guard((): Maybe => {
      if (isRec(t)) return { k: "rec", l: t.l.map(({ n, t: one }) => ({ ...(n ? { n } : {}), t: this.type(one, s, into) })) };
      if (isFun(t)) { const inner = this.generics(t.g, s); return { k: "fn", p: t.p.map(one => ({ n: one.n, t: this.type(one.t, inner, into), ...(one.by ? { by: true as const } : {}) })), r: this.type(t.r, inner, into), ...(t.g ? { g: t.g } : {}) }; }
      const a = t.a?.map(one => this.type(one, s, into)), found = this.named(t.n, s, into);
      if (t.n === "dynamic" || t.n === "void") return ANY;
      if (!found) return { k: "cls", c: this.far(t.n.slice(t.n.indexOf(".") + 1)), a: a ?? [] };
      if ("g" in found) return { k: "par", g: found.g, ...(found.g.b ? { b: this.type(found.g.b, s) } : {}) };
      return this.made(found, a);
    });
  }
  private made(found: Found, a: Maybe[] | undefined): Maybe {
    if (found.d.k === "class") return { k: "cls", c: this.classes.get(found.d)!, a: a ?? [] };
    const d = found.d as DAlias, t = this.once(d, () => this.type(d.t, this.generics(d.g, { lib: found.lib })));
    return d.g && a ? this.swap(t, new Map(d.g.map((g, at) => [g, a[at]]))) : t;
  }
  private once(key: object, find: () => Maybe): Maybe {
    const kept = this.results.get(key); if (kept) return kept.t; if (this.busy.has(key)) return undefined;
    this.busy.add(key); const { depth } = this; try { const t = find(); if (depth < MAX_DEPTH - 20) this.results.set(key, t ? { t } : {}); return t; } finally { this.busy.delete(key); }
  }
  /** Puts what is known in the place of type parameters. */
  private swap(t: Maybe, env: Env, depth = 0): Maybe {
    if (!t || !env.size || depth > 12) return t;
    switch (t.k) {
      case "par": return env.has(t.g) ? env.get(t.g) : t;
      case "cls": return t.a.length ? { k: "cls", c: t.c, a: t.a.map(one => this.swap(one, env, depth + 1)) } : t;
      case "fn": return { ...t, p: t.p.map(one => ({ ...one, t: this.swap(one.t, env, depth + 1) })), r: this.swap(t.r, env, depth + 1) };
      case "rec": return { k: "rec", l: t.l.map(one => ({ ...one, t: this.swap(one.t, env, depth + 1) })) };
      default: return t;
    }
  }
  private env(t: Type & { k: "cls" }): Env { return t.c.d.g?.length && t.a.length ? new Map(t.c.d.g.map((g, at) => [g, t.a[at]])) : NONE; }
  private ups(c: Cls): Type[] {
    if (!c.up) { c.up = []; const s = this.frame(c), { d } = c, list = [...d.with ?? []].reverse(); if (d.up) list.push(d.up); list.push(...d.on ?? [], ...d.as ?? []); if (d.form !== "extension") for (const t of list) { const one = this.type(t, s); if (one?.k === "cls") { c.up.push(one); if (t === d.up || d.with?.includes(t)) c.sure = c.up.length; } } c.sure ??= 0; if (d.form === "enum") { const base = this.known("Enum"); if (base) c.up.push(base); } }
    return c.up;
  }
  /** A type and all that it is built on, with their arguments. */
  private *line(t: Type & { k: "cls" }): Generator<Type & { k: "cls" }> {
    // Mixins count before the class above them. What is only promised, by `implements` or `on`, comes last.
    const seen = new Set<Cls>(), near = [t], late: Array<Type & { k: "cls" }> = [];
    for (let count = 0; count < 300; count += 1) {
      const one = near.pop() ?? late.shift(); if (!one) return; if (seen.has(one.c)) continue; seen.add(one.c); yield one;
      const env = this.env(one), ups = this.ups(one.c).map(up => this.swap(up, env) as Type & { k: "cls" }); late.push(...ups.slice(one.c.sure)); near.push(...ups.slice(0, one.c.sure).reverse());
    }
  }
  /** The same value seen as this class. */
  private as(t: Maybe, c: Cls): (Type & { k: "cls" }) | undefined { t = this.solid(t); if (t?.k !== "cls") return undefined; for (const one of this.line(t)) if (one.c === c) return one; return undefined; }
  private solid(t: Maybe): Maybe { for (let count = 0; t?.k === "par" && count < 8; count += 1) t = t.b; return t; }
  private isNamed(t: Maybe, ...names: string[]): boolean { return t?.k === "cls" && t.c.lib === this.core && names.includes(t.c.d.n); }
  /** The value inside a `Future`. */
  private waited(t: Maybe): Maybe { const one = this.solid(t); if (one?.k !== "cls") return t; for (const up of this.line(one)) if (this.isNamed(up, "Future", "FutureOr")) return up.a[0]; return t; }
  private item(t: Maybe, wait?: boolean): Maybe { const one = this.solid(t); if (one?.k !== "cls") return undefined; for (const up of this.line(one)) if (this.isNamed(up, wait ? "Stream" : "Iterable")) return up.a[0]; return undefined; }
  /** Undefined when it cannot be said. */
  private fits(t: Maybe, to: Maybe, depth = 0): boolean | undefined {
    if (!t || !to || t.k === "any" || depth > 6) return to?.k === "any" ? true : undefined; if (to.k === "any") return true;
    if (to.k === "par") return to.b ? this.fits(t, to.b, depth + 1) : true;
    t = this.solid(t); if (!t) return undefined;
    if (to.k !== t.k) return to.k === "cls" && this.isNamed(to, "Object", "Function", "FutureOr") ? true : false;
    if (to.k === "cls" && t.k === "cls") {
      if (this.isNamed(to, "Object")) return true; if (this.isNamed(to, "FutureOr")) return this.fits(this.waited(t), to.a[0], depth + 1); let far = false;
      for (const one of this.line(t)) { if (one.c === to.c) { let sure: boolean | undefined = true; for (const [at, a] of to.a.entries()) { const fit = one.a.length ? this.fits(one.a[at], a, depth + 1) : undefined; if (fit === false) return false; if (fit === undefined) sure = undefined; } return sure; } if (one.c.far) far = true; }
      return far || this.isNamed(t, "Null") ? undefined : false;
    }
    if (to.k === "rec" && t.k === "rec") return to.l.length === t.l.length;
    return true;
  }
  /** Learns type parameters from a value that was handed over. */
  private learn(to: Maybe, t: Maybe, env: Env, depth = 0): void {
    if (!to || !t || depth > 8) return;
    if (to.k === "par") { if (env.has(to.g) && (env.get(to.g) === undefined || this.isNamed(env.get(to.g), "Null"))) { if (t.k !== "any") env.set(to.g, t); } else if (env.has(to.g) && t.k !== "any") { const old = env.get(to.g); if (old && old !== t && this.fits(old, t) === true && this.fits(t, old) !== true) env.set(to.g, t); } return; }
    if (to.k === "cls") {
      if (this.isNamed(to, "FutureOr")) { this.learn(to.a[0], this.waited(t), env, depth + 1); return; }
      const one = this.as(t, to.c); if (one) for (const [at, a] of to.a.entries()) this.learn(a, one.a[at], env, depth + 1); return;
    }
    if (to.k === "fn" && t.k === "fn") { for (const [at, p] of to.p.entries()) this.learn(p.t, (p.by ? t.p.find(one => one.n === p.n) : t.p[at])?.t, env, depth + 1); this.learn(to.r, t.r, env, depth + 1); return; }
    if (to.k === "rec" && t.k === "rec") for (const [at, one] of to.l.entries()) this.learn(one.t, t.l[at]?.t, env, depth + 1);
  }
  /** One type for both branches of a choice. */
  private join(list: Maybe[]): Maybe {
    let found: Maybe; let empty = true;
    for (const t of list) {
      if (this.isNamed(t, "Null", "Never")) continue; if (!t) return undefined;
      if (empty || t === found) { found = t; empty = false; continue; }
      if (this.fits(t, found) === true) continue; if (this.fits(found, t) === true) { found = t; continue; }
      const a = this.solid(found), b = this.solid(t); if (a?.k !== "cls" || b?.k !== "cls") return undefined;
      let common: Maybe; for (const one of this.line(a)) if (this.as(b, one.c) && !this.isNamed(one, "Object")) { common = one; break; }
      if (!common) return undefined; found = common;
    }
    return empty ? list[0] : found;
  }

  // Members

  private member(t: Maybe, name: string, lib: Lib, after?: Cls): Member[] {
    t = this.solid(t); if (t?.k === "fn") t = this.known("Function"); if (t?.k !== "cls") return [];
    let passed = !after;
    for (const one of this.line(t)) {
      if (!passed) { if (one.c === after) passed = true; continue; }
      const list = one.c.parts.get(name)?.filter(d => d.k !== "new" && d.k !== "entry" && !d.w?.includes("static")); if (!list?.length || name.startsWith("_") && one.c.lib !== lib) continue;
      return list.map(d => ({ d, c: one.c, env: this.env(one) }));
    }
    return (this.known("Object") as Type & { k: "cls" }).c.parts.get(name)?.map(d => ({ d, c: (this.known("Object") as Type & { k: "cls" }).c, env: NONE })) ?? [];
  }
  private helpers(lib: Lib): Map<string, Cls[]> {
    if (lib.helpers) return lib.helpers; const all = new Map<string, Cls[]>(); lib.helpers = all;
    const put = (c: Cls) => { for (const n of c.parts.keys()) { const list = all.get(n); if (!list) all.set(n, [c]); else if (!list.includes(c)) list.push(c); } };
    for (const list of lib.own.values()) for (const { d } of list) if (d.k === "class" && d.form === "extension") put(this.classes.get(d)!);
    const seen = new Set<Lib>(), from = (one: Lib, names: Array<{ show?: string[]; hide?: string[] }>) => {
      if (seen.has(one) && !names.length) return; seen.add(one); if (seen.size > 5000) return;
      for (const list of one.own.values()) for (const { d } of list) if (d.k === "class" && d.form === "extension" && !d.n.startsWith("_") && !d.n.includes(" ") && names.every(item => this.given(item, d.n))) put(this.classes.get(d)!);
      for (const item of one.exports) if (!seen.has(item.lib)) from(item.lib, item.show || item.hide ? [...names, item] : names);
    };
    for (const item of lib.imports) { seen.clear(); from(item.lib, item.show || item.hide ? [item] : []); }
    for (const list of this.core.own.values()) for (const { d } of list) if (d.k === "class" && d.form === "extension") put(this.classes.get(d)!);
    return all;
  }
  private extended(t: Maybe, name: string, lib: Lib): Member[] {
    if (!t || t.k === "any") return []; const fits: Array<{ c: Cls; env: Env; on: Maybe; sure: boolean }> = [];
    for (const c of this.helpers(lib).get(name) ?? []) { const on = this.type(c.d.on?.[0], this.frame(c)), fit = this.fits(t, on); if (fit === false) continue; const env: Env = new Map((c.d.g ?? []).map(g => [g, undefined])); this.learn(on, t, env); fits.push({ c, env, on, sure: fit === true }); }
    const sure = fits.filter(item => item.sure), list = sure.length ? sure : fits.length === 1 ? fits : []; if (!list.length) return [];
    // The closest one counts.
    const best = list.reduce((a, b) => this.fits(b.on, a.on) === true && this.fits(a.on, b.on) !== true ? b : a);
    return best.c.parts.get(name)!.filter(d => !(d.k === "fun" || d.k === "field") || !d.w?.includes("static")).map(d => ({ d, c: best.c, env: best.env }));
  }
  private id(c: Cls, d: { n: string; main?: true }): string | undefined { return c.id && (d.main ? c.id : `${c.id}.${d.n}`); }
  /** What asking for this part gives: the value of a field, or the function itself. */
  private value(list: Member[], write?: boolean): Maybe {
    const setter = (d: DMember) => d.k === "fun" && d.form === "set"; const one = list.find(({ d }) => setter(d) === Boolean(write)) ?? list[0]; if (!one) return undefined;
    return this.swap(this.of(one.d, one.c), one.env);
  }
  /** The type of a member as its class says it. */
  private of(d: DMember, c: Cls): Maybe {
    return this.once(d, () => {
      const s = this.frame(c);
      if (d.k === "entry") return { k: "cls", c, a: [] };
      if (d.k === "field") return d.t ? this.type(d.t, s) : d.x ? this.eval(d.x, this.place(c, d.w?.includes("static"))) : this.above(d.n, c);
      if (d.k === "new") return this.makes(d, c);
      if (d.form === "get") return d.r ? this.type(d.r, s) : this.above(d.n, c);
      if (d.form === "set") return this.type(d.p[0]?.t, s) ?? this.above(d.n, c);
      const above = d.r && d.p.every(one => one.t) ? undefined : this.above(d.n, c), t = this.kind(d, s) as Type & { k: "fn" };
      if (above?.k === "fn") { if (!d.r) t.r = above.r; for (const [at, one] of t.p.entries()) if (!one.t && !d.p[at].t) one.t = one.by ? above.p.find(item => item.n === one.n)?.t : above.p[at]?.t; }
      return t;
    });
  }
  /** What the same part is in a class above: Dart takes types that are left out from there. */
  private above(name: string, c: Cls): Maybe { for (const up of this.ups(c)) { const list = this.member(up, name, c.lib); if (list.length) return this.value(list); } return undefined; }
  private kind(d: DFun, s: Frame, into?: Set<string>): Type { const inner = this.generics(d.g, s); return { k: "fn", p: d.p.map(one => ({ n: one.n, t: this.type(one.t, inner, into), ...(one.by ? { by: true as const } : {}) })), r: this.type(d.r, inner, into), ...(d.g ? { g: d.g } : {}) }; }
  private self(c: Cls): Type { return { k: "cls", c, a: (c.d.g ?? []).map(g => ({ k: "par", g, ...(g.b ? { b: this.type(g.b, this.frame(c)) } : {}) })) }; }
  /** A constructor, as a function that gives the class back. */
  private makes(d: DMake | undefined, c: Cls): Type & { k: "fn" } {
    const s = this.frame(c); return { k: "fn", p: (d?.p ?? []).map(one => ({ n: one.n, t: this.handed(one, d!, c, s), ...(one.by ? { by: true as const } : {}) })), r: this.self(c), ...(c.d.g ? { g: c.d.g } : {}) };
  }
  private handed(one: DParam, d: DMake, c: Cls, s: Frame): Maybe {
    if (one.t) return this.type(one.t, s); if (one.own === "this") return this.value(this.near(c, one.n));
    if (one.own === "super") return this.guard(() => { const up = this.ups(c).find(t => t.k === "cls" && t.c.d === (c.d.up && this.base(c)?.d)) as (Type & { k: "cls" }) | undefined; const call = d.i?.map(x => x.k === "post" && x.x.k === "super" ? x.s[0].k === "sel" ? x.s[0].n : "constructor" : undefined).find(Boolean) ?? "constructor", make = up?.c.parts.get(call)?.find((item): item is DMake => item.k === "new"); if (!up || !make) return undefined; const place = one.by ? make.p.find(item => item.by && item.n === one.n) : make.p.filter(item => !item.by)[d.p.filter(item => !item.by && item.own === "super").indexOf(one)]; return place && this.swap(this.handed(place, make, up.c, this.frame(up.c)), this.env(up)); });
    return undefined;
  }
  private base(c: Cls): Cls | undefined { const t = c.d.up && this.type(c.d.up, this.frame(c)); return t?.k === "cls" ? t.c : undefined; }
  private near(c: Cls, name: string): Member[] { return (c.parts.get(name) ?? []).filter(d => d.k !== "new").map(d => ({ d, c, env: NONE })); }

  // Values

  private place(c: Cls | undefined, fixed?: boolean, lib?: Lib): Frame {
    if (!c) return { lib: lib! }; const s = this.frame(c), on = c.d.form === "extension" ? this.type(c.d.on?.[0], s) : this.self(c);
    return { ...s, ...(fixed ? { fixed: true } : on ? { self: on } : {}) };
  }
  private result(found: Found): Maybe { const { d } = found; if (d.k === "fun") return this.once(d, () => d.form === "get" ? this.type(d.r, { lib: found.lib }) : d.form === "set" ? this.type(d.p[0]?.t, { lib: found.lib }) : this.kind(d, { lib: found.lib })); if (d.k === "field") return this.once(d, () => d.t ? this.type(d.t, { lib: found.lib }) : d.x && this.eval(d.x, { lib: found.lib })); return undefined; }
  /** The class a name stands for, also through an alias. */
  private classy(found: Found): Thing { if (found.d.k === "class") return { c: this.classes.get(found.d)! }; const t = this.made(found, undefined); return t?.k === "cls" ? { c: t.c, ...(t.a.length ? { a: t.a, via: NONE } : {}) } : { t: undefined }; }
  private name(name: string, s: Frame, into?: Set<string>, write?: boolean): Thing | undefined {
    let checked: Type | undefined;
    for (let at: Frame | undefined = s; at; at = at.up) {
      checked ??= at.casts?.get(name);
      const local = at.names?.get(name); if (local) return { t: checked && !write ? checked : local.t };
      if (at.types?.has(name)) return { t: this.known("Type") };
      if (at.cls) {
        const own = this.near(at.cls, name); if (own.length) { this.use(this.id(at.cls, own[0].d), into); return { t: checked && !write ? checked : this.value(own, write) }; }
        // Extensions speak of what they extend.
        const lib = this.lexical(name, s, into, checked, write); if (lib) return lib;
        if (at.self) { const list = this.ask(at.self, name, s, into, write); if (list) return { t: checked && !write ? checked : list.t }; }
        return undefined;
      }
    }
    return this.lexical(name, s, into, checked, write);
  }
  private lexical(name: string, s: Frame, into: Set<string> | undefined, checked: Maybe, write?: boolean): Thing | undefined {
    const list = this.top(s.lib, name), found = list.find(({ d }) => !(d.k === "fun" && d.form && (d.form === "set") !== Boolean(write))) ?? list[0];
    if (found) { this.use(found.id, into); return found.d.k === "class" || found.d.k === "alias" ? this.classy(found) : { t: checked && !write ? checked : this.result(found) }; }
    const pre = s.lib.imports.filter(item => item.as === name); return pre.length ? { pre } : undefined;
  }
  /** A part of a value: its own, or one that an extension adds. */
  private ask(t: Maybe, name: string, s: Frame, into?: Set<string>, write?: boolean, after?: Cls): { t: Maybe } | undefined {
    if (!t || t.k === "any") return undefined;
    if (t.k === "rec") { const one = /^\$(\d+)$/.exec(name), field = one ? t.l.filter(item => !item.n)[Number(one[1]) - 1] : t.l.find(item => item.n === name); if (field) return { t: field.t }; }
    if (t.k === "fn" && name === "call") return { t };
    let list = this.member(t, name, s.lib, after); if (!list.length && !after) list = this.extended(t, name, s.lib); if (!list.length) return undefined;
    this.use(this.id(list[0].c, list[0].d), into); return { t: this.value(list, write) };
  }
  private eval(x: DExpr, s: Frame, want?: Maybe, into?: Set<string>): Maybe { return this.guard(() => this.read(x, s, want, into)); }
  private read(x: DExpr, s: Frame, want: Maybe, into?: Set<string>): Maybe {
    switch (x.k) {
      case "lit": return x.n === "int" && this.isNamed(want, "double") ? want : this.known(x.n);
      case "str": for (const one of x.x) this.eval(one, s, undefined, into); return this.known("String");
      case "id": case "post": case "new": case "dot": case "super": return this.plain(this.thing(x, s, want, into));
      case "this": for (let at: Frame | undefined = s; at; at = at.up) { const own = at.casts?.get("this") ?? at.self; if (own) return own; } return undefined;
      case "it": for (let at: Frame | undefined = s; at; at = at.up) if ("it" in at) return at.it; return undefined;
      case "cas": { const it = this.eval(x.x, s, want, into), inner: Frame = { up: s, lib: s.lib, it }; for (const one of x.l) this.eval(one, inner, undefined, into); return it; }
      case "list": { const hint = x.t ? this.type(x.t, s, into) : this.item(want), found = this.items(x.l, s, hint, undefined, into); return this.known("List", [hint && hint.k !== "par" ? hint : this.join(found.x) ?? hint]); }
      case "map": {
        const map = x.t?.length === 2 || !x.t && this.keyed(x.l) !== false && (this.keyed(x.l) || !this.item(want)), to = this.solid(want), over = to?.k === "cls" ? [...this.line(to)].find(one => this.isNamed(one, "Map")) : undefined;
        const k = x.t ? this.type(x.t[0], s, into) : map ? over?.a[0] : this.item(want), v = x.t?.[1] ? this.type(x.t[1], s, into) : over?.a[1], found = this.items(x.l, s, k, v, into);
        return map ? this.known("Map", [k ?? this.join(found.x), v ?? this.join(found.v)]) : this.known("Set", [k ?? this.join(found.x)]);
      }
      case "bin": return this.binary(x, s, want, into);
      case "un": {
        if (x.o === "!") { this.eval(x.x, s, undefined, into); return this.known("bool"); } const t = this.eval(x.x, s, want, into), o = x.o === "++" ? "+" : x.o === "--" ? "-" : x.o;
        if (this.isNamed(t, "int", "double", "num")) return t; const found = this.operator(t, o, s, into); return found?.k === "fn" ? found.r : found;
      }
      case "set": {
        const compound = x.o !== "=" && x.o !== "??="; if (compound) this.eval(x.l, s, undefined, into); const t = this.target(x.l, s, into), value = this.eval(x.x, s, compound ? undefined : t, into);
        if (compound) { const op = this.operator(t, x.o.slice(0, -1), s, into); return op?.k === "fn" ? op.r : t; }
        return x.o === "??=" ? t ?? value : value;
      }
      case "if": { this.eval(x.c, s, this.known("bool"), into); const { yes, no } = this.checked(x.c, s); return this.join([this.eval(x.t, this.with(s, yes), want, into), this.eval(x.e, this.with(s, no), want, into)]); }
      case "is": this.eval(x.x, s, undefined, into); this.type(x.t, s, into); return this.known("bool");
      case "as": this.eval(x.x, s, undefined, into); return this.type(x.t, s, into);
      case "wait": return this.waited(this.eval(x.x, s, want && this.known("Future", [want]), into));
      case "throw": this.eval(x.x, s, undefined, into); return this.known("Never");
      case "fun": return this.lambda(x.f, s, want, into);
      case "rec": { const to = this.solid(want); return { k: "rec", l: x.l.map((one, at) => ({ ...(one.n ? { n: one.n } : {}), t: this.eval(one.x, s, to?.k === "rec" ? (one.n ? to.l.find(item => item.n === one.n) : to.l[at])?.t : undefined, into) })) }; }
      case "switch": { const on = this.eval(x.x, s, undefined, into), list: Maybe[] = []; for (const one of x.c) { const inner = this.matched(one, on, x.x, s, into); list.push(this.eval(one.x, inner, want, into)); } return this.join(list); }
      default: return undefined;
    }
  }
  private keyed(l: DItem[]): boolean | undefined { for (const one of l) { if (one.k === "one") return Boolean(one.v); const inner = one.k === "all" ? undefined : this.keyed([one.t]); if (inner !== undefined) return inner; } return undefined; }
  private items(l: DItem[], s: Frame, k: Maybe, v: Maybe, into?: Set<string>): { x: Maybe[]; v: Maybe[] } {
    const found: { x: Maybe[]; v: Maybe[] } = { x: [], v: [] }, all = (item: DItem, at: Frame): void => {
      if (item.k === "one") { const t = this.eval(item.x, at, k, into); if (found.x.length < 12) found.x.push(t); if (item.v) { const t2 = this.eval(item.v, at, v, into); if (found.v.length < 12) found.v.push(t2); } }
      else if (item.k === "all") { const t = this.eval(item.x, at, undefined, into), one = this.item(t), whole = this.solid(t); if (one) found.x.push(one); else if (whole?.k === "cls") for (const up of this.line(whole)) if (this.isNamed(up, "Map")) { found.x.push(up.a[0]); found.v.push(up.a[1]); } }
      else if (item.k === "if") { const { yes, no } = this.condition(item, at, into); this.guard(() => all(item.t, yes)); if (item.e) this.guard(() => all(item.e!, no)); }
      else { const inner = this.loop(item.h, at, into); this.guard(() => all(item.t, inner)); }
    };
    for (const item of l) all(item, s); return found;
  }
  private operator(t: Maybe, name: string, s: Frame, into?: Set<string>): Maybe { return this.ask(t, name, s, into)?.t; }
  private binary(x: DExpr & { k: "bin" }, s: Frame, want: Maybe, into?: Set<string>): Maybe {
    // A long sum leans to the left. It is walked without going deeper for every part.
    const list: Array<DExpr & { k: "bin" }> = []; let at: DExpr = x; while (at.k === "bin" && at.o !== "&&" && at.o !== "||" && at.o !== "??") { list.push(at); at = at.x; }
    if (!list.length) {
      if (x.o === "??") { const l = this.eval(x.x, s, want, into), r = this.eval(x.y, s, want ?? l, into); return this.isNamed(l, "Null") ? r : this.join([l, r]) ?? l; }
      const chain: Array<DExpr & { k: "bin" }> = []; let one: DExpr = x; while (one.k === "bin" && one.o === x.o) { chain.push(one); one = one.x; }
      this.eval(one, s, this.known("bool"), into); let inner = s; let before: DExpr = one;
      for (const part of chain.reverse()) { const { yes, no } = this.checked(before, inner); inner = this.with(inner, x.o === "&&" ? yes : no); this.eval(part.y, inner, this.known("bool"), into); before = part.y; }
      return this.known("bool");
    }
    let t = this.eval(at, s, undefined, into), own: Cls | undefined; if (at.k === "super") for (let up: Frame | undefined = s; up && !own; up = up.up) own = up.cls;
    for (const one of list.reverse()) {
      const equal = one.o === "==" || one.o === "!=", op = this.ask(t, equal ? "==" : one.o, s, into, false, own)?.t, wants = op?.k === "fn" ? op.p[0]?.t : undefined, right = this.eval(one.y, s, equal ? t : wants, into); own = undefined;
      if (this.isNamed(t, "int", "num", "double") && ["+", "-", "*", "%"].includes(one.o)) t = this.isNamed(right, "double") ? right : t; else t = op?.k === "fn" ? op.r : ["==", "!=", "<", ">", "<=", ">="].includes(one.o) ? this.known("bool") : undefined;
    }
    return t;
  }
  /** Where a value is put. */
  private target(x: DExpr, s: Frame, into?: Set<string>): Maybe {
    if (x.k === "id") return this.plain(this.name(x.n, s, into, true));
    if (x.k === "post") { const last = x.s.at(-1)!, before: DExpr = x.s.length > 1 ? { k: "post", x: x.x, s: x.s.slice(0, -1) } : x.x; if (last.k === "sel") return this.plain(this.select(this.thing(before, s, undefined, into), last.n, s, into, true, before.k === "super")); if (last.k === "idx") { const t = this.eval(before, s, undefined, into), op = this.operator(t, "[]=", s, into); this.eval(last.x, s, op?.k === "fn" ? op.p[0]?.t : undefined, into); return op?.k === "fn" ? op.p[1]?.t : undefined; } }
    return this.eval(x, s, undefined, into);
  }
  private plain(thing: Thing | undefined): Maybe { if (!thing) return undefined; if ("make" in thing) { const t = this.makes(thing.make, thing.c); return thing.a?.length ? { ...this.swap({ ...t, g: undefined } as Type, new Map((thing.c.d.g ?? []).map((g, at) => [g, thing.a![at]]))) as Type } : t; } if ("t" in thing) return thing.t; return "c" in thing ? this.known("Type") : undefined; }
  private thing(x: DExpr, s: Frame, want: Maybe, into?: Set<string>): Thing | undefined {
    switch (x.k) {
      case "id": return this.name(x.n, s, into);
      case "super": for (let at: Frame | undefined = s; at; at = at.up) if (at.self) return { t: at.self }; return undefined;
      case "dot": { const to = this.solid(this.waited(want)); return to?.k === "cls" ? this.select({ c: to.c, ...(to.a.length ? { a: to.a } : {}) }, x.n === "new" ? "constructor" : x.n, s, into) : undefined; }
      case "new": return { t: this.creates(x, s, want, into) };
      case "post": {
        // `f(…)`: the last step may be given a hint, the ones before may not.
        const called = (at: number) => x.s[at]?.k === "call" || x.s[at]?.k === "types" && x.s[at + 1]?.k === "call";
        let thing = x.x.k === "dot" ? this.thing(x.x, s, want, into) : x.x.k === "id" ? this.quiet(target => this.name((x.x as { n: string }).n, s, target), called(0), into) : this.thing(x.x, s, undefined, into), above = x.x.k === "super", path = x.x.k === "id" ? x.x.n : x.x.k === "this" ? "this" : undefined;
        for (const [at, step] of x.s.entries()) {
          const last = at === x.s.length - 1;
          if (step.k === "sel") { const from = thing, over = above; thing = this.quiet(target => this.select(from, step.n, s, target, false, over), called(at + 1), into); path = path && `${path}.${step.n}`; const cast = path && this.cast(path, s); if (cast && thing && "t" in thing) thing = { t: cast }; }
          else { thing = this.step(thing, step, s, last ? want : undefined, into); path = undefined; }
          above = false;
        }
        return thing;
      }
      default: return { t: this.eval(x, s, want, into) };
    }
  }
  /** `Cart()` is a use of the constructor when there is one, and of the class otherwise. */
  private quiet(find: (into?: Set<string>) => Thing | undefined, called: boolean, into?: Set<string>): Thing | undefined {
    if (!called || !into) return find(into);
    const own = new Set<string>(), thing = find(own), make = thing && "c" in thing && !("make" in thing) && thing.c.parts.get("constructor")?.some(d => d.k === "new" && !d.main); for (const id of own) if (!make || id !== thing.c.id) into.add(id); return thing;
  }
  private cast(path: string, s: Frame): Type | undefined { for (let at: Frame | undefined = s; at; at = at.up) { const found = at.casts?.get(path); if (found) return found; } return undefined; }
  private select(thing: Thing | undefined, name: string, s: Frame, into?: Set<string>, write?: boolean, above?: boolean): Thing | undefined {
    if (!thing) return undefined;
    if ("pre" in thing) { const list = this.imported(thing.pre, name), found = list.find(({ d }) => !(d.k === "fun" && d.form && (d.form === "set") !== Boolean(write))) ?? list[0]; if (!found) { const core = this.core.own.get(name)?.[0]; return core && (core.d.k === "class" ? this.classy(core) : { t: this.result(core) }); } this.use(found.id, into); return found.d.k === "class" || found.d.k === "alias" ? this.classy(found) : { t: this.result(found) }; }
    if ("make" in thing) return this.ask(this.plain(thing), name, s, into);
    if ("c" in thing) {
      const { c } = thing, list = (c.parts.get(name === "new" ? "constructor" : name) ?? []).filter(d => d.k === "new" || d.k === "entry" || d.w?.includes("static"));
      if (name.startsWith("_") && c.lib !== s.lib) return undefined;
      const make = list.find((d): d is DMake => d.k === "new"); if (make) { this.use(this.id(c, make), into); return { make, c, ...(thing.a ? { a: thing.a } : {}) }; }
      if (name === "new") return { make: undefined, c, ...(thing.a ? { a: thing.a } : {}) };
      if (list.length) { this.use(this.id(c, list[0]), into); return { t: this.value(list.map(d => ({ d, c, env: NONE })), write) }; }
      if (c.d.form === "enum" && name === "values") return { t: this.known("List", [{ k: "cls", c, a: [] }]) };
      return this.ask(this.known("Type"), name, s, into);
    }
    if (above) { let own: Cls | undefined; for (let at: Frame | undefined = s; at && !own; at = at.up) own = at.cls; return this.ask(thing.t, name, s, into, write, own); }
    return this.ask(thing.t, name, s, into, write);
  }
  private step(thing: Thing | undefined, step: Exclude<DStep, { k: "sel" }>, s: Frame, want: Maybe, into?: Set<string>): Thing | undefined {
    if (step.k === "types") { const a = step.g.map(t => this.type(t, s, into)); if (thing && "c" in thing) return { ...thing, a }; if (thing && "t" in thing && thing.t?.k === "fn" && thing.t.g) { const { g, ...rest } = thing.t; return { t: this.swap(rest, new Map(g.map((one, at) => [one, a[at]]))) }; } return thing; }
    if (step.k === "inc") { const t = this.plain(thing); if (!this.isNamed(t, "int", "double", "num")) this.operator(t, "+", s, into); return { t }; }
    if (step.k === "idx") { const t = this.plain(thing), op = this.operator(t, "[]", s, into); this.eval(step.x, s, op?.k === "fn" ? op.p[0]?.t : undefined, into); return { t: op?.k === "fn" ? op.r : undefined }; }
    if (thing && "c" in thing) {
      const { c } = thing, make = "make" in thing ? thing.make : c.parts.get("constructor")?.find((d): d is DMake => d.k === "new"), a = step.g?.map(t => this.type(t, s, into)) ?? thing.a;
      // An extension can be named to say which one is meant.
      if (c.d.form === "extension") { const on = this.type(c.d.on?.[0], this.frame(c)), t = this.eval(step.a[0]?.x ?? { k: "sym" }, s, on, into); return { t: t ?? on }; }
      if (!("make" in thing) && make) this.use(this.id(c, make), into);
      return { t: this.apply(this.makes(make, c), step.a, a, s, want, into) };
    }
    let t = this.plain(thing); const solid = this.solid(t); if (solid?.k === "cls") t = this.value(this.member(solid, "call", s.lib)) ?? undefined;
    return { t: this.apply(t?.k === "fn" ? t : undefined, step.a, step.g?.map(one => this.type(one, s, into)), s, want, into) };
  }
  private creates(x: DExpr & { k: "new" }, s: Frame, want: Maybe, into?: Set<string>): Maybe {
    const { c, make, a } = this.maker(x.t, s, into); return c ? this.apply(this.makes(make, c), x.a, a, s, want, into) : this.apply(undefined, x.a, undefined, s, want, into);
  }
  /** `Cart`, `Cart.empty`, `shop.Cart.empty`: a class and one of its constructors. */
  private maker(t: DName, s: Frame, into?: Set<string>): { c?: Cls; make?: DMake; a?: Maybe[] } {
    const given = t.a?.map(one => this.type(one, s, into)); let found = this.named(t.n, s), name = "constructor";
    if (!found && t.n.includes(".")) { const cut = t.n.lastIndexOf("."); found = this.named(t.n.slice(0, cut), s); name = t.n.slice(cut + 1); }
    if (!found || "g" in found) return {}; const one = this.classy(found); if (!("c" in one)) { this.use(found.id, into); return {}; }
    const make = one.c.parts.get(name === "new" ? "constructor" : name)?.find((d): d is DMake => d.k === "new"), a = given ?? one.a;
    if (make && name === "constructor" && found.d.k === "class") this.use(this.id(one.c, make), into); else { this.use(found.id, into); if (make) this.use(this.id(one.c, make), into); }
    return { c: one.c, ...(make ? { make } : {}), ...(a ? { a } : {}) };
  }
  /** Calls a function: what is handed over tells the type parameters, and those tell what lambdas are given. */
  private apply(f: (Type & { k: "fn" }) | undefined, args: DArg[], given: Maybe[] | undefined, s: Frame, want: Maybe, into?: Set<string>): Maybe {
    if (!f) { for (const one of args) this.eval(one.x, s, undefined, into); return undefined; }
    const env: Env = new Map((f.g ?? []).map((g, at) => [g, given?.[at]])), list: Array<[DExpr, Maybe]> = []; let next = 0; const places = f.p.filter(one => !one.by);
    for (const one of args) list.push([one.x, one.n === undefined ? places[next++]?.t : f.p.find(item => item.by && item.n === one.n)?.t]);
    const open = !given && Boolean(f.g?.length); if (open && want && want.k !== "any") { const hint: Env = new Map([...env.keys()].map(g => [g, undefined])); this.learn(f.r, want, hint); for (const [g, t] of hint) if (t && t.k !== "par" && this.isNamed(t, "Object", "Null") === false) env.set(g, t); }
    const late: Array<[DExpr, Maybe]> = [], hint = (t: Maybe) => this.swap(t, env);
    for (const one of list) { if (one[0].k === "fun" && open) { late.push(one); continue; } const t = this.eval(one[0], s, hint(one[1]), into); if (open) this.learn(one[1], t, env); }
    for (const [x, to] of late) this.learn(to, this.eval(x, s, hint(to), into), env);
    for (const [g, t] of env) if (!t && g.b) env.set(g, undefined);
    return this.swap(f.r, env);
  }
  private lambda(f: DFun, s: Frame, want: Maybe, into?: Set<string>): Type {
    const inner = this.generics(f.g, s), to = this.solid(want), hint = to?.k === "fn" ? to : undefined, names = new Map<string, { t: Maybe }>(); let place = 0;
    const p = f.p.map(one => { const like = one.by ? hint?.p.find(item => item.by && item.n === one.n) : hint?.p.filter(item => !item.by)[place++]; if (one.x) this.eval(one.x, s, undefined, into); const t = one.t ? this.type(one.t, inner, into) : like?.t; if (one.n) names.set(one.n, { t }); return { n: one.n, t, ...(one.by ? { by: true as const } : {}) }; });
    const back: Maybe[] = [], wants = hint?.r && hint.r.k !== "any" ? f.later === "async" ? this.waited(hint.r) : hint.r : undefined, own: Frame = { up: inner, lib: s.lib, names, back, ...(wants ? { want: wants } : {}) };
    let r: Maybe; if (f.x) r = this.eval(f.x, own, wants, into); else if (f.b) { this.block(f.b, own, into); r = this.join(back); }
    const kind = f.later === "async" ? "Future" : f.later === "async*" ? "Stream" : f.later === "sync*" ? "Iterable" : undefined;
    if (f.r) r = this.type(f.r, inner, into); else if (kind) r = this.known(kind, [f.later === "async" ? this.waited(r) : r]); return { k: "fn", p, r, ...(f.g ? { g: f.g } : {}) };
  }

  // Checks

  private with(s: Frame, casts: Map<string, Type>): Frame { return casts.size ? { up: s, lib: s.lib, casts } : s; }
  private path(x: DExpr): string | undefined { if (x.k === "id") return x.n; if (x.k === "this") return "this"; if (x.k === "post" && x.s.every(one => one.k === "sel")) { const head = this.path(x.x); return head && [head, ...x.s.map(one => (one as { n: string }).n)].join("."); } return undefined; }
  /** What a check says about names, when it holds and when it does not. */
  private checked(c: DExpr, s: Frame): { yes: Map<string, Type>; no: Map<string, Type> } {
    const yes = new Map<string, Type>(), no = new Map<string, Type>();
    this.guard(() => {
      if (c.k === "is") { const path = this.path(c.x), t = this.type(c.t, s); if (path && t) { const old = this.eval(c.x, s); if (!old || old.k === "any" || this.fits(old, t) !== true || this.fits(t, old) === true) (c.not ? no : yes).set(path, t); } }
      else if (c.k === "un" && c.o === "!") { const inner = this.checked(c.x, s); for (const [n, t] of inner.no) yes.set(n, t); for (const [n, t] of inner.yes) no.set(n, t); }
      else if (c.k === "bin" && (c.o === "&&" || c.o === "||")) { const l = this.checked(c.x, s), r = this.checked(c.y, s), to = c.o === "&&" ? "yes" : "no", into = c.o === "&&" ? yes : no; for (const [n, t] of [...l[to], ...r[to]]) into.set(n, t); }
    });
    return { yes, no };
  }
  private condition(x: { c: DExpr; p?: DPattern; w?: DExpr }, s: Frame, into?: Set<string>): { yes: Frame; no: Frame; casts?: Map<string, Type> } {
    if (x.p) { const on = this.eval(x.c, s, undefined, into); return { yes: this.matched(x, on, x.c, s, into), no: s }; }
    this.eval(x.c, s, this.known("bool"), into); const { yes, no } = this.checked(x.c, s); return { yes: this.with(s, yes), no: this.with(s, no), casts: no };
  }
  private matched(one: DCase, on: Maybe, x: DExpr | undefined, s: Frame, into?: Set<string>): Frame {
    const names = new Map<string, { t: Maybe }>(), casts = new Map<string, Type>(); if (one.p) { const t = this.pattern(one.p, on, names, s, into), path = x && this.path(x); if (path && t && t !== on) casts.set(path, t); }
    const inner: Frame = { up: s, lib: s.lib, names, ...(casts.size ? { casts } : {}) }; if (one.w) { this.eval(one.w, inner, this.known("bool"), into); return this.with(inner, this.checked(one.w, inner).yes); } return inner;
  }
  /** Reads a pattern: the names it makes, and the type that the value has when it fits. */
  private pattern(p: DPattern, on: Maybe, names: Map<string, { t: Maybe }>, s: Frame, into?: Set<string>): Maybe {
    return this.guard((): Maybe => {
      switch (p.k) {
        case "var": { const t = p.t ? this.type(p.t, s, into) : on; if (p.n !== "_") names.set(p.n, { t }); return t; }
        case "type": return this.type(p.t, s, into);
        case "obj": {
          let t = this.type(p.t, s, into); const known = this.solid(t); if (known?.k === "cls" && !known.a.length && known.c.d.g) { const env: Env = new Map(known.c.d.g.map(g => [g, undefined])), full = this.self(known.c), up = this.solid(on); if (up?.k === "cls") for (const one of this.line(full as Type & { k: "cls" })) if (one.c === up.c) for (const [at, a] of one.a.entries()) this.learn(a, up.a[at], env); t = this.swap(full, env); }
          for (const one of p.f) this.pattern(one.p, one.n ? this.ask(t, one.n, s, into)?.t : undefined, names, s, into); return t;
        }
        case "rec": { const t = this.solid(on); let at = 0; for (const one of p.f) this.pattern(one.p, t?.k === "rec" ? (one.n ? t.l.find(item => item.n === one.n) : t.l.filter(item => !item.n)[at])?.t : undefined, names, s, into), at += one.n ? 0 : 1; return on; }
        case "list": { const t = p.t ? this.type(p.t, s, into) : this.item(on); for (const one of p.l) this.pattern(one, one.k === "rest" ? this.known("List", [t]) : t, names, s, into); return on; }
        case "map": { const t = this.solid(on), v = t?.k === "cls" ? [...this.line(t)].find(one => this.isNamed(one, "Map"))?.a[1] : undefined; for (const [x, one] of p.l) { this.eval(x, s, undefined, into); this.pattern(one, v, names, s, into); } return on; }
        case "is": this.eval(p.x, s, on, into); return on;
        case "both": { let t = on; for (const one of p.l) t = this.pattern(one, t, names, s, into) ?? t; return t; }
        case "any": for (const one of p.l) this.pattern(one, on, names, s, into); return on;
        case "as": { const t = this.type(p.t, s, into); this.pattern(p.p, t, names, s, into); return t; }
        case "rest": if (p.p) this.pattern(p.p, on, names, s, into); return on;
      }
    });
  }

  // Statements

  private loop(h: DLoop, s: Frame, into?: Set<string>): Frame {
    const names = new Map<string, { t: Maybe }>(), inner: Frame = { up: s, lib: s.lib, names };
    if (h.in) { const own = h.t ? this.type(h.t, s, into) : undefined, t = this.item(this.eval(h.in, s, own && this.known(h.wait ? "Stream" : "Iterable", [own]), into), h.wait); if (h.p) this.pattern(h.p, t, names, s, into); else if (h.old) this.name(h.n!, s, into, true); else names.set(h.n!, { t: own ?? t }); return inner; }
    this.block(h.i ?? [], inner, into); if (h.c) this.eval(h.c, inner, undefined, into); const own = h.c ? this.with(inner, this.checked(h.c, inner).yes) : inner; for (const x of h.u ?? []) this.eval(x, own, undefined, into); return own;
  }
  /** Whether nothing runs behind this statement. */
  private ends(one: DStatement | undefined): boolean { if (!one) return false; if (one.k === "return" || one.k === "jump") return true; if (one.k === "x") return one.x.k === "throw" || one.x.k === "lit" && one.x.n === "Never"; if (one.k === "block") return this.ends(one.b.at(-1)); if (one.k === "if") return this.ends(one.t) && this.ends(one.e); return false; }
  private block(list: DStatement[], s: Frame, into?: Set<string>): void {
    s.names ??= new Map(); const { names } = s;
    for (const one of list) if (one.k === "own") names.set(one.d.n, { t: this.kind(one.d, s) });
    for (const one of list) this.guard(() => this.statement(one, s, into));
  }
  private inner(one: DStatement, s: Frame, into?: Set<string>): void { this.guard(() => this.statement(one, { up: s, lib: s.lib, names: new Map() }, into)); }
  private statement(one: DStatement, s: Frame, into?: Set<string>): void {
    const forget = (x: DExpr) => { if (x.k === "set" && x.l.k === "id") for (let at: Frame | undefined = s; at; at = at.up) { if (at.casts?.has(x.l.n)) (at.casts = new Map(at.casts)).delete(x.l.n); if (at.names?.has(x.l.n)) break; } };
    switch (one.k) {
      case "x": this.eval(one.x, s, undefined, into); forget(one.x); return;
      case "val": { const t = this.type(one.t, s, into), value = one.x && this.eval(one.x, s, t, into); s.names!.set(one.n, { t: t ?? value }); return; }
      case "apart": this.pattern(one.p, this.eval(one.x, s, undefined, into), s.names!, s, into); return;
      case "own": { const f = this.lambda(one.d, s, undefined, into); s.names!.set(one.d.n, { t: f }); return; }
      case "block": this.block(one.b, { up: s, lib: s.lib, names: new Map() }, into); return;
      case "if": {
        const { yes, no, casts } = this.condition(one, s, into); this.inner(one.t, yes, into); if (one.e) this.inner(one.e, no, into);
        // `if (x is! Cart) return;` says something about everything that follows.
        const rest = this.ends(one.t) ? casts : one.e && this.ends(one.e) && !one.p ? this.checked(one.c, s).yes : undefined; if (rest?.size) s.casts = new Map([...s.casts ?? [], ...rest]); return;
      }
      case "for": this.inner(one.s, this.loop(one.h, s, into), into); return;
      case "while": { const { yes, casts } = this.condition({ c: one.c }, s, into); this.inner(one.s, one.first ? s : yes, into); if (casts?.size) s.casts = new Map([...s.casts ?? [], ...casts]); return; }
      case "switch": { const on = this.eval(one.x, s, undefined, into); for (const part of one.c) { let inner: Frame = s; for (const item of part.on) { const own = this.matched(item, on, part.on.length === 1 ? one.x : undefined, s, into); inner = inner === s ? own : inner; } this.guard(() => this.block(part.b, { up: inner, lib: s.lib, names: new Map() }, into)); } return; }
      case "try": this.inner(one.b, s, into); for (const part of one.c) { const t = part.t ? this.type(part.t, s, into) : this.known("Object"), names = new Map<string, { t: Maybe }>(); if (part.n?.[0]) names.set(part.n[0], { t }); if (part.n?.[1]) names.set(part.n[1], { t: this.known("StackTrace") }); this.inner(part.b, { up: s, lib: s.lib, names }, into); } if (one.f) this.inner(one.f, s, into); return;
      case "return": case "yield": { let to: Frame | undefined = s; while (to && !to.back) to = to.up; const t = one.x && this.eval(one.x, s, one.all ? undefined : to?.want, into); to?.back?.push(one.k === "yield" && one.all ? this.item(t) ?? this.item(t, true) : one.x ? t : this.known("Null")); return; }
      default:
    }
  }

  // Definitions

  private marks(m: DMark[] | undefined, s: Frame, into: Set<string>): void {
    for (const one of m ?? []) { if (one.a) { this.creates({ k: "new", t: one.t, a: one.a }, s, undefined, into); continue; } const [head, ...rest] = one.t.n.split("."); this.eval(rest.length ? { k: "post", x: { k: "id", n: head }, s: rest.map(n => ({ k: "sel", n })) } : { k: "id", n: head }, s, undefined, into); }
  }
  private params(p: DParam[], s: Frame, names: Map<string, { t: Maybe }>, into: Set<string>, like?: (one: DParam, at: number) => Maybe): void { for (const [at, one] of p.entries()) { const t = (one.t && this.type(one.t, s, into)) ?? like?.(one, at); names.set(one.n, { t }); if (one.x) this.eval(one.x, s, t, into); } }
  private bounds(g: DGeneric[] | undefined, s: Frame, into: Set<string>): void { for (const one of g ?? []) this.type(one.b, s, into); }
  private function(d: DFun, s: Frame, into: Set<string>, own?: Maybe): void {
    const inner = this.generics(d.g, s), names = new Map<string, { t: Maybe }>(), kind = own?.k === "fn" ? own : undefined; this.bounds(d.g, inner, into); const back = this.type(d.r, inner, into) ?? kind?.r;
    this.params(d.p, inner, names, into, d.form === "set" ? () => own : (_, at) => kind?.p[at]?.t);
    const wants = d.form === "get" ? back ?? own : back, want = d.later === "async" ? this.waited(wants) : d.later ? this.item(wants, d.later === "async*") : wants, frame: Frame = { up: inner, lib: s.lib, names, back: [], ...(want && want.k !== "any" ? { want } : {}) };
    if (d.x) this.eval(d.x, frame, frame.want, into); else if (d.b) this.block(d.b, frame, into);
  }
  /** Where the first value of a field is worked out. The constructor next to the name of the type gives it its parameters. */
  private start(c: Cls, fixed?: boolean): Frame {
    const s = this.place(c, true), main = fixed ? undefined : c.d.d.find((d): d is DMake => d.k === "new" && !!d.main); if (!main) return s;
    return { up: s, lib: s.lib, names: new Map(main.p.map(one => [one.n, { t: this.handed(one, main, c, s) }])) };
  }
  private work(file: string, work: DWork, into: Set<string>): void {
    this.depth = 0; const lib = this.libs.get(file)!, c = work.in && this.classes.get(work.in), { d } = work;
    if (d.k === "class") { const own = this.classes.get(d)!, s = this.frame(own); this.marks(d.m, s, into); this.bounds(d.g, s, into); for (const t of [d.up, ...d.with ?? [], ...d.as ?? [], ...d.on ?? []]) this.type(t, s, into); return; }
    if (d.k === "alias") { const s = this.generics(d.g, { lib }); this.marks(d.m, s, into); this.bounds(d.g, s, into); this.type(d.t, s, into); return; }
    const fixed = "w" in d && d.w?.includes("static"), s = c ? this.place(c, fixed) : { lib }; this.marks(d.m, s, into);
    if (d.k === "field") { const t = this.type(d.t, s, into); if (d.x) this.eval(d.x, d.w?.includes("late") || !c ? s : this.start(c, fixed), t ?? (c && this.above(d.n, c)), into); return; }
    if (d.k === "fun") { this.function(d, s, into, c && this.of(d, c)); return; }
    if (d.k === "entry") { const own = c!, make = own.parts.get(d.c ?? "constructor")?.find((item): item is DMake => item.k === "new"); this.use(make ? this.id(own, make) : own.id, into); this.apply(this.makes(make, own), d.a ?? [], d.g?.map(t => this.type(t, s, into)), this.place(own, true), undefined, into); return; }
    const own = c!, names = new Map<string, { t: Maybe }>(); for (const one of d.p) { const t = this.handed(one, d, own, s); this.type(one.t, s, into); if (one.own === "this") this.use(own.parts.get(one.n)?.some(item => item.k === "field") ? this.id(own, one) : undefined, into); if (one.x) this.eval(one.x, s, t, into); names.set(one.n, { t }); }
    if (d.to) { const { c: to, make } = this.maker(d.to, s, into); void to; void make; }
    const start: Frame = { up: { ...s, self: undefined }, lib, names };
    for (const x of d.i ?? []) {
      if (x.k === "set") { const n = x.l.k === "id" ? x.l.n : x.l.k === "post" && x.l.s[0]?.k === "sel" ? x.l.s[0].n : undefined, to = n === undefined ? [] : this.near(own, n); if (to.length) this.use(this.id(own, to[0].d), into); this.eval(x.x, start, this.value(to), into); continue; }
      const first = x.k === "post" ? x.x.k : undefined;
      if (x.k === "post" && (first === "super" || first === "this")) { const n = x.s[0].k === "sel" ? x.s[0].n : "constructor", up = first === "this" ? this.self(own) : this.ups(own).find((t): t is Type & { k: "cls" } => t.k === "cls" && t.c === this.base(own)), to = up?.k === "cls" ? up : undefined, make = to?.c.parts.get(n)?.find((item): item is DMake => item.k === "new"), call = x.s.find((step): step is DStep & { k: "call" } => step.k === "call"); if (make) this.use(this.id(to!.c, make), into); this.apply(to && { ...this.swap(this.makes(make, to.c), this.env(to)) as Type & { k: "fn" }, g: undefined }, call?.a ?? [], undefined, start, undefined, into); continue; }
      this.eval(x, start, undefined, into);
    }
    const body: Frame = { up: s, lib, names: new Map([...names].filter(([n]) => !d.p.some(one => one.n === n && one.own === "this"))), back: [] };
    if (d.x) this.eval(d.x, body, this.self(own), into); else if (d.b) this.block(d.b, body, into);
  }
  /** The definitions that one definition uses, as `file\0name`. */
  uses(file: string, name: string): Set<string> {
    const facts = this.files.get(file)!, list = facts.chains.get(name); if (!list) return new Set();
    return answered(facts, this.project, name, into => { for (const work of list) this.work(file, work, into); });
  }
}
let kept: DartFacts | undefined;
const library = (): DartFacts => kept ??= readDartFile(DART_LIBRARY)!.facts;
