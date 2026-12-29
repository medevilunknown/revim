// Finds what every part of a Rust project uses, by name and by type. Names go through modules and imports as in Rust; types are worked out while reading, and a type that is not known yet waits for what comes later.
import { answered } from "./classes.js";
import { digest } from "./facts.js";
import { RUST_LIBRARY } from "./rustlibrary.js";
import { readRustFile, type RAlias, type RArm, type RBlock, type RConst, type REnum, type RExpr, type RFun, type RGeneric, type RImpl, type RItem, type RMacro, type RMember, type RMod, type RPath, type RPattern, type RSegment, type RStruct, type RTrait, type RType, type RUse, type RustFacts, type RVariant, type RWhere, type RWork } from "./rustflow.js";

type Space = "t" | "v" | "m";
interface Mod { file: string; root: Mod; up?: Mod; names: Map<string, Def[]>; uses: Array<{ u: RUse["l"][number]; off?: true }>; /** Between the braces of a function. */ block?: true; kept: Map<string, Def[]>; /** The folder where its own modules are. */ folder: string; macros?: Map<string, Def>; /** `#[macro_use]`: its macros can be used around it. */ open?: true }
type Def = { n: string; id?: string; off?: true; mod: Mod } & (
  | { k: "mod"; m: Mod } | { k: "struct"; d: RStruct } | { k: "enum"; d: REnum } | { k: "variant"; d: RVariant; of: Def & { k: "enum" } } | { k: "trait"; d: RTrait } | { k: "fun"; d: RFun } | { k: "const"; d: RConst } | { k: "type"; d: RAlias } | { k: "rules" } | { k: "prim" } | { /** A type of a package that is not here. */ k: "far" });
type Adt = Def & { k: "struct" | "enum" | "prim" | "far" }; type Trait = Def & { k: "trait" };
interface Entry { i: Impl; m: RMember; key: string }
interface Opened { p: Type[]; r: Type; /** What is asked of its type parameters. */ known: Array<{ t: Type; b: Bound }> }
interface Gen { n: string }
interface Bound { tr: Trait; a: Type[]; b: Array<[string, Type]>; f?: { p: Type[]; r: Type } }
type Type =
  | { k: "adt"; d: Adt; a: Type[] } | { k: "ref" | "ptr" | "arr"; t: Type; /** `&mut`. */ m?: true } | { k: "tup"; l: Type[] } | { k: "fn"; p: Type[]; r: Type } | { k: "par"; g: Gen } | { k: "dyn" | "some"; b: Bound[] }
  | { k: "proj"; t: Type; tr?: Trait; a: Type[]; n: string } | Var | { k: "any" };
interface Var { k: "var"; t?: Type; num?: "int" | "float" }
type Env = Map<Gen, Type>;
interface Known { t: Type; b: Bound[] }
interface Scope { up?: Scope; mod: Mod; gens?: Map<string, Gen>; self?: Type; names?: Map<string, Type>; /** What is written about type parameters here. */ about?: Array<{ t: RType | Gen; b: RType[] }>; bounds?: Known[]; of?: Impl | Trait; ret?: Type; out?: Type }
interface Impl { d: RImpl; mod: Mod; key: string; scope: Scope; local?: true; t?: Type; tr?: { b?: Bound }; number?: Gen }
interface Signature { p: Type[]; r: Type; self: boolean; scope: Scope }
/** A part of a type or trait, seen from a value: what its type parameters stand for. */
interface Found { m: RMember; id?: string; env: Env; scope: Scope; tr?: Trait; d?: Impl | Trait; far?: true; /** Several `impl` blocks of one trait: what is given decides. */ more?: Array<{ i: Impl; m: RMember }> | undefined; on?: Type }

const NEVER = new Set(["panic", "unreachable", "todo", "unimplemented"]);
const ANY: Type = { k: "any" }, UNIT: Type = { k: "tup", l: [] }, NONE: Env = new Map(), MAX_DEPTH = 150, MAX_WAITING = 400, MAX_STEPS = 100_000;
const INTS = new Set("i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize int".split(" ")), FLOATS = new Set(["f16", "f32", "f64", "f128", "float"]), FREE = new Set(["Sized", "Send", "Sync", "Copy", "Unpin", "UnwindSafe", "RefUnwindSafe"]);
/** Nearly every type of the library has these. */
const EASY = new Set(["Clone", "Default", "PartialEq", "Eq", "PartialOrd", "Ord", "Hash", "Debug", "Display"]);
/** In the model of the library only: what several types share. */
const HELPERS = new Set(["Mapping", "Collection"]);
const PROJECTS = new Set(["project", "project_ref", "project_mut"]);
/** Names of functions that nearly always return their own type. */
const MAKES = new Set(["new", "default", "with_capacity", "from", "empty"]);
const CALLS = new Set(["Fn", "FnMut", "FnOnce", "AsyncFn", "AsyncFnMut", "AsyncFnOnce"]);
const SIGNS: Record<string, [string, string]> = { "+": ["Add", "add"], "-": ["Sub", "sub"], "*": ["Mul", "mul"], "/": ["Div", "div"], "%": ["Rem", "rem"], "&": ["BitAnd", "bitand"], "|": ["BitOr", "bitor"], "^": ["BitXor", "bitxor"], "<<": ["Shl", "shl"], ">>": ["Shr", "shr"] };
const COMPARE: Record<string, [string, string]> = { "==": ["PartialEq", "eq"], "!=": ["PartialEq", "ne"], "<": ["PartialOrd", "lt"], "<=": ["PartialOrd", "le"], ">": ["PartialOrd", "gt"], ">=": ["PartialOrd", "ge"] };
/** What Rust calls in the end when these are called: the part that the project wrote. */
const LEADS: Record<string, [string, string]> = { into: ["From", "from"], try_into: ["TryFrom", "try_from"], parse: ["FromStr", "from_str"], to_string: ["Display", "fmt"] };
const space = (d: Def): string => d.k === "mod" || d.k === "enum" || d.k === "trait" || d.k === "type" || d.k === "prim" || d.k === "far" ? "t" : d.k === "struct" ? d.d.form === "record" ? "t" : "tv" : d.k === "variant" ? "tv" : d.k === "rules" ? "m" : "v";

export class RustIndex {
  private readonly files = new Map<string, RustFacts>();
  private readonly mods = new Map<string, Mod>();
  private readonly inner2 = new WeakMap<RMod, Mod>();
  private readonly crates = new Map<string, Mod | null>();
  private readonly byName = new Map<string, Map<string, Entry[]>>();
  private readonly byTrait = new Map<string, Map<string, Impl[]>>();
  private readonly inTraits = new Map<string, Array<{ tr: Trait; m: RMember }>>();
  private readonly scopes = new WeakMap<object, Scope>();
  private readonly signatures = new WeakMap<object, Signature>();
  private readonly implOf = new WeakMap<RImpl, Impl>();
  private readonly traitOf = new WeakMap<RTrait, Trait>();
  private readonly blocks = new WeakMap<RBlock, Mod | null>();
  private readonly selves = new WeakMap<object, Gen>();
  private readonly busy = new Set<object>();
  private readonly core: Mod;
  private readonly state: string;
  private depth = 0;
  private steps = 0;
  private trail: Var[] | undefined;
  private waiting: Array<{ run: () => boolean; end?: () => void }> = [];
  private settling = false;
  private now: Scope | undefined;

  constructor(files: Array<[string, RustFacts]>, private readonly resolve: (file: string, reference: { specifier: string; line: number }) => string | undefined) {
    this.state = files.length ? digest(files.map(([file, { shape }]) => `${file}\0${shape}`).join("\n")) : "";
    this.core = this.mod("", undefined, ""); if (!files.length) return;
    this.fill(this.core, library());
    for (const name of [...INTS, ...FLOATS, "bool", "char", "str"]) this.put(this.core, { k: "prim", n: name, mod: this.core });
    for (const [file, facts] of files) this.files.set(file, facts);
    const names = [...this.files.keys()].sort(), first = (file: string) => /(?:^|\/)(?:lib|main|build)\.rs$/.test(file) ? 0 : /(?:^|\/)(?:tests|examples|benches|bin)\/(?:[^/]+|[^/]+\/main)\.rs$/.test(file) ? 1 : 2;
    // Files that no other file names stand on their own.
    for (const turn of [0, 1, 2]) for (const file of names) if (!this.mods.has(file) && first(file) === turn) { const cut = file.lastIndexOf("/"); this.enter(file, undefined, turn < 2 || file.endsWith("/mod.rs") ? file.slice(0, Math.max(0, cut)) : file.replace(/\.rs$/, "")); }
    this.ready = true; for (const i of this.fresh2) this.enlist(i); this.fresh2 = [];
  }

  // Modules

