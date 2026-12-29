// What the names in Go code mean: which definition, which field or method, and what type a value has. Works on what `goflow.ts` read.
import { answered } from "./classes.js";
import { digest } from "./facts.js";
import type { GoDecl, GoExpr, GoFacts, GoMethod, GoType } from "./goflow.js";

/** One definition of a package. The same name can be defined again for another system. */
interface Decl { file: string; name: string; d: GoDecl; space: Space }
interface Space { folder: string; decls: Map<string, Decl[]>; methods: Map<string, Map<string, Array<{ file: string; m: GoMethod }>>> }
type Env = Map<string, Type | undefined>;
/** Where a type is written: names in it mean what they mean there. */
interface Seen { file: string; env?: Env }
type Type =
  | { k: "named"; d: Decl; a: Array<Type | undefined> } | { k: "basic"; n: string } | { k: "ext"; n: string; a: Array<Type | undefined> }
  | { k: "ptr" | "list" | "chan"; e?: Type } | { k: "map"; key?: Type; e?: Type } | { k: "tuple"; l: Array<Type | undefined> }
  | { k: "func"; t: GoType & { k: "func" }; s: Seen; tp?: GoDecl["tp"] }
  | { k: "struct"; t: GoType & { k: "struct" }; s: Seen } | { k: "face"; t: GoType & { k: "face" }; s: Seen } | { k: "union"; t: GoType & { k: "union" }; s: Seen }
  | { k: "param"; t: GoType & { k: "param" }; s: Seen } | { k: "local"; t: GoType & { k: "local" }; s: Seen };
/** What an expression is. `type` means the type itself, as in `Item{}`. */
interface Value { r?: Type; type?: true; pkg?: Space; /** A package or a name from outside. */ out?: string; builtin?: string }

const MAX_DEPTH = 60, MAX_LEVELS = 8;
const BASIC = new Set("bool byte rune string int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 uintptr float32 float64 complex64 complex128 error any comparable".split(" "));
const BUILTIN = new Set("append cap clear close complex copy delete imag len make max min new panic print println real recover".split(" "));
const SAME = new Set("Clone Compact CompactFunc Delete DeleteFunc Insert Replace Grow Clip Concat Repeat".split(" ")), ONE = new Set("Max MaxFunc Min MinFunc".split(" "));
const basic = (n: string): Type => ({ k: "basic", n });
const folderOf = (file: string) => file.slice(0, Math.max(0, file.lastIndexOf("/")));

export class GoIndex {
  private readonly files = new Map<string, GoFacts>();
  private readonly spaces = new Map<string, Space>();
  private readonly imports = new Map<string, Map<string, { space?: Space; path: string }>>();
  private readonly dots = new Map<string, Space[]>();
  private readonly project: string;
  /** What expressions are, for as long as this reading of the project lasts. */
  private readonly known = new WeakMap<GoExpr, Value | null>();
  private depth = 0;

  /** `find` says in which file, and so in which folder, an imported package is. */
  constructor(files: Array<[string, GoFacts]>, find: (file: string, reference: { specifier: string; line: number }) => string | undefined) {
    const parts: string[] = [];
    for (const [file, facts] of files) {
      this.files.set(file, facts);
      const space = this.space(folderOf(file), facts.package);
      for (const [name, d] of facts.decls) { const own = { file, name, d, space }, list = space.decls.get(name); if (list) list.push(own); else space.decls.set(name, [own]); }
      for (const m of facts.methods) { let of = space.methods.get(m.of); if (!of) space.methods.set(m.of, of = new Map()); const list = of.get(m.n); if (list) list.push({ file, m }); else of.set(m.n, [{ file, m }]); }
    }
    const folders = new Map<string, Space[]>(), found = new Map<string, string | undefined>();
    for (const space of this.spaces.values()) folders.set(space.folder, [...(folders.get(space.folder) ?? []), space]);
    for (const [file, facts] of files) {
      const own = new Map<string, { space?: Space; path: string }>(), paths: string[] = [];
      for (const { path, line, n } of facts.imports) {
        if (!found.has(path)) found.set(path, find(file, { specifier: path, line }));
        const target = found.get(path), name = target && this.files.get(target)?.package, space = target === undefined ? undefined : folders.get(folderOf(target))?.find(item => item === this.spaces.get(`${folderOf(target)}\0${name}`));
        paths.push(target === undefined ? "" : folderOf(target));
        if (n === "." && space) { this.dots.set(file, [...(this.dots.get(file) ?? []), space]); continue; }
        const last = path.replace(/\/v\d+$/, "").split("/").at(-1)!.replace(/\.v\d+$/, "");
        own.set(n ?? name ?? last.replace(/^go-|-go$|\.go$/g, "").replaceAll("-", "_"), { ...(space ? { space } : {}), path });
      }
      this.imports.set(file, own); parts.push(`${file}\0${facts.shape}\0${paths.join("\0")}`);
    }
    this.project = files.length ? digest(parts.join("\n")) : "";
  }
  private space(folder: string, name: string): Space { const key = `${folder}\0${name}`; let space = this.spaces.get(key); if (!space) this.spaces.set(key, space = { folder, decls: new Map(), methods: new Map() }); return space; }