  private mod(file: string, up: Mod | undefined, folder: string): Mod { const one: Mod = { file, root: undefined as unknown as Mod, ...(up ? { up } : {}), names: new Map(), uses: [], kept: new Map(), folder }; one.root = up?.root ?? one; return one; }
  private enter(file: string, up: Mod | undefined, folder: string, open?: true): Mod { const one = this.mod(file, up, folder); if (open) one.open = true; this.mods.set(file, one); this.fill(one, this.files.get(file)!.items); return one; }
  private put(mod: Mod, d: Def): void { const list = mod.names.get(d.n); if (!list) mod.names.set(d.n, [d]); else if (d.off) list.push(d); else { const at = list.findIndex(one => one.off); if (at < 0) list.push(d); else list.splice(at, 0, d); } }
  private fill(mod: Mod, items: RItem[]): void {
    const hidden = mod.block || !mod.file, add = (d: Def) => this.put(mod, d);
    for (const d of items) {
      const off = d.m?.off ? { off: true as const } : {}, id = hidden || !("n" in d) ? {} : { id: `${mod.file}\0${d.n}` }, base = { ...id, ...off, mod };
      switch (d.k) {
        case "mod": {
          const folder = mod.folder ? `${mod.folder}/${d.n}` : d.n; let m: Mod | undefined;
          if (d.d) { m = this.mod(mod.file, mod, folder); if (d.m?.shared) m.open = true; if (mod.block) m.block = true; this.inner2.set(d, m); this.fill(m, d.d); if (mod.block) delete m.block; }
          else { const beside = mod.file.slice(0, Math.max(0, mod.file.lastIndexOf("/"))); const options = d.m?.path ? [join(beside, d.m.path), join(mod.folder, d.m.path)] : [`${folder}.rs`, `${folder}/mod.rs`]; const file = options.find(one => this.files.has(one)); if (file) m = this.mods.get(file) ?? this.enter(file, mod, d.m?.path || file.endsWith("/mod.rs") ? file.slice(0, Math.max(0, file.lastIndexOf("/"))) : folder, d.m?.shared); }
          if (m) add({ k: "mod", n: d.n, m, ...off, mod }); break;
        }
        case "use": for (const u of d.l) { if (d.m?.off) mod.uses.push({ u, ...off }); else { const at = mod.uses.findIndex(one => one.off); if (at < 0) mod.uses.push({ u }); else mod.uses.splice(at, 0, { u }); } } break;
        case "struct": add({ k: "struct", n: d.n, d, ...base }); break;
        case "enum": add({ k: "enum", n: d.n, d, ...base }); break;
        case "fun": add({ k: "fun", n: d.n, d, ...base }); break;
        case "const": if (d.n !== "_") add({ k: "const", n: d.n, d, ...base }); break;
        case "type": add({ k: "type", n: d.n, d, ...base }); break;
        case "trait": { const one: Trait = { k: "trait", n: d.n, d, ...base }; add(one); this.traitOf.set(d, one); for (const m of d.d) if (m.k !== "mac") { const list = this.inTraits.get(m.n); if (list) list.push({ tr: one, m }); else this.inTraits.set(m.n, [{ tr: one, m }]); } break; }
        case "rules": { const one: Def = { k: "rules", n: d.n, ...base }; add(one); if (mod.block) break; if (d.m?.shared) this.show(mod.root, one); else for (let at = mod; at.open && at.up; at = at.up) this.show(at.up, one); break; }
        case "mac": if (d.x.d) this.fill(mod, d.x.d); break;
        case "impl": this.settle(d, mod); break;
      }
    }
  }
  private show(mod: Mod, one: Def): void { const all = mod.macros ??= new Map(); if (!all.has(one.n) || !one.off) all.set(one.n, one); }
  private settle(d: RImpl, mod: Mod): void {
    const gens = new Set(d.g?.map(g => g.n)), key = keyOf(d.t, gens), i: Impl = { d, mod, key, scope: undefined as unknown as Scope, ...(mod.block ? { local: true as const } : {}) }; this.implOf.set(d, i);
    if (!mod.file && (key === "int" || key === "float") && !d.as) i.number = { n: "Self" };
    i.scope = { mod, of: i, gens: new Map((d.g ?? []).map(g => [g.n, { n: g.n }])) }; i.scope.about = this.about(d.g, d.w, i.scope);
    if (this.ready) this.enlist(i); else this.fresh2.push(i);
  }
  private ready = false;
  private fresh2: Impl[] = [];
  /** Another name for a type can only be told from a type when all files are read. */
  private enlist(i: Impl): void {
    const { d } = i; if (i.mod.file) i.key = keyOf(d.t, new Set(d.g?.map(g => g.n)), p => { const found = this.walk(p, i.scope, "t"); if (!found) return this.nameOf(p, i.scope.mod); return !found.d ? "*" : found.d.k === "type" ? this.key(this.real(this.type({ k: "path", p }, i.scope))) || "*" : found.at < p.s.length - 1 ? "*" : found.d.n; }); const put = <T>(all: Map<string, Map<string, T[]>>, n: string, one: T) => { let own = all.get(n); if (!own) all.set(n, own = new Map()); const list = own.get(i.key); if (list) list.push(one); else own.set(i.key, [one]); };
    if (d.as) put(this.byTrait, d.as.s.at(-1)!.n, i);
    for (const m of d.d.flatMap(one => one.k === "mac" ? (one.x.d ?? []).filter((own): own is RFun | RConst | RAlias => own.k === "fun" || own.k === "const" || own.k === "type") : [one])) put(this.byName, m.n, { i, m, key: i.key });
  }
  /** Those that can be about a type at all. */
  private near<T>(all: Map<string, T[]> | undefined, t: Type): T[] {
    if (!all) return []; const key = this.key(t), own = all.get(key) ?? [], num = INTS.has(key) ? "int" : FLOATS.has(key) ? "float" : "", more = num && num !== key ? all.get(num) : undefined, every = all.get("*"); return more || every ? [...own, ...more ?? [], ...every ?? []] : own;
  }
  private about(g: RGeneric[] | undefined, w: RWhere[] | undefined, s: Scope): Scope["about"] { return [...(g ?? []).flatMap(one => one.b ? [{ t: s.gens!.get(one.n)!, b: one.b }] : []), ...(w ?? [])]; }
  private crate(name: string, file: string): Mod | undefined {
    if (name === "std" || name === "core" || name === "alloc") return this.core; if (!file) return undefined;
    const key = `${file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : ""}\0${name}`, kept = this.crates.get(key); if (kept !== undefined) return kept ?? undefined;
    const to = this.resolve(file, { specifier: name, line: 1 }), found = to !== undefined && to !== file && /(?:^|\/)(?:lib|main)\.rs$/.test(to) ? this.mods.get(to) : undefined; this.crates.set(key, found ?? null); return found;
  }
  /** What a module offers under a name, to itself and to others. */
  private inside(mod: Mod, name: string, ns: Space): Def[] {
    const key = `${ns}${name}`, kept = mod.kept.get(key); if (kept) return kept;
    const own = mod.names.get(name)?.filter(d => space(d).includes(ns)) ?? []; if (own.length && !own[0].off) { mod.kept.set(key, own); return own; }
    // Modules can pass on everything to each other in circles, so one question visits each of them once.
    let list = this.visited.get(mod); if (!list) this.visited.set(mod, list = new Set()); if (list.has(key)) { this.circle = true; return []; } list.add(key);
    const first = !this.asking; this.asking = true; if (first) this.circle = false; let found: Def[] = [];
    try {
      for (const { u, off } of mod.uses) if (!u.all && !(off && own.length) && (u.as ?? (u.p.at(-1) === "self" ? u.p.at(-2) : u.p.at(-1))) === name) { found = this.imported(mod, u, ns); if (found.length) break; }
      if (!found.length && !own.length) globs: for (const { u } of mod.uses) if (u.all) for (const d of this.imported(mod, u, "t")) { if (d.k === "mod" && d.m !== mod) found = this.inside(d.m, name, ns); else if (d.k === "enum") found = this.variant(d, name); if (found.length) break globs; }
    } finally { if (first) { this.asking = false; this.visited = new Map(); } }
    if (!found.length) found = own; if (found.length || first || !this.circle) mod.kept.set(key, found); return found;
  }
  private circle = false;
  private asking = false;
  private visited = new Map<Mod, Set<string>>();
  private imported(mod: Mod, u: RUse["l"][number], ns: Space): Def[] {
    let p = u.p; if (p.at(-1) === "self" && p.length > 1) { p = p.slice(0, -1); ns = "t"; } if (!p.length) return u.top ? [] : [{ k: "mod", n: "", m: mod.root, mod }];
    const start = this.start(mod, p[0], p); let at = start ? start.skip : 1, here: Def[];
    if (start) here = [{ k: "mod", n: "", m: start.m, mod }];
    else {
      const one = p.length === 1 ? ns : "t"; here = u.top ? [] : p.length === 1 && !u.all && (u.as ?? p[0]) === p[0] ? [] : this.lookup(mod, p[0], one, true);
      if (!here.length) { const crate = one !== "v" ? this.crate(p[0], mod.file || mod.root.file) : undefined; if (crate) here = [{ k: "mod", n: p[0], m: crate, mod }]; else if (mod.root !== mod) here = this.inside(mod.root, p[0], one); }
    }
    for (; at < p.length; at += 1) {
      if (start && at < start.skip) continue; const last = at === p.length - 1, next: Def[] = [];
      for (const d of here) if (d.k === "mod") next.push(...this.inside(d.m, p[at], last ? ns : "t")); else if (d.k === "enum") next.push(...this.variant(d, p[at])); here = next; if (!here.length) return [];
    }
    return here;
  }
  /** `crate`, `self` and `super` in front of a path. */
  private start(mod: Mod, first: string, more: string[] = []): { m: Mod; skip: number } | undefined {
    let m = mod; while (m.block && m.up) m = m.up; if (first === "crate") return { m: m.root, skip: 1 }; if (first === "self") { let skip = 1; while (more[skip] === "super") { m = m.up ?? m; skip += 1; } return { m, skip }; }
    if (first === "super") { let skip = 1; m = m.up ?? m; while (more[skip] === "super") { m = m.up ?? m; skip += 1; } return { m, skip }; } return undefined;
  }
  private variant(d: Def & { k: "enum" }, name: string): Def[] { const v = d.d.v.find(one => one.n === name); return v ? [{ k: "variant", n: v.n, d: v, of: d, mod: d.mod, ...(d.id ? { id: `${d.id}.${v.n}` } : {}) }] : []; }
  private lookup(mod: Mod, name: string, ns: Space, plain?: boolean): Def[] {
    for (let at: Mod | undefined = mod; at; at = at.block ? at.up : undefined) { const found = this.inside(at, name, ns); if (found.length) return found; } if (plain) return [];
    if (ns === "t") { const crate = this.crate(name, mod.file); if (crate) return [{ k: "mod", n: name, m: crate, mod }]; }
    const prelude = this.core.names.get("prelude")?.[0]; if (prelude?.k === "mod") { const found = this.inside(prelude.m, name, ns); if (found.length) return found; } return (this.core.names.get(name) ?? []).filter(d => d.k === "prim" && ns === "t" && name !== "int" && name !== "float" || !mod.file && space(d).includes(ns));
  }
  private use(id: string | undefined, into?: Set<string>): void { if (id && into) into.add(id); }
  /** Types can ask for each other without end, so there is a limit on how deep and how long. */
  private guard<T>(run: () => T): T | undefined { if (this.depth >= MAX_DEPTH || (this.steps += 1) > MAX_STEPS) return undefined; this.depth += 1; try { return run(); } finally { this.depth -= 1; } }

  // Types that are not known yet

  private fresh(num?: "int" | "float"): Var { return num ? { k: "var", num } : { k: "var" }; }
  private bind(v: Var, t: Type): boolean {
    if (v === t) return true; if (v.num && t.k === "adt" && !(v.num === "int" ? INTS : FLOATS).has(t.d.n) || v.num && !["adt", "var", "any", "par", "proj"].includes(t.k)) return false;
    if (t.k === "any") return true; if (t.k === "var" && v.num && !t.num) { t.t = v; this.trail?.push(t); return true; } if (t.k === "var" && v.num && t.num && v.num !== t.num) return false;
    if (this.contains(t, v)) return false; v.t = t; this.trail?.push(v); return true;
  }
  private contains(t: Type, v: Var, depth = 0): boolean {
    if (depth > 12) return true; switch (t.k) { case "var": return t === v || !!t.t && this.contains(t.t, v, depth + 1); case "adt": return t.a.some(one => this.contains(one, v, depth + 1)); case "ref": case "ptr": case "arr": return this.contains(t.t, v, depth + 1); case "tup": return t.l.some(one => this.contains(one, v, depth + 1)); case "fn": return t.p.some(one => this.contains(one, v, depth + 1)) || this.contains(t.r, v, depth + 1); case "proj": return this.contains(t.t, v, depth + 1); default: return false; }
  }
  private real(t: Type): Type {
    for (let count = 0; count < 60; count += 1) {
      if (t.k === "var") { if (!t.t) return t; t = t.t; } else if (t.k === "proj") { const { k: _, ...own } = t; void _; const next = this.guard(() => this.project(own.t, own.tr, own.n, own.a)); if (!next || next === t || next.k === "proj" && next.n === t.n && next.t === t.t) return t; t = next; } else return t;
    }
    return ANY;
  }
  /** The type, after everything that waited had another chance. */
  private known(t: Type): Type { const one = this.real(t); if (one.k !== "var" && one.k !== "proj" || one.k === "var" && one.num) return one; this.wake(); return this.real(one); }
  private wake(): void {
    if (this.settling || !this.waiting.length) return; this.settling = true;
    try { for (let turn = 0; turn < 4; turn += 1) { const list = this.waiting; this.waiting = []; const left = list.filter(one => !one.run()); const moved = left.length < list.length; this.waiting = [...left, ...this.waiting].slice(0, MAX_WAITING); if (!moved) break; } } finally { this.settling = false; }
  }
  private later(run: () => boolean, end?: () => void): void { if (!run()) { if (this.waiting.length < MAX_WAITING) this.waiting.push({ run, ...(end ? { end } : {}) }); else end?.(); } }
  /** Tries something with types and takes back what it learned, unless it is kept. */
  private tried<T>(run: () => T | undefined, keep = false): T | undefined {
    const before = this.trail, own: Var[] = this.trail = []; const found = run(); this.trail = before;
    if (found === undefined || found === false || !keep) for (const v of own) delete v.t; else before?.push(...own); return found;
  }
  private unify(a: Type, b: Type): boolean { return this.guard(() => {
    a = this.real(a); b = this.real(b); if (a === b) return true; if (a.k === "var") return this.bind(a, b); if (b.k === "var") return this.bind(b, a); if (a.k === "any" || b.k === "any") return true;
    switch (a.k) {
      case "adt": { if (b.k === "proj" || b.k === "some") return true; if (b.k !== "adt" || a.d !== b.d) return false; const { a: other } = b; return a.a.every((one, at) => other[at] === undefined || this.unify(one, other[at])); }
      case "ref": return b.k === "ref" ? this.unify(a.t, b.t) : b.k === "proj" || b.k === "some"; case "ptr": return b.k === "ptr" ? this.unify(a.t, b.t) : b.k === "proj"; case "arr": return b.k === "arr" ? this.unify(a.t, b.t) : b.k === "proj";
      case "tup": { if (b.k !== "tup") return b.k === "proj"; const { l } = b; return a.l.length === l.length && a.l.every((one, at) => this.unify(one, l[at])); }
      case "fn": { if (b.k !== "fn") return b.k === "proj" || b.k === "some"; const { p } = b; a.p.forEach((one, at) => { if (p[at]) this.unify(one, p[at]); }); this.unify(a.r, b.r); return true; }
      case "par": return b.k === "par" ? a.g === b.g : b.k === "proj"; case "dyn": return b.k === "dyn" ? a.b[0]?.tr === b.b[0]?.tr : b.k === "proj"; case "some": case "proj": return true;
    }
  }) ?? false; }
  /** Gives a value to a place: `&String` fits where `&str` is asked. */
  private give(to: Type, from: Type): boolean {
    const a = this.real(to), b = this.real(from); if (this.tried(() => this.unify(a, b), true)) return true;
    if (a.k === "ref" && b.k === "ref") { let at: Type | undefined = b.t; for (let count = 0; at && count < 5; count += 1) { const one: Type = at; if (this.tried(() => this.unify(a.t, one), true)) return true; at = this.behind(one); } }
    return false;
  }
  private swap(t: Type, env: Env, depth = 0): Type {
    if (!env.size || depth > 14) return t; const each = (list: Type[]) => { let same = true; const next = list.map(one => { const own = this.swap(one, env, depth + 1); if (own !== one) same = false; return own; }); return same ? list : next; };
    switch (t.k) {
      case "par": return env.get(t.g) ?? t; case "adt": { const a = each(t.a); return a === t.a ? t : { k: "adt", d: t.d, a }; } case "ref": case "ptr": case "arr": { const one = this.swap(t.t, env, depth + 1); return one === t.t ? t : { ...t, t: one }; }
      case "tup": { const l = each(t.l); return l === t.l ? t : { k: "tup", l }; } case "fn": return { k: "fn", p: each(t.p), r: this.swap(t.r, env, depth + 1) }; case "dyn": case "some": return { k: t.k, b: t.b.map(one => this.swapped(one, env, depth + 1)) };
      case "proj": return { ...t, t: this.swap(t.t, env, depth + 1), a: each(t.a) }; case "var": return t.t ? this.swap(t.t, env, depth + 1) : t; default: return t;
    }
  }
  private swapped(b: Bound, env: Env, depth = 0): Bound { return !env.size ? b : { tr: b.tr, a: b.a.map(one => this.swap(one, env, depth)), b: b.b.map(([n, one]) => [n, this.swap(one, env, depth)]), ...(b.f ? { f: { p: b.f.p.map(one => this.swap(one, env, depth)), r: this.swap(b.f.r, env, depth) } } : {}) }; }

  // Written types

  private named(name: string, module = "", a: Type[] = []): Type { let at: Mod = this.core; for (const one of module ? module.split("::") : []) { const next = at.names.get(one)?.[0]; if (next?.k !== "mod") return ANY; at = next.m; } const d = at.names.get(name)?.[0]; return d && (d.k === "struct" || d.k === "enum" || d.k === "prim") ? { k: "adt", d, a } : ANY; }
  private std(name: string, module: string): Trait | undefined { const at = this.core.names.get(module)?.[0]; const d = at?.k === "mod" ? at.m.names.get(name)?.[0] : undefined; return d?.k === "trait" ? d : undefined; }
  private pick(list: Def[], into?: Set<string>): Def | undefined { const d = list[0]; if (d) this.use(d.id, into); return d; }
  /** Follows a path as far as names go. What is left belongs to a type: `Item::new`. */
  private walk(p: RPath, s: Scope, ns: Space, into?: Set<string>): { d?: Def; t?: Type; at: number } | undefined {
    const n = p.s.length; if (p.q) return undefined; const first = p.s[0].n; let at = 0, d: Def | undefined;
    if (first === "Self" && !p.top) { for (let one: Scope | undefined = s; one; one = one.up) if (one.self || one.of) { if (one.of && !("scope" in one.of)) this.use(one.of.id, into); return { t: this.self(one), at: 0 }; } return undefined; }
    if (!p.top) for (let one: Scope | undefined = s; one; one = one.up) { const g = one.gens?.get(first); if (g && (ns === "t" || n > 1)) return { t: { k: "par", g }, at: 0 }; }
    const begin = p.top ? undefined : this.start(s.mod, first, p.s.map(one => one.n));
    if (begin) { d = { k: "mod", n: first, m: begin.m, mod: s.mod }; at = begin.skip - 1; }
    else if (p.top) { const m = this.crate(first, s.mod.file || s.mod.root.file); d = m ? { k: "mod", n: first, m, mod: s.mod } : this.pick(this.inside(s.mod.root, first, n > 1 ? "t" : ns), into); }
    else { const list = this.lookup(s.mod, first, n > 1 ? "t" : ns), one = n === 1 && list[0]?.k === "mod" ? list.find(own => own.k !== "mod") ?? (this.core.names.get(first)?.find(own => own.k === "prim") || undefined) : undefined; d = this.pick(one ? [one] : list, into); }
    while (d && at < n - 1) {
      const next: Def[] = d.k === "mod" ? this.inside(d.m, p.s[at + 1].n, at + 1 < n - 1 ? "t" : ns) : d.k === "enum" ? this.variant(d, p.s[at + 1].n) : [];
      if (!next.length) { if (d.k === "mod") return undefined; break; } d = this.pick(next, into); at += 1;
    }
    return d ? { d, at } : undefined;
  }
  private self(s: Scope): Type { if (s.self) return s.self; const of = s.of; if (!of) return ANY; return "scope" in of ? this.head(of) : { k: "par", g: this.selfOf(of) }; }
  private selfOf(tr: Trait): Gen { let g = this.selves.get(tr.d); if (!g) this.selves.set(tr.d, g = { n: "Self" }); return g; }
  private head(i: Impl): Type { if (i.t) return i.t; if (i.number) return i.t = { k: "par", g: i.number }; i.t = ANY; return i.t = this.type(i.d.t, i.scope); }
  private traitOfImpl(i: Impl): Bound | undefined { if (!i.d.as) return undefined; if (i.tr) return i.tr.b; i.tr = {}; const b = this.bound({ k: "path", p: i.d.as }, i.scope); i.tr = b ? { b } : {}; return b; }
  private scopeOf(d: { g?: RGeneric[]; w?: RWhere[] }, up: Scope): Scope { const kept = this.scopes.get(d); if (kept) return kept; const s: Scope = { up, mod: up.mod, gens: new Map((d.g ?? []).map(g => [g.n, { n: g.n }])) }; s.about = this.about(d.g, d.w, s); this.scopes.set(d, s); return s; }
  private traitScope(tr: Trait): Scope { const kept = this.scopes.get(tr.d); if (kept) return kept; const s = this.scopeOf(tr.d, { mod: tr.mod }); s.of = tr; return s; }
  private bounds(s: Scope): Known[] {
    if (s.bounds) return s.bounds; const found: Known[] = s.bounds = [];
    if (s.of && !("scope" in s.of)) found.push({ t: this.self(s), b: [{ tr: s.of, a: [...s.gens?.values() ?? []].map(g => ({ k: "par", g })), b: [] }] });
    for (const { t, b } of s.about ?? []) found.push({ t: "n" in t ? { k: "par", g: t } : this.type(t, s), b: this.list(b, s) }); return found;
  }
  private list(b: RType[], s: Scope, into?: Set<string>): Bound[] { return b.flatMap(one => this.bound(one, s, into) ?? []); }
  private bound(t: RType, s: Scope, into?: Set<string>): Bound | undefined {
    if (t.k !== "path") return undefined; const found = this.walk(t.p, s, "t", into), last = t.p.s.at(-1)!, d = found?.d, a = last.a?.map(one => this.type(one, s, into)) ?? [], names: Array<[string, Type]> = [];
    const f = last.f && { p: last.f.p.map(one => this.type(one, s, into)), r: last.f.r ? this.type(last.f.r, s, into) : UNIT };
    for (const [n, one] of last.b ?? []) { names.push([n, this.type(one, s, into)]); if (d?.k === "trait") for (const own of this.family(d)) if (own.d.d.some(m => m.k === "type" && m.n === n)) { this.use(own.id && `${own.id}.${n}`, into); break; } }
    if (d?.k !== "trait") return undefined; while (a.length < (d.d.g?.length ?? 0)) { const own = d.d.g![a.length].d; a.push(own ? own.k === "path" && own.p.s[0].n === "Self" ? ANY : this.type(own, this.traitScope(d)) : ANY); } return { tr: d, a, b: names, ...(f ? { f } : {}) };
  }
  /** A trait and those it builds on. */
  private family(tr: Trait, seen: Trait[] = []): Trait[] { if (seen.includes(tr) || seen.length > 40) return seen; seen.push(tr); for (const b of this.over(tr)) this.family(b.tr, seen); return seen; }
  private readonly overs = new WeakMap<RTrait, Bound[]>();
  private over(tr: Trait): Bound[] { let list = this.overs.get(tr.d); if (!list) { this.overs.set(tr.d, []); const s = this.traitScope(tr); list = [...this.list(tr.d.up ?? [], s), ...(tr.d.w ?? []).filter(w => w.t.k === "path" && w.t.p.s.length === 1 && w.t.p.s[0].n === "Self").flatMap(w => this.list(w.b, s))]; this.overs.set(tr.d, list); } return list; }
  /** Bounds with those that follow from them. */
  private wide(b: Bound[], self: Type): Bound[] { const all: Bound[] = [], seen = new Set<Trait>(), todo = [...b]; while (todo.length && all.length < 60) { const one = todo.shift()!; if (seen.has(one.tr) && !one.b.length && !one.f) continue; seen.add(one.tr); all.push(one); const over = this.over(one.tr); if (over.length) { const env = this.traitEnv(one, self); todo.push(...over.map(up => this.swapped(up, env))); } } return all; }
  private traitEnv(b: Bound, self: Type): Env { const s = this.traitScope(b.tr), env: Env = new Map([[this.selfOf(b.tr), self]]); [...s.gens!.values()].forEach((g, at) => { if (b.a[at]) env.set(g, b.a[at]); }); return env; }