  /** Of several definitions, those that can be built together with this file. */
  private fitting<T extends { file: string }>(list: T[], file: string): T[] {
    if (list.length < 2) return list;
    const own = this.files.get(file)!.systems, fits = own ? list.filter(item => this.files.get(item.file)!.systems & own) : [];
    return fits.length ? fits : list;
  }
  private lookup(file: string, name: string): Decl[] | undefined {
    const list = this.space(folderOf(file), this.files.get(file)!.package).decls.get(name) ?? this.dots.get(file)?.map(space => /^\p{Lu}/u.test(name) ? space.decls.get(name) : undefined).find(Boolean);
    return list && this.fitting(list, file);
  }
  private inPackage(space: Space, file: string, name: string): Decl[] | undefined { const list = space.decls.get(name); return list && this.fitting(list, file); }

  // Types

  private typed(d: Decl, a: Array<Type | undefined> = []): Type | undefined {
    if (d.d.k !== "type") return undefined;
    if (d.d.alias) return this.guard(() => this.type(d.d.t!, { file: d.file, env: this.envOf(d.d.tp?.map(item => item.n), a) }));
    return { k: "named", d, a };
  }
  private envOf(names: string[] | undefined, a: Array<Type | undefined>): Env { return new Map((names ?? []).map((n, at) => [n, a[at]])); }
  private guard<T>(run: () => T): T | undefined { if (this.depth >= MAX_DEPTH) return undefined; this.depth += 1; try { return run(); } finally { this.depth -= 1; } }
  private type(t: GoType, s: Seen): Type | undefined {
    return this.guard((): Type | undefined => {
      switch (t.k) {
        case "n": {
          const a = (t.a ?? []).map(item => this.type(item, s));
          if (t.p) { const from = this.imports.get(s.file)?.get(t.p); if (!from) return undefined; const [d] = from.space ? this.inPackage(from.space, s.file, t.n) ?? [] : []; return d ? this.typed(d, a) : from.space ? undefined : { k: "ext", n: `${from.path}.${t.n}`, a }; }
          const [d] = this.lookup(s.file, t.n) ?? [];
          return d ? this.typed(d, a) : BASIC.has(t.n) ? basic(t.n) : undefined;
        }
        case "ptr": case "list": case "chan": return { k: t.k, ...this.inner(t.e, s) };
        case "map": { const key = this.type(t.key, s); return { k: "map", ...(key ? { key } : {}), ...this.inner(t.e, s) }; }
        case "param": return s.env?.has(t.n) ? s.env.get(t.n) : { k: "param", t, s };
        default: return { k: t.k, t, s } as Type;
      }
    });
  }
  private inner(t: GoType, s: Seen): { e?: Type } { const e = this.type(t, s); return e ? { e } : {}; }
  /** What a type parameter must fulfil. */
  private bound(r: Type & { k: "param" }): Type | undefined {
    if (r.t.c) return this.type(r.t.c, r.s);
    const [of] = r.t.of ? this.lookup(r.s.file, r.t.of) ?? [] : [], param = of?.d.tp?.[r.t.i!];
    return param && this.type(param.c, { file: of!.file });
  }
  /** What a type is made of. */
  private under(r: Type | undefined): Type | undefined {
    for (let turn = 0; r && turn < MAX_LEVELS * 2; turn += 1) {
      if (r.k === "named") { const { d, a } = r; r = this.type(d.d.t!, { file: d.file, env: this.envOf(d.d.tp?.map(item => item.n), a) }); }
      else if (r.k === "local") { if (!r.t.u) return undefined; r = this.type(r.t.u, r.s); }
      else if (r.k === "param") { const c = this.under(this.bound(r)); if (c?.k === "face" && !c.t.m.length && c.t.e.length === 1) r = this.type(c.t.e[0], c.s); else return c?.k === "union" ? this.under(this.type(c.t.l[0], c.s)) : c; }
      else return r;
    }
    return undefined;
  }
  private pointee(r: Type | undefined): Type | undefined { if (r?.k === "ptr") return r.e; if (r?.k === "named" || r?.k === "local") { const u = this.under(r); if (u?.k === "ptr") return u.e; } return r; }