  private type(t: RType | undefined, s: Scope, into?: Set<string>): Type {
    if (!t) return ANY;
    return this.guard((): Type => {
      switch (t.k) {
        case "ref": case "ptr": return { k: t.k, t: this.type(t.t, s, into), ...(t.m ? { m: t.m } : {}) }; case "arr": if (t.x && into) this.eval(t.x, s, into); return { k: "arr", t: this.type(t.t, s, into) }; case "tup": return { k: "tup", l: t.l.map(one => this.type(one, s, into)) };
        case "fn": return { k: "fn", p: t.p.map(one => this.type(one, s, into)), r: t.r ? this.type(t.r, s, into) : UNIT }; case "dyn": return { k: "dyn", b: this.list(t.b, s, into) }; case "impl": return { k: "some", b: this.list(t.b, s, into) };
        case "path": return this.place(t.p, s, into); default: return ANY;
      }
    }) ?? ANY;
  }
  private place(p: RPath, s: Scope, into?: Set<string>): Type {
    if (p.q) {
      const t = this.type(p.q.t, s, into); if (!p.q.as) return this.below(t, p.s, 0, s, into);
      const b = this.bound({ k: "path", p: p.q.as }, s, into), n = p.s[0].n; if (!b) return ANY; const tr = this.family(b.tr).find(one => one.d.d.some(m => m.k === "type" && m.n === n)) ?? b.tr; this.use(tr.id && `${tr.id}.${n}`, into); return this.below({ k: "proj", t, tr, a: b.a, n }, p.s, 1, s, into);
    }
    const found = this.walk(p, s, "t", into); if (!found) { let a: Type[] | undefined; for (const one of p.s) if (one.a) a = one.a.map(own => this.type(own, s, into)); return this.foreign(this.nameOf(p, s.mod), a ?? []); }
    if (found.t) return this.below(found.t, p.s, 1, s, into); const d = found.d!, seg = p.s[found.at], a = seg.a?.map(one => this.type(one, s, into)); for (const one of p.s) if (one !== seg) for (const own of one.a ?? []) this.type(own, s, into);
    return this.below(this.made(d, a), p.s, found.at + 1, s, into);
  }
  private readonly fars = new Map<string, Adt>();
  /** Two paths to a type of another package can differ, so its name alone decides. */
  private foreign(n: string, a: Type[]): Type {
    if (n === "Self" || !/^[A-Z]/.test(n)) return ANY; if (n === "Result" && a.length) return this.named("Result", "result", [a[0], a[1] ?? ANY]);
    if (n === "BoxFuture" || n === "LocalBoxFuture") return this.promise(a[0] ?? ANY); const map = /^(?:Fx|A|Index)?(Hash)?(Map|Set)$/.exec(n); if (map && (map[1] || n.startsWith("Index"))) return this.named(`Hash${map[2]}`, `collections::${map[2].toLowerCase()}`, a.slice(0, map[2] === "Map" ? 2 : 1));
    let d = this.fars.get(n); if (!d) this.fars.set(n, d = { k: "far", n, mod: this.core }); return { k: "adt", d, a };
  }
  /** `use a::Request as Asked` still means `Request`. */
  private nameOf(p: RPath, mod: Mod): string { const { n } = p.s.at(-1)!; if (p.s.length === 1) for (let at: Mod | undefined = mod; at; at = at.block ? at.up : undefined) for (const { u } of at.uses) if (u.as === n) return u.p.at(-1)!; return n; }
  private made(d: Def, a?: Type[], open?: boolean): Type {
    if (d.k === "variant") return this.made(d.of, a, open); if (d.k === "trait") return { k: "dyn", b: [{ tr: d, a: a ?? [], b: [] }] }; if (d.k === "prim") return { k: "adt", d, a: [] };
    if (d.k !== "struct" && d.k !== "enum" && d.k !== "type") return ANY; const g = d.d.g ?? [], up: Scope = { mod: d.mod };
    if (d.k === "type") { if (this.busy.has(d.d)) return ANY; this.busy.add(d.d); try { const own = this.scopeOf(d.d, up), env: Env = new Map([...own.gens!.values()].map((one, at) => [one, a?.[at] ?? (open ? this.fresh() : g[at].d ? this.type(g[at].d, own) : ANY)])); return this.swap(this.type(d.d.t, own), env); } finally { this.busy.delete(d.d); } }
    const list = [...a ?? []]; while (list.length < g.length) { const own = g[list.length]; list.push(open ? this.fresh() : own.d ? this.type(own.d, this.scopeOf(d.d, up)) : ANY); } return { k: "adt", d, a: list.slice(0, g.length) };
  }
  /** What follows a type in a written type: `T::Item`. */
  private below(t: Type, segments: RSegment[], at: number, s: Scope, into?: Set<string>): Type {
    for (; at < segments.length; at += 1) {
      const n = segments[at].n, one = this.real(t); let done = false;
      const block = this.blockAbove(s), given = at === 1 && segments[0].n === "Self" && block?.d.as && this.same(this.head(block), one) ? block : undefined;
      if (!given && (one.k === "par" || one.k === "proj" || one.k === "some" || one.k === "dyn")) { const b = this.wide(this.about2(one, s), one).find(b => b.tr.d.d.some(m => m.k === "type" && m.n === n)); if (!b) return ANY; const { tr } = b; this.use(tr.id && `${tr.id}.${n}`, into); t = { k: "proj", t: one, tr, a: b.a, n }; continue; }
      // Inside `impl Iterator for X`, `Self::Item` is the one that this very block gives.
      if (given) { const up = { of: given }; const m = up.of.d.d.find((m): m is RAlias => m.k === "type" && m.n === n); done = true; if (m) { const { tr } = this.traitOfImpl(up.of) ?? {}; this.use(tr?.id && `${tr.id}.${n}`, into); t = this.type(m.t, up.of.scope); } else { const b = this.traitOfImpl(up.of); const own = b && this.family(b.tr).find(one => one.d.d.some(m => m.k === "type" && m.n === n)); if (own) { this.use(own.id && `${own.id}.${n}`, into); t = { k: "proj", t, tr: own, a: [], n }; } else done = false; } }
      if (!done) { this.point(t, undefined, n, into); t = { k: "proj", t, a: [], n }; }
    }
    return t;
  }
  private blockAbove(s: Scope): Impl | undefined { for (let at: Scope | undefined = s; at; at = at.up) if (at.of) return "scope" in at.of ? at.of : undefined; return undefined; }
  private idOf(i: Impl, m: { n: string }): string | undefined { return i.local || i.mod.block || !i.mod.file ? undefined : `${i.mod.file}\0${i.d.n}.${m.n}`; }
  /** Names the place that says what an associated type is. */
  private point(t: Type, tr: Trait | undefined, n: string, into?: Set<string>): void {
    if (!into) return; const one = this.real(t); if (one.k === "var" || one.k === "any") { if (tr) this.use(tr.id && `${tr.id}.${n}`, into); return; }
    for (const { i, m } of this.near(this.byName.get(n), one)) if (m.k === "type" && (!tr || this.traitOfImpl(i)?.tr === tr) && this.tried(() => this.match(i, one))) { this.use(this.idOf(i, m), into); return; } if (tr) this.use(tr.id && `${tr.id}.${n}`, into);
  }
  /** What is known about a type parameter, or about what belongs to one. */
  private about2(t: Type, s: Scope | undefined): Bound[] {
    if (t.k === "dyn" || t.k === "some") return t.b; const found: Bound[] = [], seen = new Set<Scope>();
    for (const begin of [s, this.now]) for (let at = begin; at; at = at.up) { if (seen.has(at)) break; seen.add(at); for (const one of this.bounds(at)) if (this.same(one.t, t)) found.push(...one.b); }
    if (t.k === "proj") { const tr = t.tr ?? this.wide(this.about2(this.real(t.t), s), t.t).find(b => b.tr.d.d.some(m => m.k === "type" && m.n === t.n))?.tr, m = tr?.d.d.find((m): m is RAlias => m.k === "type" && m.n === t.n); if (tr && m?.b) { const env = this.traitEnv({ tr, a: t.a, b: [] }, t.t); found.push(...this.list(m.b, this.traitScope(tr)).map(b => this.swapped(b, env))); } }
    return found;
  }
  private same(a: Type, b: Type, depth = 0): boolean { if (a === b) return true; if (depth > 8) return false; if (a.k === "var" && a.t) return this.same(a.t, b, depth + 1); if (b.k === "var" && b.t) return this.same(a, b.t, depth + 1); if (a.k === "par") return b.k === "par" && a.g === b.g; if (a.k === "proj") return b.k === "proj" && a.n === b.n && this.same(a.t, b.t, depth + 1); if (a.k === "ref") return b.k === "ref" && this.same(a.t, b.t, depth + 1); if (a.k === "adt") return b.k === "adt" && a.d === b.d && a.a.length === b.a.length && a.a.every((one, at) => this.same(one, b.a[at], depth + 1)); return false; }

  // Traits

  private key(t: Type): string { switch (t.k) { case "adt": return t.d.n; case "ref": case "ptr": return this.key(this.real(t.t)); case "arr": return "[]"; case "tup": return "()"; case "fn": return "fn"; case "dyn": return t.b[0]?.tr.n ?? "dyn"; case "var": return t.num ?? ""; default: return ""; } }
  /** Whether an `impl` is about this type, and what its parameters stand for then. */
  private match(i: Impl, t: Type, a?: Type[]): Env | undefined {
    if (i.d.not || this.steps > MAX_STEPS) return undefined; const env: Env = new Map([...i.scope.gens!.values()].map(g => [g, this.fresh()])); if (i.number) env.set(i.number, t);
    const head = this.head(i), own = this.real(t); if (!i.number && (own.k === "par" || own.k === "some" || own.k === "proj") && i.key !== "*") return undefined; if (!i.number && !(this.whole(head, own) && this.unify(this.swap(head, env), t))) return undefined;
    if (a) { const b = this.traitOfImpl(i); if (b && !b.a.every((one, at) => a[at] === undefined || this.unify(this.swap(one, env), a[at]))) return undefined; }
    if (i.key === "*" || i.scope.about?.length) { for (const { t: about, b } of this.bounds(i.scope)) for (const one of b) if (!this.holds(this.swap(about, env), this.swapped(one, env))) return undefined; }
    return env;
  }
  /** `impl X for &T` is not about `T`, also when `T` is not known. */
  private whole(head: Type, own: Type): boolean { return head.k !== "ref" || own.k === "var" || own.k === "any" || own.k === "ref" && !head.m === !own.m; }
  private levels = 0;
  private holds(t: Type, b: Bound): boolean {
    const one = this.real(t); if (one.k === "var" || one.k === "any" || FREE.has(b.tr.n) && !b.tr.id) return true; if (this.levels > 5) return true; this.levels += 1;
    try {
      if (CALLS.has(b.tr.n) && !b.tr.id) { if (one.k === "fn") { if (b.f) { b.f.p.forEach((own, at) => { if (one.p[at]) this.unify(own, one.p[at]); }); this.unify(b.f.r, one.r); } return true; } if (one.k === "par" || one.k === "some" || one.k === "dyn" || one.k === "proj") return this.wide(this.about2(one, this.now), one).some(own => CALLS.has(own.tr.n)); return one.k !== "adt" && one.k !== "tup" && one.k !== "arr"; }
      const found = this.offers(one, b.tr, b.a); if (!found) return !b.tr.id && (EASY.has(b.tr.n) || one.k === "adt" && one.d.k === "far") && !(one.k === "adt" && one.d.k !== "prim" && one.d.id); for (const [n, want] of b.b) { const own = this.guard(() => this.project(one, b.tr, n, b.a)); if (own) this.unify(want, own); } return true;
    } finally { this.levels -= 1; }
  }
  /** Whether a type has a trait, and with which arguments. */
  private offers(t: Type, tr: Trait, a?: Type[]): Bound | undefined {
    const one = this.real(t);
    if (one.k === "par" || one.k === "some" || one.k === "dyn" || one.k === "proj") { const b = this.wide(this.about2(one, this.now), one).find(b => b.tr === tr); if (b) { if (a) b.a.forEach((own, at) => { if (a[at]) this.unify(own, a[at]); }); return b; } }
    if (one.k === "adt" && one.d.k === "far" && !tr.id && EASY.has(tr.n)) return { tr, a: tr.d.g?.map(() => one) ?? [], b: [] };
    if (one.k === "adt" && one.d.k !== "prim" && one.d.k !== "far" && one.d.d.m?.derive?.some(p => p.s.at(-1)!.n === tr.n)) return { tr, a: tr.d.g?.map(() => one) ?? [], b: [] };
    for (const i of this.near(this.byTrait.get(tr.n), one)) { if (this.busy.has(i) && i.key === "*") continue; const b = this.traitOfImpl(i); if (b?.tr !== tr) continue; if (i.key === "*") this.busy.add(i); try { const env = this.tried(() => this.match(i, one, a), true); if (env) return this.swapped(b, env); } finally { if (i.key === "*") this.busy.delete(i); } }
    return undefined;
  }
  /** `<T as Trait>::Name`. */
  private project(t: Type, tr: Trait | undefined, n: string, a: Type[]): Type | undefined {
    const one = this.real(t); if (one.k === "var") return undefined; if (one.k === "any") return ANY;
    if (one.k === "fn" && n === "Output") return one.r;
    if (one.k === "par" || one.k === "some" || one.k === "dyn" || one.k === "proj") { for (const b of this.wide(this.about2(one, this.now), one)) { if (tr && b.tr !== tr) continue; const own = b.b.find(([name]) => name === n); if (own) return own[1]; if (b.f && n === "Output") return b.f.r; } if (tr && !tr.id) for (const b of this.wide(this.about2(one, this.now), one)) { const own = b.b.find(([name]) => name === n); if (own) return own[1]; } }
    for (const { i, m } of this.near(this.byName.get(n), one)) {
      if (m.k !== "type" || this.busy.has(m)) continue; if (tr && this.traitOfImpl(i)?.tr !== tr) continue; this.busy.add(m);
      try { const env = this.tried(() => this.match(i, one, a.length ? a : undefined), true); if (env) return this.swap(this.type(m.t, i.scope), env); } finally { this.busy.delete(m); }
    }
    return undefined;
  }
  /** What stands behind a pointer: `Box<T>` leads to `T`. */
  private behind(t: Type): Type | undefined {
    const one = this.real(t); if (one.k === "ref") return one.t; if (one.k !== "adt" && one.k !== "par" && one.k !== "some" && one.k !== "proj" || one.k === "adt" && (one.d.k === "prim" || one.d.k === "far")) return undefined; const tr = this.std("Deref", "ops"); if (!tr) return undefined;
    if (one.k !== "adt") return this.wide(this.about2(one, this.now), one).some(b => b.tr === tr) ? { k: "proj", t: one, tr, a: [], n: "Target" } : undefined; return this.guard(() => this.project(one, tr, "Target", []));
  }

  // Parts of types

  /** The part with this name that a type itself has, not looking behind pointers. `ref`: only what borrows its value. */
  private part(t: Type, name: string, s: Scope, how: "all" | "own" | "ref" | "mut"): Found | undefined {
    const one = this.real(t), traits: Found[] = [], can = (m: RMember) => how === "all" ? m.k !== "type" && m.k !== "mac" : m.k === "fun" && !!m.self && (how === "own" ? m.self !== "ref" && m.self !== "mut" : m.self === how);
    if (one.k === "any" || one.k === "var" && !one.num) return undefined; const entries = this.near(this.byName.get(name), one), hidden = (i: Impl) => !!i.local && !this.within(s.mod, i.mod);
    // A method of a trait is only there where the trait is.
    const closed = (tr: Trait | undefined) => how !== "all" && !!tr && !tr.mod.block && !HELPERS.has(tr.n) && !this.sees(s.mod, tr) && !this.around(s, tr);
    for (const { i, m } of entries) if (!i.d.as && can(m) && !hidden(i)) { const env = this.tried(() => this.match(i, one), true); if (env) return { m, env, scope: i.scope, d: i, ...this.named2(i, m) }; }
    if (one.k === "par" || one.k === "some" || one.k === "dyn" || one.k === "proj") for (const b of this.wide(this.about2(one, s), one)) { const m = b.tr.d.d.find(m => m.k !== "mac" && m.n === name && can(m)); if (m) return this.ofTrait(b, m, one); }
    const several: Array<{ i: Impl; m: RMember }> = [];
    for (const { i, m } of entries) if (i.d.as && can(m) && !hidden(i)) { if (i.key === "*" && this.busy.has(i)) continue; if (i.key === "*") this.busy.add(i); try { const env = this.tried(() => this.match(i, one)); if (env) { const tr = this.traitOfImpl(i)?.tr; if (closed(tr)) continue; several.push({ i, m }); traits.push({ m, env, scope: i.scope, d: i, ...(tr ? { tr } : {}), ...this.named2(i, m) }); } } finally { if (i.key === "*") this.busy.delete(i); } if (traits.length > 40) break; }
    if (traits.length) {
      let at = traits.length > 1 ? traits.findIndex(found => found.tr && this.sees(s.mod, found.tr)) : 0; if (at < 0) at = 0; const found = traits[at], more = several.filter((_, own) => traits[own].tr === found.tr);
      if (more.length > 1 || found.tr?.d.g?.length) return { ...found, more, on: one }; const env = this.tried(() => this.match(several[at].i, one), true); return env ? { ...found, env } : found;
    }
    let other: Found | undefined; for (const { tr, m } of this.inTraits.get(name) ?? []) { if (!can(m) || closed(tr)) continue; const b = this.offers(one, tr); if (!b) continue; const found = this.ofTrait(b, m, one); if (this.sees(s.mod, tr)) return found; other ??= found; } return other;
  }
  /** Inside an `impl` of a trait, that trait needs no import. */
  private around(s: Scope, tr: Trait): boolean { for (let at: Scope | undefined = s; at; at = at.up) if (at.of) return ("scope" in at.of ? this.traitOfImpl(at.of)?.tr : at.of) === tr; return false; }
  private within(mod: Mod, block: Mod): boolean { for (let at: Mod | undefined = mod; at; at = at.up) if (at === block) return true; return false; }
  private named2(i: Impl, m: RMember): { id?: string; far?: true } { const id = m.k === "mac" ? undefined : this.idOf(i, m); return id ? { id } : { far: true }; }
  private ofTrait(b: Bound, m: RMember, self: Type): Found { return { m, env: this.traitEnv(b, self), scope: this.traitScope(b.tr), tr: b.tr, d: b.tr, ...(b.tr.id && m.k !== "mac" ? { id: `${b.tr.id}.${m.n}` } : { far: true as const }) }; }
  private readonly seen = new WeakMap<Mod, Set<Trait>>();
  private sees(mod: Mod, tr: Trait): boolean {
    let list = this.seen.get(mod); if (!list) {
      // A trait can be passed on under another name, or as `_`, through any number of modules.
      this.seen.set(mod, list = new Set()); const from = new Set([mod]);
      for (const at of from) for (const { u } of at.uses) for (const d of this.imported(at, u, "t")) if (!u.all && d.k === "trait") list.add(d); else if (u.all && d.k === "mod") from.add(d.m);
    }
    return list.has(tr) || this.lookup(mod, tr.n, "t").includes(tr) || !!mod.block && !!mod.up && this.sees(mod.up, tr);
  }
  /** Looks for a method as Rust does: the type, a reference to it, then what stands behind it. */
  private method(t: Type, name: string, s: Scope): { f: Found; self: Type } | undefined {
    let at: Type | undefined = t; for (let count = 0; at && count < 9; count += 1) {
      const one = this.known(at); if (one.k === "any" || one.k === "var" && !one.num) return undefined; const found = (one.k === "ref" ? this.part(one.t, name, s, one.m ? "mut" : "ref") : undefined) ?? this.part(one, name, s, "own") ?? this.part(one, name, s, "ref") ?? this.part(one, name, s, "mut"); if (found) return { f: found, self: one };
      at = this.behind(one);
    }
    return undefined;
  }
  private signature(d: RFun, up: Scope): Signature {
    const kept = this.signatures.get(d); if (kept) return kept; const s = this.scopeOf(d, up), own: Signature = { p: [], r: ANY, self: !!d.self, scope: s }; this.signatures.set(d, own); const self = this.above(up);
    if (d.self) own.p.push(d.self === "own" ? self : d.self === "ref" ? { k: "ref", t: self } : d.self === "mut" ? { k: "ref", t: self, m: true } : this.type(d.self, s));
    // `impl Trait` as a parameter is a type parameter without a name.
    d.p.forEach(({ t }) => own.p.push(this.nameless(t, s))); const r = d.r ? this.type(d.r, s) : UNIT, future = this.std("Future", "future"); own.r = d.later && future ? { k: "some", b: [{ tr: future, a: [], b: [["Output", r]] }] } : r; return own;
  }
  private nameless(t: RType, s: Scope): Type { if (t.k === "impl") { const g: Gen = { n: "impl" }, list = this.bounds(s); s.gens!.set(` ${s.gens!.size}`, g); list.push({ t: { k: "par", g }, b: this.list(t.b, s) }); return { k: "par", g }; } if (t.k === "ref") return { k: "ref", t: this.nameless(t.t, s), ...(t.m ? { m: t.m } : {}) }; return this.type(t, s); }
  private above(s: Scope | undefined): Type { for (let at = s; at; at = at.up) if (at.self || at.of) return this.self(at); return ANY; }
  // Calls