  /** A field or a method, also one that an embedded type brings along. The nearest wins. */
  private member(start: Type | undefined, name: string, file: string, into?: Set<string>): Type | undefined | null {
    let level = [this.pointee(start)], outside = false; const seen = new Set<unknown>();
    for (let turn = 0; level.length && turn < MAX_LEVELS; turn += 1) {
      const next: Array<Type | undefined> = [];
      for (const r of level) {
        if (!r) { outside = true; continue; }
        if (r.k === "ext" || r.k === "basic") { outside = true; continue; }
        if (r.k === "named") {
          if (seen.has(r.d)) continue; seen.add(r.d);
          const list = r.d.space.methods.get(r.d.name)?.get(name);
          if (list) { const fits = this.fitting(list, file); if (into) for (const item of fits) into.add(`${item.file}\0${item.m.of}.${name}`); const [{ file: at, m }] = fits; return this.type(m.t, { file: at, env: this.envOf(m.rp, r.a) }); }
        }
        const u: Type | undefined = r.k === "param" ? this.bound(r) : this.under(r);
        if (r.k === "param" && u?.k === "named") { next.unshift(u); continue; }
        if (u?.k === "struct") {
          if (seen.has(u.t) && r.k !== "named") continue; seen.add(u.t);
          const field = u.t.f.find(item => item.n === name);
          if (field) { if (into && u.t.at) this.part(u.s.file, u.t, name, into); return this.type(field.t, u.s); }
          for (const item of u.t.f) if (item.e) next.push(this.pointee(this.type(item.t, u.s)));
        } else if (u?.k === "face") {
          if (seen.has(u.t) && r.k !== "named") continue; seen.add(u.t);
          const method = u.t.m.find(item => item.n === name);
          if (method) { if (into && u.t.at) this.part(u.s.file, u.t, name, into); return this.type(method.t, u.s); }
          for (const item of u.t.e) next.push(this.pointee(this.type(item, u.s)));
        } else if (!u || u.k === "ext") outside = true;
      }
      level = next;
    }
    return outside ? null : undefined;
  }
  /** The definition of a field: a part of its type, or, in a type without a name, the definition around it. What a function declares for itself is no part of anything. */
  private part(file: string, t: GoType & { k: "struct" | "face" }, name: string, into: Set<string>): void {
    if (t.top) { into.add(`${file}\0${t.at}.${name}`); return; }
    const [top, second] = t.at.split("."), facts = this.files.get(file)!, own = facts.decls.get(top);
    if (own && own.k !== "func" && (!second || own.k === "type" && !facts.methods.some(item => item.of === top && item.n === second))) into.add(`${file}\0${t.at}`);
  }

  // Uses