  /** A function with new unknowns for its type parameters. What is asked of them is checked as soon as they are known. */
  private open(sig: Signature, env: Env, given?: Type[], over?: Scope): Opened {
    const all = new Map(env); let at = 0; for (const [name, g] of sig.scope.gens ?? []) all.set(g, given && name[0] !== " " && given[at] ? given[at++] : this.fresh());
    if (over?.gens) for (const g of over.gens.values()) if (!all.has(g)) all.set(g, this.fresh());
    const known = [...this.bounds(sig.scope), ...(over && over !== sig.scope.up ? [] : over?.about?.length ? this.bounds(over) : [])].flatMap(({ t, b }) => { const own = this.swap(t, all); return b.filter(one => one.f || one.b.length || one.a.length).map(one => ({ t: own, b: this.swapped(one, all) })); });
    return { p: sig.p.map(one => this.swap(one, all)), r: this.swap(sig.r, all), known };
  }
  private fields(d: Def, env: Env): Type[] { const f = d.k === "struct" || d.k === "variant" ? d.d.f : []; const own = (d.k === "variant" ? d.of : d) as Def & { k: "struct" | "enum" }, s = this.scopeOf(own.d, { mod: d.mod }); s.self ??= this.plain(own); return f.map(one => this.swap(this.type(one.t, s), env)); }
  private readonly plains = new WeakMap<object, Type>();
  /** A type with its own parameters. */
  private plain(d: Def & { k: "struct" | "enum" }): Type { let t = this.plains.get(d.d); if (!t) { const s = this.scopeOf(d.d, { mod: d.mod }); this.plains.set(d.d, t = { k: "adt", d, a: [...s.gens!.values()].map(g => ({ k: "par", g })) }); } return t; }
  private insideOf(t: Type & { k: "adt" }): Env { return t.d.k === "prim" || t.d.k === "far" ? NONE : new Map([...this.scopeOf(t.d.d, { mod: t.d.mod }).gens!.values()].map((g, at) => [g, t.a[at] ?? ANY])); }
  /** A struct or variant that is made like a function is called. */
  private maker(d: Def & { k: "struct" | "variant" }, t: Type): Opened | Type {
    const own = this.real(t); if (own.k !== "adt") return ANY; if (d.d.form === "unit") return own; const f = this.fields(d, this.insideOf(own)), s = this.scopeOf(d.k === "variant" ? d.of.d : d.d, { mod: d.mod });
    return { p: f, r: own, known: s.about?.length ? this.bounds(s).flatMap(({ t: about, b }) => b.filter(one => one.f).map(one => ({ t: this.swap(about, this.insideOf(own)), b: this.swapped(one, this.insideOf(own)) }))) : [] };
  }
  private member(f: Found, given?: Type[]): Opened | Type {
    if (f.m.k === "const") return this.swap(this.type(f.m.t, f.scope), f.env); if (f.m.k !== "fun") return ANY;
    return this.open(this.signature(f.m, f.scope), f.env, given, f.d && "scope" in f.d ? f.scope : undefined);
  }
  /** `_` stands for something to find out. */
  private written(t: RType, s: Scope, into?: Set<string>): Type { return this.unknown(this.type(t, s, into)); }
  private unknown(t: Type, depth = 0): Type {
    if (t === ANY || depth > 12) return this.fresh(); switch (t.k) { case "adt": return t.a.length ? { k: "adt", d: t.d, a: t.a.map(one => this.unknown(one, depth + 1)) } : t; case "ref": case "ptr": case "arr": return { ...t, t: this.unknown(t.t, depth + 1) }; case "tup": return { k: "tup", l: t.l.map(one => this.unknown(one, depth + 1)) }; case "fn": return { k: "fn", p: t.p.map(one => this.unknown(one, depth + 1)), r: this.unknown(t.r, depth + 1) }; default: return t; }
  }
  /** What a path to a value stands for. */
  private value(p: RPath, s: Scope, into?: Set<string>): { o: Opened | Type; f?: Found; /** `Trait::name`, where the type is only known later. */ late?: { t: Type; tr: Trait; n: string; a: Type[] } } {
    const n = p.s.length, last = p.s[n - 1]; if (n === 1 && !p.q && !p.top) for (let at: Scope | undefined = s; at; at = at.up) { const own = at.names?.get(last.n); if (own) return { o: own }; }
    const given = last.a?.length ? last.a.map(one => this.written(one, s, into)) : undefined, none = { o: ANY };
    if (p.q) {
      const t = this.written(p.q.t, s, into), b = p.q.as && this.bound({ k: "path", p: p.q.as }, s, into); if (n > 1) return this.ofType(this.place({ q: p.q, s: p.s.slice(0, -1) }, s, into), last.n, given, s, into);
      if (b) return this.ofTraitName(b.tr, last.n, t, given, s, into, b.a.map(one => this.unknown(one))); return this.ofType(t, last.n, given, s, into);
    }
    const found = this.walk(p, s, "v", into); for (const one of p.s) if (one !== last && one !== p.s[found?.at ?? -1]) for (const a of one.a ?? []) this.type(a, s, into);
    if (!found) { if (n < 2 || !/^[A-Z]/.test(p.s[n - 2].n)) return none; const t = this.foreign(this.nameOf({ s: p.s.slice(0, -1) }, s.mod), p.s[n - 2].a?.map(one => this.written(one, s, into)) ?? []); return this.ofType(t, last.n, given, s, into); }
    if (found.t) { if (n === 1) { const own = this.real(found.t); return own.k === "adt" && own.d.k === "struct" ? { o: this.maker(own.d, own) } : { o: ANY }; } return this.ofType(n > 2 ? this.below(found.t, p.s.slice(0, -1), 1, s, into) : found.t, last.n, given, s, into); }
    const d = found.d!, own = p.s[found.at].a?.map(one => this.written(one, s, into));
    if (found.at === n - 1) switch (d.k) {
      case "fun": return { o: this.open(this.signature(d.d, { mod: d.mod }), NONE, given) }; case "const": return { o: this.constant(d) };
      case "struct": return { o: this.maker(d, this.made(d, own, true)) }; case "variant": return { o: this.maker(d, this.made(d, p.s[found.at - 1]?.a?.map(one => this.written(one, s)) ?? own, true)) }; default: return none;
    }
    if (d.k === "trait" && found.at === n - 2) return this.ofTraitName(d, last.n, this.fresh(), given, s, into, own);
    return this.ofType(found.at < n - 2 ? this.below(this.made(d, own, true), p.s.slice(0, -1), found.at + 1, s, into) : this.made(d, own, true), last.n, given, s, into);
  }
  private constant(d: Def & { k: "const" }): Type { return d.d.t ? this.type(d.d.t, { mod: d.mod }) : ANY; }
  private ofType(t: Type, name: string, given: Type[] | undefined, s: Scope, into?: Set<string>): { o: Opened | Type; f?: Found } {
    const own = this.real(t); if (own.k === "adt" && own.d.k === "enum") { const v = this.variant(own.d, name)[0]; if (v?.k === "variant") { this.use(v.id, into); return { o: this.maker(v, own) }; } }
    const f = this.part(own, name, s, "all"); if (!f) return { o: own.k === "adt" && own.d.k === "far" && MAKES.has(name) ? { p: [], r: own, known: [] } : ANY }; if (f.m.k === "const" && f.tr) this.use(f.tr.id && `${f.tr.id}.${name}`, into); else if (!f.more) this.use(f.id, into); return { o: this.member(f, given), f: f.m.k === "const" ? { ...f, more: undefined } : f };
  }
  private ofTraitName(tr: Trait, name: string, t: Type, given: Type[] | undefined, s: Scope, into?: Set<string>, a?: Type[]): ReturnType<RustIndex["value"]> {
    const own = this.family(tr).find(one => one.d.d.some(m => m.k !== "mac" && m.n === name)) ?? tr, m = own.d.d.find(m => m.k !== "mac" && m.n === name); if (!m) return { o: ANY };
    const f = this.ofTrait({ tr: own, a: own.d.g?.map((_, at) => (own === tr ? a?.[at] : undefined) ?? this.fresh()) ?? [], b: [] }, m, t); return { o: this.member(f, given), late: { t, tr: own, n: name, a: own === tr ? a ?? [] : [] } };
  }
  /** Names what `Trait::name` or a sign leads to, once the type is known. */
  private lead(t: Type, tr: Trait, name: string, a: Type[], into: Set<string> | undefined, own = true, else2?: string): void {
    if (!into) return; const now = this.now, find = (): boolean => {
      const one = this.real(t); if (one.k === "var") return false; const i = one.k === "any" ? undefined : this.implFor(one, tr, a), m = i?.d.d.find(m => m.k !== "mac" && m.n === name) ?? i?.d.d.find(m => m.k !== "mac" && m.n === else2); this.use(i && m && m.k !== "mac" && m.k !== "const" ? this.idOf(i, m) : own ? tr.id && `${tr.id}.${name}` : undefined, into); return true;
    };
    this.later(find, () => { if (own) this.use(tr.id && `${tr.id}.${name}`, into); }); void now;
  }
  private implFor(t: Type, tr: Trait, a: Type[]): Impl | undefined { for (const i of this.near(this.byTrait.get(tr.n), t)) if (i.key !== "*" && this.traitOfImpl(i)?.tr === tr && this.tried(() => this.match(i, t, a.length ? a : undefined))) return i; if (t.k === "ref") return this.implFor(this.real(t.t), tr, a); for (const i of this.near(this.byTrait.get(tr.n), t)) if (i.key === "*" && !this.busy.has(i) && this.traitOfImpl(i)?.tr === tr && this.tried(() => this.match(i, t, a.length ? a : undefined))) return i; return undefined; }
  /** Of several `impl` blocks for one trait, the one that takes these values. */
  private choose(f: Found, args: Type[], given: Type[] | undefined, skip: number): { f: Found; o: Opened | Type } {
    for (const { i, m } of f.more ?? []) {
      let o: Opened | Type = ANY; const env = this.tried(() => { const own = this.match(i, f.on!); if (!own) return undefined; o = this.member({ ...f, m, env: own, scope: i.scope, d: i }, given); return !("p" in o) || "k" in o || args.every((a, at) => (o as Opened).p[at + skip] === undefined || this.give((o as Opened).p[at + skip], a)) ? own : undefined; }, true);
      if (env) { const { id: _, far: __, more: ___, ...rest } = f; void _; void __; void ___; return { f: { ...rest, m, env, scope: i.scope, d: i, ...this.named2(i, m) }, o }; }
    }
    // A trait of another package may have further `impl` blocks there.
    if (f.tr && !f.tr.id) { const { id: _, ...rest } = f; void _; return { f: { ...rest, far: true }, o: this.member(f, given) }; } return { f, o: this.member(f, given) };
  }
  private wanted(t: Type | undefined, o: Opened): { p: Type[]; r: Type } | undefined {
    if (!t) return undefined; const one = this.real(t); if (one.k === "fn") return one; if (one.k === "dyn" || one.k === "some") return this.wide(one.b, one).find(b => b.f)?.f; if (one.k === "adt" && one.d.n === "Box" && one.a[0]) return this.wanted(one.a[0], o); if (one.k === "ref") return this.wanted(one.t, o);
    for (const { t: about, b } of o.known) if (b.f && this.real(about) === one) return b.f; return one.k === "par" ? this.wide(this.about2(one, this.now), one).find(b => b.f)?.f : undefined;
  }
  /** Reads what is given to a call. Closures come last, when the types around them are known. */
  private pass(o: Opened | Type, args: RExpr[], done: Array<Type | undefined>, skip: number, s: Scope, into?: Set<string>): Type {
    if ("k" in o) { const own = this.known(o), f = own.k === "fn" ? own : this.wanted(own, { p: [], r: ANY, known: [] }); if (!f) { args.forEach((a, at) => { if (!done[at]) this.eval(a, s, into); }); return ANY; } o = { p: f.p, r: f.r, known: [] }; }
    const open = o; args.forEach((a, at) => { if (a.k === "fn") return; const t = done[at] ?? this.eval(a, s, into, open.p[at + skip]); if (open.p[at + skip]) this.give(open.p[at + skip], t); });
    for (const { t, b } of open.known) this.later(() => { const one = this.real(t); if (one.k === "var" && !one.num) return false; this.holds(one, b); return true; });
    args.forEach((a, at) => { if (a.k !== "fn") return; this.wake(); const want = this.wanted(open.p[at + skip], open), t = this.closure(a, s, into, want); if (open.p[at + skip]) this.give(open.p[at + skip], t); });
    if (open.known.length) this.wake(); return open.r;
  }
  private closure(x: RExpr & { k: "fn" }, s: Scope, into?: Set<string>, want?: { p: Type[]; r: Type }): Type {
    const p = x.p.map((one, at): Type => { const t = one.t ? this.written(one.t, s, into) : this.fresh(); if (want?.p[at]) this.unify(t, want.p[at]); return t; }), r = x.r ? this.written(x.r, s, into) : this.fresh(), own: Scope = { up: s, mod: s.mod, names: new Map(), ret: r, out: ANY };
    x.p.forEach((one, at) => this.pattern(one.p, p[at], own, into)); if (want && !x.later) { const back = this.real(want.r); if (back.k !== "var" && back.k !== "proj") this.unify(r, back); } const found = this.eval(x.x, own, into, r); if (!this.empty(x.x)) this.give(r, found); return { k: "fn", p, r: x.later ? this.promise(r) : r };
  }
  private promise(t: Type): Type { const tr = this.std("Future", "future"); return tr ? { k: "some", b: [{ tr, a: [], b: [["Output", t]] }] } : ANY; }
  private call(x: RExpr & { k: "call" }, s: Scope, into?: Set<string>): Type {
    if (x.x.k !== "path") return this.pass(this.eval(x.x, s, into), x.a, [], 0, s, into);
    const { o, f, late } = this.value(x.x.p, s, into), given = x.x.p.s.at(-1)!.a?.map(one => this.written(one, s));
    if (f?.more) { const done = x.a.map(a => a.k === "fn" ? undefined : this.eval(a, s, into)), own = this.choose(f, done.map(one => one ?? ANY), given, 0); this.use(own.f.id, into); return this.pass(own.o, x.a, done, 0, s, into); }
    if (late && !("k" in o)) {
      const done = x.a.map(a => a.k === "fn" ? undefined : this.eval(a, s, into)), m = late.tr.d.d.find((m): m is RFun => m.k === "fun" && m.n === late.n);
      // `Read::read(&a)`: what comes first says whose it is.
      if (m?.self && done[0]) { let own: Type | undefined = this.known(done[0]); if (typeof m.self === "string" && m.self !== "own" && own.k === "ref") own = own.t; for (let count = 0; own && count < 6 && this.real(own).k !== "var" && !this.offers(own, late.tr); count += 1) own = this.behind(own); if (own) this.unify(late.t, own); }
      const r = this.pass(o, x.a, done, 0, s, into); this.lead(late.t, late.tr, late.n, late.a, into); return r;
    }
    return this.pass(o, x.a, [], 0, s, into);
  }
  private invoke(x: RExpr & { k: "meth" }, s: Scope, into?: Set<string>): Type {
    const t = this.eval(x.x, s, into), given = x.g?.map(one => this.written(one, s, into)), found = this.method(t, x.n, s); if (!found) { if (PROJECTS.has(x.n) && !x.a.length) return this.projected(t); for (const a of x.a) this.eval(a, s, into); return ANY; }
    let { f } = found, o: Opened | Type, done: Array<Type | undefined> = [];
    if (f.more) { done = x.a.map(a => a.k === "fn" ? undefined : this.eval(a, s, into)); ({ f, o } = this.choose(f, done.map(one => one ?? ANY), given, 1)); } else o = this.member(f, given);
    this.use(f.id, into); if ("k" in o) { for (const a of x.a) this.eval(a, s, into); return ANY; } if (o.p[0] && f.m.k === "fun" && typeof f.m.self === "object") this.give(o.p[0], found.self);
    const r = this.pass(o, x.a, done, 1, s, into); if (f.far && into) this.convert(x.n, f, found.self, r, into); return r;
  }
  /** `self.project()` is written by a macro: the same fields, borrowed. */
  private projected(t: Type): Type { let at: Type | undefined = t; for (let count = 0; at && count < 6; count += 1) { const one: Type = this.known(at); if (one.k === "adt" && one.d.id) return one; at = this.behind(one); } return ANY; }
  private convert(name: string, f: Found, self: Type, r: Type, into: Set<string>): void {
    const lead = LEADS[name], to = lead && this.core.names.get(name === "to_string" ? "fmt" : name === "parse" ? "str" : "convert")?.[0]; if (!lead || to?.k !== "mod") return; const tr = to.m.names.get(lead[0])?.[0]; if (tr?.k !== "trait") return;
    if (name === "to_string") return this.lead(self, tr, lead[1], [], into, false); if (name === "into" && f.tr?.n !== "Into" || name === "try_into" && f.tr?.n !== "TryInto") return;
    const from = this.stripped(self).k; if (from === "par" || from === "some" || from === "proj" || from === "dyn") return; if (name === "into") return this.lead(r, tr, lead[1], [self], into, false); const one = this.real(r); if (one.k === "adt" && one.a[0]) this.lead(one.a[0], tr, lead[1], name === "parse" ? [] : [self], into, false);
  }

  // Patterns

  private pattern(p: RPattern, t: Type, s: Scope, into?: Set<string>, by?: "ref" | "mut"): void {
    if (p.k === "any" || p.k === "rest") return; if (p.k === "mac") { this.eval(p.x, s, into); return; } if (p.k === "or") { for (const one of p.l) this.pattern(one, t, s, into, by); return; }
    if (p.k === "bind") {
      if (!p.p && !p.ref) { const d = this.lookup(s.mod, p.n, "v", !/^[A-Z]/.test(p.n))[0]; if (d && (d.k === "const" || (d.k === "struct" || d.k === "variant") && d.d.form === "unit")) { this.use(d.id, into); if (d.k !== "const") this.unify(this.stripped(t), this.made(d, undefined, true)); return; } }
      (s.names ??= new Map()).set(p.n, by || p.ref ? { k: "ref", t, ...(by === "mut" ? { m: true as const } : {}) } : t); if (p.p) this.pattern(p.p, t, s, into, by); return;
    }
    if (p.k === "ref") { const one = this.known(t); this.pattern(p.p, one.k === "ref" ? one.t : ANY, s, into); return; }
    let own = this.known(t); while (own.k === "ref") { by = own.m && by !== "ref" ? "mut" : "ref"; own = this.known(own.t); }
    switch (p.k) {
      case "lit": for (const x of [p.x, p.y]) if (x) this.unify(own, this.stripped(this.eval(x, s, into))); return;
      case "path": { const { o } = this.value(p.p, s, into); if ("k" in o) this.unify(own, o); return; }
      case "tup": { const rest = p.l.findIndex(one => one.k === "rest"); if (own.k === "var" && rest < 0) { const made: Type = { k: "tup", l: p.l.map(() => this.fresh()) }; this.unify(own, made); own = made; } const l = own.k === "tup" ? own.l : []; p.l.forEach((one, at) => this.pattern(one, l[rest >= 0 && at > rest ? l.length - p.l.length + at : at] ?? ANY, s, into, by)); return; }
      case "arr": { let one = own; for (let count = 0; one.k !== "arr" && count < 4; count += 1) { const next = this.behind(one); if (!next) break; one = this.real(next); } const item = one.k === "arr" ? one.t : ANY; for (const each of p.l) if (each.k === "bind" && each.p?.k === "rest") (s.names ??= new Map()).set(each.n, { k: "ref", t: { k: "arr", t: item } }); else this.pattern(each, item, s, into, by); return; }
      case "of": { const { o } = this.value(p.p, s, into); if ("k" in o) { for (const one of p.l) this.pattern(one, ANY, s, into, by); return; } this.unify(own, o.r); const rest = p.l.findIndex(one => one.k === "rest"); p.l.forEach((one, at) => this.pattern(one, o.p[rest >= 0 && at > rest ? o.p.length - p.l.length + at : at] ?? ANY, s, into, by)); return; }
      case "rec": { const made = this.shape(p.p, s, into); if (made) this.unify(own, made.t); for (const [n, one] of p.f) { const t = made ? this.named3(made, n, into) : ANY; if (one) this.pattern(one, t, s, into, by); else (s.names ??= new Map()).set(n, by ? { k: "ref", t, ...(by === "mut" ? { m: true as const } : {}) } : t); } return; }
    }
  }
  private stripped(t: Type): Type { let one = this.real(t); while (one.k === "ref") one = this.real(one.t); return one; }
  /** The struct or variant in `Name { … }`. */
  private shape(p: RPath, s: Scope, into?: Set<string>): { t: Type; d: Def & { k: "struct" | "variant" } } | undefined {
    if (!p.q && p.s.length > 1) { const found = this.walk({ ...p, s: p.s.slice(0, -1) }, s, "t"); const last = p.s.at(-1)!; const t = found?.t ?? (found?.d?.k === "type" || found?.d?.k === "enum" && found.at === p.s.length - 2 ? this.made(found.d, p.s[found.at].a?.map(one => this.written(one, s, into)), true) : undefined), own = t && this.real(t);
      if (own?.k === "adt" && own.d.k === "enum") { const v = this.variant(own.d, last.n)[0]; if (v?.k === "variant") { if (!found!.t) this.walk({ ...p, s: p.s.slice(0, -1) }, s, "t", into); this.use(v.id, into); return { t: own, d: v }; } } }
    if (p.q) { const t = this.real(this.place(p, s, into)); return t.k === "adt" && t.d.k === "struct" ? { t, d: t.d } : undefined; }
    const found = this.walk(p, s, "t", into); if (found?.d?.k === "variant" || !found) { const d = found?.d ?? this.walk(p, s, "v", into)?.d; return d?.k === "variant" ? { t: this.made(d, undefined, true), d } : undefined; }
    const t = this.real(found.t ? this.below(found.t, p.s, 1, s, into) : this.made(found.d!, p.s[found.at].a?.map(one => this.written(one, s, into)), true)); return t.k === "adt" && t.d.k === "struct" ? { t, d: t.d } : undefined;
  }
  private named3({ t, d }: { t: Type; d: Def & { k: "struct" | "variant" } }, n: string, into?: Set<string>): Type {
    const at = d.d.f.findIndex(one => one.n === n), one = this.real(t); if (at < 0 || one.k !== "adt") return ANY; this.use(d.id && (d.k === "struct" && d.d.form === "record" ? `${d.id}.${n}` : d.id), into); return this.fields(d, this.insideOf(one))[at];
  }
  private field(t: Type, n: string, into?: Set<string>): Type {
    let at: Type | undefined = t; for (let count = 0; at && count < 9; count += 1) { const one: Type = this.known(at); if (one.k === "tup") return one.l[Number(n)] ?? ANY; if (one.k === "adt" && one.d.k === "struct" && one.d.d.f.some(f => f.n === n)) return this.named3({ t: one, d: one.d }, n, into); at = this.behind(one); } return ANY;
  }

  // Expressions

  private empty(x: RExpr): boolean { return x.k === "ret" || x.k === "break" || x.k === "next" || x.k === "block" && !x.b.x && x.b.s.some(one => one.k === "x" && this.empty(one.x)); }
  private join(a: Type | undefined, b: Type): Type { if (!a || this.real(a).k === "any") return b; this.give(a, b); return a; }
  private blockOf(b: RBlock, up: Mod): Mod {
    let own = this.blocks.get(b); if (own === undefined) { const items = b.s.flatMap(one => one.k === "item" ? [one.d] : []); own = items.length ? { ...this.mod(up.file, up, up.folder), block: true } : null; if (own) { own.root = up.root; this.blocks.set(b, own); this.fill(own, items); } else this.blocks.set(b, null); } return own ?? up;
  }
  private block(b: RBlock, s: Scope, into?: Set<string>, want?: Type): Type {
    const mod = this.blockOf(b, s.mod), own: Scope = { up: s, mod, names: new Map() }; let last: Type = UNIT, ended = false;
    for (const one of b.s) {
      if (one.k === "let") { const t = one.t ? this.written(one.t, own, into) : this.fresh(); if (one.x) { const found = this.eval(one.x, own, into, t); if (one.t) this.give(t, found); else { const real = this.real(found); if (one.p.k === "bind") { this.pattern(one.p, real, own, into); if (one.e) this.block(one.e, own, into); continue; } this.unify(t, real); } } if (one.e) this.block(one.e, own, into); this.pattern(one.p, t, own, into); }
      else if (one.k === "x") { this.eval(one.x, own, into); if (this.empty(one.x) || one.x.k === "mac" && NEVER.has(one.x.m.p.s.at(-1)!.n)) ended = true; } else if (into) this.inner(one.d, mod, own, into);
    }
    if (b.x) last = this.eval(b.x, own, into, want); else if (ended) last = ANY; return last;
  }
  /** What is defined inside a function belongs to that function. */
  private inner(d: RItem, mod: Mod, s: Scope, into: Set<string>): void {
    if (d.k === "use") { for (const u of d.l) for (const ns of u.all ? ["t"] as const : ["t", "v", "m"] as const) for (const one of this.imported(mod, u, ns)) this.use(one.id, into); return; } if (d.k === "mod" || d.k === "rules") return; const work = (one: RWork) => this.part2(mod, one, into);
    if (d.k === "mac") { this.macro(d.x, { mod, up: s }, into); return; } work({ d, at: [] }); if (d.k === "enum") for (const one of d.v) work({ d: one, at: [] }); if (d.k === "struct" && d.form === "record") for (const one of d.f) work({ in: d, d: one, at: [] }); if (d.k === "impl" || d.k === "trait") for (const one of d.d) work({ in: d, d: one, at: [] });
  }
  private levelsOfCode = 0;
  private eval(x: RExpr, s: Scope, into?: Set<string>, want?: Type): Type { if (this.levelsOfCode >= 400) return ANY; this.levelsOfCode += 1; try { return this.read(x, s, into, want); } finally { this.levelsOfCode -= 1; } }
  private read(x: RExpr, s: Scope, into?: Set<string>, want?: Type): Type {
    switch (x.k) {
      case "lit": return x.n === "int" || x.n === "float" ? this.fresh(x.n) : x.n === "str" ? { k: "ref", t: this.named("str") } : x.n === "bytes" ? { k: "ref", t: { k: "arr", t: this.named("u8") } } : this.named(x.n);
      case "path": { if (x.p.s.length === 1 && x.p.s[0].n === "self") for (let at: Scope | undefined = s; at; at = at.up) { const own = at.names?.get("self"); if (own) return own; } const { o, f, late } = this.value(x.p, s, into); if (f?.more) this.use(f.id, into); if (late) this.lead(late.t, late.tr, late.n, late.a, into); return "k" in o ? o : this.asValue(o); }
      case "call": return this.call(x, s, into); case "meth": return this.invoke(x, s, into);
      case "field": return this.field(this.eval(x.x, s, into), x.n, into);
      case "idx": return this.index(this.eval(x.x, s, into), this.eval(x.i, s, into), s, into);
      case "un": {
        if (x.o.startsWith("&")) { const back = want && this.real(want); return { k: "ref", t: this.eval(x.x, s, into, back?.k === "ref" ? back.t : undefined), ...(x.o === "&mut" ? { m: true } : {}) }; } const t = this.eval(x.x, s, into), one = this.known(t);
        if (x.o === "*") { if (one.k === "ptr") return one.t; const tr = this.std("Deref", "ops"); if (tr && one.k === "adt") this.lead(one, tr, "deref", [], into, false); return this.behind(one) ?? ANY; } const own = this.stripped(one); if (own.k === "adt" && own.d.k !== "prim") { const sign = x.o === "-" ? ["Neg", "neg"] : ["Not", "not"], tr = this.std(sign[0], "ops"); if (tr) { this.lead(one, tr, sign[1], [], into, false); return this.project(one, tr, "Output", []) ?? ANY; } } return own;
      }
      case "bin": return this.sign(x, s, into);
      case "set": { const l = this.eval(x.l, s, into), r = this.eval(x.x, s, into, l); if (!x.o) this.give(l, r); else if (SIGNS[x.o]) { const one = this.known(l), tr = one.k === "adt" && one.d.k !== "prim" ? this.std(`${SIGNS[x.o][0]}Assign`, "ops") : undefined; if (tr) this.lead(one, tr, `${SIGNS[x.o][1]}_assign`, [r], into, false); else if (one.k === "var" && this.stripped(r).k !== "any") this.unify(one, this.stripped(r)); } return UNIT; }
      case "as": { this.eval(x.x, s, into); return this.written(x.t, s, into); }
      case "try": { const one = this.known(this.eval(x.x, s, into)); return one.k === "adt" && one.a.length ? one.d.n === "Poll" ? { k: "adt", d: one.d, a: [this.inside2(one.a[0])] } : one.a[0] : ANY; }
      case "wait": { const one = this.known(this.eval(x.x, s, into)), tr = this.std("Future", "future"); if (one.k === "any" || !tr) return ANY; return this.project(one, tr, "Output", []) ?? this.project(one, this.std("IntoFuture", "future"), "Output", []) ?? ANY; }
      case "range": { const t: Type = this.fresh(); for (const one of [x.x, x.y]) if (one) this.give(t, this.eval(one, s, into)); return x.x && x.y ? this.named("Range", "ops", [t]) : x.x ? this.named("RangeFrom", "ops", [t]) : x.y ? this.named("RangeTo", "ops", [t]) : this.named("RangeFull", "ops"); }
      case "tup": { const back = want && this.real(want); return { k: "tup", l: x.l.map((one, at) => this.eval(one, s, into, back?.k === "tup" ? back.l[at] : undefined)) }; }
      case "arr": { let t: Type | undefined; for (const one of x.l) t = this.join(t, this.eval(one, s, into)); return { k: "arr", t: t ?? this.fresh() }; } case "rep": { const t = this.eval(x.x, s, into); this.eval(x.c, s, into); return { k: "arr", t }; }
      case "make": { const made = this.shape(x.p, s, into); for (const [n, one] of x.f) { const t = made ? this.named3(made, n, into) : ANY; const own = one ? this.eval(one, s, into, t) : this.read({ k: "path", p: { s: [{ n }] } }, s, into); this.give(t, own); } if (x.x) { const base = this.eval(x.x, s, into, made?.t); if (made) this.give(made.t, base); } return made?.t ?? ANY; }
      case "block": { if (!x.later) return this.block(x.b, s, into, want); const ret = this.fresh(), t = this.block(x.b, { up: s, mod: s.mod, ret }, into); if (this.real(t).k !== "any") this.give(ret, t); return this.promise(ret); }
      case "if": { const own: Scope = { up: s, mod: s.mod, names: new Map() }; this.eval(x.c, own, into); const t = this.eval(x.t, own, into, want); if (!x.e) return UNIT; const e = this.eval(x.e, s, into, want); return this.join(t, e); }
      case "let": { const t = this.eval(x.x, s, into); this.pattern(x.p, t, s, into); return this.named("bool"); }
      case "match": { const t = this.eval(x.x, s, into); let r: Type | undefined; for (const arm of x.a) { const one = this.arm(arm, t, s, into, want); r = this.join(r, one); } return r ?? ANY; }
      case "loop": { const out = this.fresh(); this.block(x.b, { up: s, mod: s.mod, out }, into); return this.real(out).k === "var" && !(out as Var).num ? ANY : out; }
      case "while": { const own: Scope = { up: s, mod: s.mod, names: new Map(), out: ANY }; this.eval(x.c, own, into); this.block(x.b, own, into); return UNIT; }
      case "for": { const own: Scope = { up: s, mod: s.mod, names: new Map(), out: ANY }; this.pattern(x.p, this.items(this.eval(x.x, s, into)), own, into); this.block(x.b, own, into); return UNIT; }
      case "fn": return this.closure(x, s, into, want && this.wanted(want, { p: [], r: ANY, known: [] }));
      case "ret": { let to: Type | undefined; for (let at: Scope | undefined = s; at && !to; at = at.up) to = at.ret; if (x.x) { const t = this.eval(x.x, s, into, to); if (to) this.give(to, t); } return ANY; }
      case "break": { let to: Type | undefined; for (let at: Scope | undefined = s; at && !to; at = at.up) to = at.out; if (x.x) { const t = this.eval(x.x, s, into); if (to) this.give(to, t); } return ANY; }
      case "next": return ANY; case "mac": return this.macro(x.m, s, into, want);
    }
  }
  private inside2(t: Type): Type { const one = this.real(t); return one.k === "adt" && one.a.length ? one.a[0] : ANY; }
  private arm(arm: RArm, t: Type, s: Scope, into?: Set<string>, want?: Type): Type { const own: Scope = { up: s, mod: s.mod, names: new Map() }; this.pattern(arm.p, t, own, into); if (arm.g) this.eval(arm.g, own, into); return this.eval(arm.x, own, into, want); }
  private asValue(o: Opened): Type { for (const { t, b } of o.known) this.later(() => { const one = this.real(t); if (one.k === "var" && !one.num) return false; this.holds(one, b); return true; }); return { k: "fn", p: o.p, r: o.r }; }
  /** What a `for` loop runs over. */
  private items(t: Type): Type { const one = this.known(t), tr = this.std("IntoIterator", "iter"); return one.k === "any" || !tr ? ANY : this.project(one, tr, "Item", []) ?? ANY; }
  private index(t: Type, i: Type, s: Scope, into?: Set<string>): Type {
    void s; void into; const tr = this.std("Index", "ops"); if (!tr) return ANY; let at: Type | undefined = t; for (let count = 0; at && count < 9; count += 1) { const one: Type = this.known(at); if (one.k === "arr") { const by = this.stripped(i); if (by.k === "adt" && by.d.id) return this.project(one, tr, "Output", [i]) ?? ANY; return by.k === "adt" && by.d.k !== "prim" ? one : one.t; } if (one.k === "any") return ANY; const found = one.k === "ref" ? undefined : this.project(one, tr, "Output", [i]); if (found) return found; at = this.behind(one); } return ANY;
  }
  private sign(x: RExpr & { k: "bin" }, s: Scope, into?: Set<string>): Type {
    const l = this.eval(x.x, s, into), r = this.eval(x.y, s, into), bool = this.named("bool"); if (x.o === "&&" || x.o === "||") return bool; const compare = COMPARE[x.o], one = this.known(l), a = this.stripped(one);
    if (compare) { const tr = this.std(compare[0], "cmp"), other = this.stripped(r); if (a.k === "adt" && a.d.k !== "prim") { if (tr) this.lead(one, tr, compare[1], [other], into, false, compare[0] === "PartialEq" ? "eq" : "partial_cmp"); } if (a.k === "var" || other.k === "var") this.unify(a, other); return bool; }
    const sign = SIGNS[x.o]; if (!sign) return ANY; const b = this.known(r), other = this.stripped(b), plain = (t: Type) => t.k === "var" && !!t.num || t.k === "adt" && t.d.k === "prim"; if (plain(a) && (plain(other) || other.k === "var" || other.k === "any")) { if (!x.o.includes("<") && !x.o.includes(">") && !this.tried(() => this.unify(a, other), true)) void 0; return a; }
    const tr = this.std(sign[0], "ops"); if (!tr) return ANY; if (a.k === "any" || a.k === "var") return a.k === "var" && plain(other) ? other : ANY; if (into) this.lead(one, tr, sign[1], [b], into, false); return this.guard(() => this.project(one, tr, "Output", [b]) ?? (one.k === "ref" ? this.project(a, tr, "Output", [b]) : undefined)) ?? ANY;
  }
  private macro(m: RMacro, s: Scope, into?: Set<string>, want?: Type): Type {
    const name = m.p.s.at(-1)!.n; if (into && name !== "extern") this.use(this.rules(m.p, s)?.id, into); const list = m.x?.map(one => this.eval(one, s, into, name === "dbg" ? want : undefined)); let made: Type = ANY; if (m.b) made = this.block(m.b, s, into);
    if (m.m) { const own: Scope = { up: s, mod: s.mod, names: new Map() }; this.pattern(m.m.p, this.eval(m.m.x, s, into), own, into); if (m.m.g) this.eval(m.m.g, own, into); }
    if (m.names && into) for (const p of m.names) { if (p.s.length === 1 && this.local(p.s[0].n, s)) continue; const before = into.size; if (!p.q) { const found = this.walk(p, s, "v", into); if (found?.t && p.s.length > 1 || found?.d && found.at < p.s.length - 1) this.value(p, s, into); else if (!found && into.size === before) this.walk(p, s, "t", into); } }
    switch (name) {
      case "vec": { const first = m.x?.[0]; if (first?.k === "rep" || first?.k === "arr") { const own = this.real(list![0]); return this.named("Vec", "vec", [own.k === "arr" ? own.t : ANY]); } let t: Type | undefined; for (const one of list ?? []) t = this.join(t, one); return this.named("Vec", "vec", [t ?? this.fresh()]); }
      case "format": return this.named("String", "string"); case "matches": case "cfg": return this.named("bool"); case "stringify": case "concat": case "env": case "include_str": case "file": case "module_path": return { k: "ref", t: this.named("str") }; case "line": case "column": return this.named("u32");
      case "write": case "writeln": return this.named("Result", "result", [UNIT, this.named("Error", "fmt")]); case "dbg": return list?.[0] ?? ANY; case "ready": return list?.[0] ? this.inside2(list[0]) : ANY; case "addr_of": return { k: "ptr", t: list?.[0] ?? ANY }; case "println": case "print": case "eprintln": case "eprint": case "assert": case "assert_eq": case "assert_ne": case "debug_assert": case "debug_assert_eq": case "debug_assert_ne": return UNIT;
      default: void made; return ANY;
    }
  }
  private local(name: string, s: Scope): boolean { for (let at: Scope | undefined = s; at; at = at.up) if (at.names?.has(name)) return true; return false; }
  private rules(p: RPath, s: Scope): Def | undefined {
    const name = p.s.at(-1)!.n; if (p.s.length === 1) { for (let at: Mod | undefined = s.mod; at; at = at.up) { const own = at.names.get(name)?.find(d => d.k === "rules") ?? at.macros?.get(name); if (own) return own; } const found = this.lookup(s.mod, name, "m")[0] ?? s.mod.root.macros?.get(name); if (found) return found; return undefined; }
    const found = this.walk(p, s, "m"); if (found?.d?.k === "rules") return found.d; const first = p.s[0].n, root = first === "crate" || first === "$crate" ? s.mod.root : this.crate(first, s.mod.file); return root?.macros?.get(name);
  }