  private add(list: Decl[], into?: Set<string>): void { if (into) for (const { file, name } of list) into.add(`${file}\0${name}`); }
  private mention(t: GoType, s: Seen, into: Set<string>): void {
    this.guard(() => {
      switch (t.k) {
        case "n": { const from = t.p ? this.imports.get(s.file)?.get(t.p) : undefined, list = t.p ? from?.space && this.inPackage(from.space, s.file, t.n) : this.lookup(s.file, t.n); if (list) this.add(list, into); for (const item of t.a ?? []) this.mention(item, s, into); return; }
        case "ptr": case "list": case "chan": this.mention(t.e, s, into); return;
        case "map": this.mention(t.key, s, into); this.mention(t.e, s, into); return;
        case "func": for (const item of [...t.p, ...t.r]) this.mention(item, s, into); return;
        case "struct": for (const item of t.f) this.mention(item.t, s, into); return;
        case "face": for (const item of t.m) this.mention(item.t, s, into); for (const item of t.e) this.mention(item, s, into); return;
        case "union": for (const item of t.l) this.mention(item, s, into);
      }
    });
  }
  private value(d: Decl): Type | undefined {
    if (d.d.k === "func") return { k: "func", t: d.d.t as GoType & { k: "func" }, s: { file: d.file }, ...(d.d.tp ? { tp: d.d.tp } : {}) };
    if (d.d.t) return this.type(d.d.t, { file: d.file });
    const x = d.d.x && this.quiet(d.d.x, d.file);
    return d.d.i === undefined ? x : this.result(x, d.d.i);
  }
  private result(r: Type | undefined, i: number): Type | undefined { return r?.k === "tuple" ? r.l[i] : i === 0 ? r : basic("bool"); }
  private quiet(x: GoExpr, file: string): Type | undefined {
    const before = this.known.get(x);
    if (before !== undefined) return before?.r;
    this.known.set(x, null); // A value that is made from itself ends here.
    const value = this.guard(() => this.eval(x, file)); this.known.set(x, value ?? null);
    return value?.r;
  }
  private meaning(list: Decl[] | undefined, into?: Set<string>): Value | undefined {
    if (!list?.length) return undefined;
    this.add(list, into);
    const [d] = list, r = d.d.k === "type" ? this.typed(d) : this.value(d);
    return { ...(r ? { r } : {}), ...(d.d.k === "type" ? { type: true } : {}) };
  }
  private of(r: Type | undefined): Value { return r ? { r } : {}; }