  // Definitions

  private part2(mod: Mod, { in: inside, d }: RWork, into: Set<string>): void {
    const top: Scope = { mod }; let up = top; if (inside?.k === "impl") { const i = this.implOf.get(inside); if (!i) return; up = i.scope; } else if (inside?.k === "trait") { const tr = this.traitOf.get(inside); if (!tr) return; up = this.traitScope(tr); }
    this.steps = 0; const before = this.now, about = (g: RGeneric[] | undefined, w: RWhere[] | undefined, s: Scope) => { for (const one of g ?? []) { if (one.b) this.list(one.b, s, into); if (one.t) this.type(one.t, s, into); if (one.d) this.type(one.d, s, into); } for (const one of w ?? []) { this.type(one.t, s, into); this.list(one.b, s, into); } };
    const body = (x: RExpr | undefined, t: Type | undefined, s: Scope) => { if (x) { const found = this.eval(x, { up: s, mod: s.mod, names: new Map(), ...(t ? { ret: t } : {}) }, into, t); if (t) this.give(t, found); } };
    try {
      switch (d.k) {
        case "struct": case "enum": { const s = this.scopeOf(d, top); this.now = s; const own = mod.names.get(d.n)?.find(one => (one.k === "struct" || one.k === "enum") && one.d === d); if (own?.k === "struct" || own?.k === "enum") s.self ??= this.plain(own); about(d.g, d.w, s); if (d.k === "struct" && d.form === "tuple") for (const f of d.f) this.type(f.t, s, into); break; }
        case "part": { const s = this.scopeOf(inside as RStruct, top); this.now = s; const own = mod.names.get((inside as RStruct).n)?.find(one => one.k === "struct" && one.d === inside); if (own?.k === "struct") s.self ??= this.plain(own); this.type(d.t, s, into); break; }
        case "variant": { let s: Scope = top; for (const list of mod.names.values()) for (const one of list) if (one.k === "enum" && one.d.v.includes(d)) { s = this.scopeOf(one.d, top); s.self ??= this.plain(one); } this.now = s; for (const f of d.f) this.type(f.t, s, into); body(d.x, undefined, s); break; }
        case "trait": { const tr = this.traitOf.get(d); if (!tr) break; const s = this.traitScope(tr); this.now = s; about(d.g, d.w, s); this.list(d.up ?? [], s, into); for (const one of d.d) if (one.k === "mac") { const { d: _, ...own } = one.x; void _; this.macro(own, s, into); } break; }
        case "impl": { const i = this.implOf.get(d); if (!i) break; this.now = i.scope; about(d.g, d.w, i.scope); this.type(d.t, i.scope, into); if (d.as) this.bound({ k: "path", p: d.as }, i.scope, into); for (const one of d.d) if (one.k === "mac") { const { d: _, ...own } = one.x; void _; this.macro(own, i.scope, into); } break; }
        case "type": { const s = this.scopeOf(d, up); this.now = s; about(d.g, d.w, s); this.list(d.b ?? [], s, into); if (d.t) this.type(d.t, s, into); break; }
        case "const": { this.now = up; const t = d.t ? this.type(d.t, up, into) : undefined; body(d.x, t, up); break; }
        case "fun": {
          const sig = this.signature(d, up), s = sig.scope; this.now = s; about(d.g, d.w, s); if (d.self && typeof d.self === "object") this.type(d.self, s, into); for (const one of d.p) this.type(one.t, s, into); const r = d.r ? this.type(d.r, s, into) : UNIT; if (!d.b) break;
          const own: Scope = { up: s, mod: s.mod, names: new Map(), ret: r }; if (d.self) own.names!.set("self", sig.p[0]); d.p.forEach((one, at) => this.pattern(one.p, sig.p[at + (d.self ? 1 : 0)], own, into)); const found = this.block(d.b, own, into, r); if (d.b.x) this.give(r, found); break;
        }
        case "mac": this.now = top; this.macro(d.x, top, into); break; case "rules": break;
      }
      for (let turn = 0; turn < 3 && this.waiting.length; turn += 1) this.wake(); for (const { end } of this.waiting) end?.();
    } finally { this.waiting = []; this.now = before; }
  }
  uses(file: string, name: string): Set<string> {
    const facts = this.files.get(file)!, list = facts.chains.get(name); if (!list) return new Set();
    return answered(facts, this.state, name, into => { for (const work of list) { let mod = this.mods.get(file); for (const one of work.at) mod = this.inner2.get(one) ?? mod; if (mod) this.part2(mod, work, into); } });
  }
}
const join = (folder: string, more: string): string => { const parts = folder ? folder.split("/") : []; for (const one of more.replace(/\\/g, "/").split("/")) if (one === "..") parts.pop(); else if (one && one !== ".") parts.push(one); return parts.join("/"); };
/** Under which name an `impl` is looked for. `*` stands for every type. */
const keyOf = (t: RType, gens: Set<string>, name = (p: RPath) => p.s.at(-1)!.n): string => { switch (t.k) { case "path": return t.p.q || t.p.s.length === 1 && gens.has(t.p.s[0].n) || t.p.s.length > 1 && gens.has(t.p.s[0].n) ? "*" : name(t.p); case "ref": case "ptr": return keyOf(t.t, gens, name); case "arr": return "[]"; case "tup": return "()"; case "fn": return "fn"; case "dyn": case "impl": return t.b[0]?.k === "path" ? name(t.b[0].p) : "dyn"; default: return "*"; } };
let kept: RItem[] | undefined;
const library = (): RItem[] => kept ??= readRustFile(RUST_LIBRARY)!.items;