  /** What an expression is. With `into`, everything it names is written down. */
  private eval(x: GoExpr, file: string, into?: Set<string>): Value {
    return this.guard((): Value => {
      const s: Seen = { file }, go = (item: GoExpr) => this.eval(item, file, into);
      switch (x.k) {
        case "basic": return { r: basic(x.n) };
        case "loc": return x.x ? this.of(this.quiet(x.x, file)) : {};
        case "id": {
          // An import comes first: a definition with the same name can only be in a file that is not built together with this one.
          const from = this.imports.get(file)!.get(x.n); if (from) return from.space ? { pkg: from.space } : { out: from.path };
          const found = this.meaning(this.lookup(file, x.n), into); if (found) return found;
          return BASIC.has(x.n) ? { r: basic(x.n), type: true } : BUILTIN.has(x.n) ? { builtin: x.n } : x.n === "true" || x.n === "false" ? { r: basic("bool") } : x.n === "iota" ? { r: basic("int") } : {};
        }
        case "type": if (into) this.mention(x.t, s, into); return { ...this.of(this.type(x.t, s)), type: true };
        case "typed": return this.of(this.type(x.t, s));
        case "as": go(x.x); if (into) this.mention(x.t, s, into); return this.of(this.type(x.t, s));
        case "of": return this.of(this.quiet(x.x, file) ?? this.eval(x.x, file).r);
        case "same": return this.of(go(x.x).r);
        case "sel": {
          const from = go(x.x);
          if (from.pkg) return this.meaning(this.inPackage(from.pkg, file, x.n), into) ?? {};
          if (from.out) return { out: `${from.out}.${x.n}` };
          const found = from.r && this.member(from.r, x.n, file, into);
          return this.of(found ?? (found === null ? this.library(from.r!, x.n) : undefined));
        }
        case "star": { const from = go(x.x); return from.type ? { r: { k: "ptr", ...(from.r ? { e: from.r } : {}) }, type: true } : this.of(from.r && from.r.k !== "basic" && this.pointee(from.r) !== from.r ? this.pointee(from.r) : undefined); }
        case "addr": { const { r } = go(x.x); return r ? { r: { k: "ptr", e: r } } : {}; }
        case "recv": { const r = this.under(go(x.x).r); return this.of(r?.k === "chan" ? r.e : undefined); }
        case "bin": { const all = x.l.map(item => go(item).r); return x.bool ? { r: basic("bool") } : this.of(all.find(r => r && r.k !== "basic") ?? all.find(Boolean)); }
        case "res": return this.of(this.result(go(x.x).r, x.i));
        case "each": return this.of(this.each(go(x.x).r, x.i));
        case "idx": return this.index(x, file, into);
        case "call": return this.call(x, file, into);
        case "lit": { const made = x.t ? go(x.t).r : undefined; this.fill(x, made, file, into); return this.of(made); }
      }
    }) ?? {};
  }
  private each(r: Type | undefined, i: number): Type | undefined {
    const over = this.under(r), u = over?.k === "ptr" ? this.under(over.e) : over;
    if (u?.k === "list") return i ? u.e : basic("int");
    if (u?.k === "map") return i ? u.e : u.key;
    if (u?.k === "chan") return u.e;
    if (u?.k === "basic") return basic(u.n === "string" && i ? "rune" : "int");
    if (u?.k === "ext" && /^iter\.Seq2?$/.test(u.n)) return u.a[i];
    if (u?.k === "func" && u.t.p[0]) { const give = this.under(this.type(u.t.p[0], u.s)); return give?.k === "func" && give.t.p[i] ? this.type(give.t.p[i], give.s) : undefined; }
    return undefined;
  }
  private index(x: GoExpr & { k: "idx" }, file: string, into?: Set<string>): Value {
    const from = this.eval(x.x, file, into), inside = x.i.map(item => this.eval(item, file, into));
    if (from.type && from.r) return from.r.k === "named" ? { r: { ...from.r, a: inside.map(item => item.r) }, type: true } : from;
    if (from.r?.k === "func" && from.r.tp) { const env: Env = new Map(from.r.s.env); from.r.tp.forEach(({ n }, at) => { if (at < inside.length) env.set(n, inside[at].r); }); return { r: { ...from.r, s: { ...from.r.s, env }, tp: from.r.tp.slice(inside.length) } }; }
    if (from.out) return from;
    const over = this.under(from.r), u = over?.k === "ptr" ? this.under(over.e) : over;
    return this.of(u?.k === "list" || u?.k === "map" ? u.e : u?.k === "basic" && u.n === "string" ? basic("byte") : undefined);
  }
  private call(x: GoExpr & { k: "call" }, file: string, into?: Set<string>): Value {
    const f = this.eval(x.f, file, into), a = x.a.map(item => this.eval(item, file, into));
    if (f.builtin) return this.of(f.builtin === "new" ? a[0] && { k: "ptr", ...(a[0].r ? { e: a[0].r } : {}) } : /^(?:make|append|min|max)$/.test(f.builtin) ? a[0]?.r : /^(?:len|cap|copy)$/.test(f.builtin) ? basic("int") : undefined);
    if (f.out) return this.of(this.outside(f.out, a.map(item => item.r)));
    if (f.type) return this.of(f.r);
    const u = this.under(f.r);
    if (u?.k !== "func") return {};
    let { s } = u;
    if (u.tp?.length) {
      const env: Env = new Map(s.env), names = new Set(u.tp.map(item => item.n));
      const given = a.length === 1 && a[0].r?.k === "tuple" ? a[0].r.l : a.map(item => item.r);
      // First what says it plainly, then constants such as `1`, which fit many types.
      for (const plain of [true, false]) given.forEach((r, at) => { const many = u.t.many && at >= u.t.p.length - 1, last = u.t.p.at(-1), p = many ? last?.k === "list" ? last.e : last : u.t.p[at]; if (p && r && (r.k !== "basic") === plain) this.unify(p, r, { file: s.file, env }, names, env); });
      for (const { n, c } of u.tp) { const r = env.get(n); if (r) this.unify(c, this.under(r) ?? r, { file: s.file, env }, names, env); }
      for (const n of names) if (!env.has(n)) env.set(n, undefined);
      s = { file: s.file, env };
    }
    const l = u.t.r.map(item => this.type(item, s));
    return this.of(l.length > 1 ? { k: "tuple", l } : l[0]);
  }
  /** Learns from an argument what the type parameters of a function stand for. */
  private unify(t: GoType, r: Type | undefined, s: Seen, names: Set<string>, env: Env): void {
    this.guard(() => {
      if (!r) return;
      if (t.k === "param") { if (names.has(t.n) && !env.get(t.n)) env.set(t.n, r); return; }
      if (t.k === "n") {
        if (!t.a) return;
        const wanted = this.type({ k: "n", n: t.n, ...(t.p ? { p: t.p } : {}) }, { file: s.file });
        if (wanted?.k === "named" && r.k === "named" && wanted.d.name === r.d.name && wanted.d.space === r.d.space) t.a.forEach((item, at) => this.unify(item, r.a[at], s, names, env));
        else if (wanted?.k === "ext" && r.k === "ext" && wanted.n === r.n) t.a.forEach((item, at) => this.unify(item, r.a[at], s, names, env));
        else if (wanted?.k === "named" && wanted.d.d.t && r.k !== "named") { const inner = new Map((wanted.d.d.tp ?? []).map((item, at) => [item.n, t.a![at]] as const)), own: Env = new Map(); this.unify(wanted.d.d.t, r, { file: wanted.d.file, env: own }, new Set(inner.keys()), own); for (const [n, found] of own) if (found && inner.get(n)) this.unify(inner.get(n)!, found, s, names, env); }
        return;
      }
      const u = this.under(r);
      if (!u) return;
      if ((t.k === "ptr" || t.k === "list" || t.k === "chan") && u.k === t.k) this.unify(t.e, u.e, s, names, env);
      else if (t.k === "map" && u.k === "map") { this.unify(t.key, u.key, s, names, env); this.unify(t.e, u.e, s, names, env); }
      else if (t.k === "func" && u.k === "func") { t.p.forEach((item, at) => u.t.p[at] && this.unify(item, this.type(u.t.p[at], u.s), s, names, env)); t.r.forEach((item, at) => u.t.r[at] && this.unify(item, this.type(u.t.r[at], u.s), s, names, env)); }
      else if (t.k === "face" && t.e.length === 1 && !t.m.length) this.unify(t.e[0], r, s, names, env);
    });
  }
  /** The parts of `T{…}`. Inside a list or a map, the type can be left out. */
  private fill(x: GoExpr & { k: "lit" }, r: Type | undefined, file: string, into?: Set<string>): void {
    if (!into) return;
    const u = this.under(this.pointee(r)), one = (item: GoExpr, wanted: Type | undefined) => { if (item.k === "lit" && !item.t) this.guard(() => this.fill(item, wanted, file, into)); else this.eval(item, file, into); };
    x.el.forEach(({ key, n, v }, at) => {
      if (u?.k === "struct") {
        const field = n ? u.t.f.find(item => item.n === n) : u.t.f[at];
        if (field && n && u.t.at) this.part(u.s.file, u.t, n, into);
        one(v, field && this.type(field.t, u.s));
      } else {
        // The key can be the field of a type from outside, or a name of this package. Only a list or a map says which.
        if (key && (u?.k === "list" || u?.k === "map" || !n)) one(key, u?.k === "map" ? u.key : undefined);
        one(v, u?.k === "list" || u?.k === "map" ? u.e : undefined);
      }
    });
  }
  /** What the best-known functions from outside give back. Everything else stays unknown. */
  private outside(name: string, a: Array<Type | undefined>): Type | undefined {
    const [, space, own] = /^(?:golang\.org\/x\/exp\/)?(slices|maps|sync|errors)\.(\w+)$/.exec(name) ?? [], [first] = a, u = this.under(first);
    if (!space) return undefined;
    if (space === "sync" && own === "OnceValue") return first;
    if (SAME.has(own)) return first;
    if (space === "slices") {
      if (ONE.has(own)) return u?.k === "list" ? u.e : undefined;
      if (/^(?:Collect|Sorted|SortedFunc)$/.test(own)) return { k: "list", ...(u && this.each(u, 0) ? { e: this.each(u, 0) } : {}) };
      if (/^(?:Values|All|Backward)$/.test(own) && u?.k === "list") return own === "Values" ? { k: "ext", n: "iter.Seq", a: [u.e] } : { k: "ext", n: "iter.Seq2", a: [basic("int"), u.e] };
    }
    if (space === "maps" && u?.k === "map") return own === "Keys" ? { k: "ext", n: "iter.Seq", a: [u.key] } : own === "Values" ? { k: "ext", n: "iter.Seq", a: [u.e] } : own === "All" ? { k: "ext", n: "iter.Seq2", a: [u.key, u.e] } : undefined;
    return undefined;
  }
  private library(r: Type, name: string): Type | undefined {
    const from = this.pointee(r);
    if (from?.k !== "ext" || from.n !== "sync/atomic.Pointer" || !/^(?:Load|Swap)$/.test(name)) return undefined;
    return { k: "func", t: { k: "func", p: [], r: [{ k: "ptr", e: { k: "param", n: "T" } }] }, s: { file: this.files.keys().next().value!, env: new Map([["T", from.a[0]]]) } };
  }

  /** The definitions that one definition uses, as `file\0name`. */
  uses(file: string, name: string): Set<string> {
    const facts = this.files.get(file)!, chains = facts.chains.get(name);
    if (!chains) return new Set();
    return answered(facts, this.project, name, into => { for (const chain of chains) { this.depth = 0; this.eval(chain, file, into); } });
  }
}
