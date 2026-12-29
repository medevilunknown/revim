// What the names in Kotlin code mean: which definition, which member, and what type a value has. Works on what `ktflow.ts` read, and sees the Java next to it.
import { answered, type ClassFacts, type ClassType, type Member, type Type as JavaType } from "./classes.js";
import { digest } from "./facts.js";
import { isExpr, readKtFile, type KtAlias, type KtArg, type KtBind, type KtClass, type KtDecl, type KtEntry, type KtExpr, type KtFacts, type KtFun, type KtGeneric, type KtMark, type KtParam, type KtProp, type KtStatement, type KtStep, type KtType, type KtWork } from "./ktflow.js";
import { KOTLIN_LIBRARY } from "./ktlibrary.js";

type Maybe = Type | undefined;
type Type =
  | { k: "cls"; c: Cls; a: Maybe[] } | { k: "fn"; p: Maybe[]; r?: Type; on?: Type } | { k: "par"; g: KtGeneric; s: Frame }
  | /** From outside: only its name is known. Without one, nothing is. */ { k: "out"; n: string }
  | { k: "both"; l: Type[] } | /** `null`, or code that never gets there. */ { k: "none" };
type Env = Map<KtGeneric, Maybe>;
type KtNew = KtDecl & { k: "new" };
type Named = KtFun | KtProp | KtParam | KtEntry | KtClass | KtAlias | KtNew;
/** A class, with the scope it is written in. Without `id` it is not a definition of its own: from a library, or inside a function. */
interface Cls { d: KtClass; file: string; space: string; path: string; outer?: Cls; up: Frame; id?: string; /** What stands in front of a member's name. Without it, members count as the class. */ top?: string; own?: Map<string, Found[]>; inner?: Map<string, Cls | KtAlias>; line?: Line; frame?: Frame; still?: Frame; first?: Frame }
interface Line { all: Array<{ c: Cls; a: Maybe[] }>; /** Extends something that is not known. */ open: boolean }
/** One definition that a name can mean. */
interface Found { d: Named; s: Frame; id?: string; /** What an assignment calls instead. */ set?: string; c?: Cls; env?: Env; /** What it was called on. */ self?: Type }
interface Local { r?: Type; id?: string }
interface Frame { up?: Frame; file: string; names?: Map<string, Local>; funs?: Map<string, KtFun[]>; types?: Map<string, Cls | KtAlias>; recv?: Type; label?: string; cls?: Cls; g?: KtGeneric[]; casts?: Map<string, Maybe>; /** What `return` gives back. */ back?: { r?: Type } }
interface Value { r?: Type; cls?: Cls; space?: string }
interface Given { n?: string; x?: KtExpr; r?: Type; /** A function, read once it is known what takes it. */ late?: true; many?: true }
interface Space { names: Map<string, Found[]> }

const MAX_DEPTH = 220, MAX_LINE = 60;
const NONE: Type = { k: "none" }, UNKNOWN: Type = { k: "out", n: "" }, /** `<*>`: as much as the class itself says. */ ANY: Type = { k: "out", n: "*" };
const OPERATORS: Record<string, string> = { "+": "plus", "-": "minus", "*": "times", "/": "div", "%": "rem", "..": "rangeTo", "..<": "rangeUntil", "<": "compareTo", ">": "compareTo", "<=": "compareTo", ">=": "compareTo", "==": "equals", "!=": "equals", in: "contains", "+=": "plus", "-=": "minus", "*=": "times", "/=": "div", "%=": "rem" };
const NUMBERS = new Set("Byte Short Int Long Float Double UInt ULong Number".split(" "));
const JAVA: Record<string, string> = { int: "Int", Integer: "Int", long: "Long", short: "Short", byte: "Byte", float: "Float", double: "Double", char: "Char", Character: "Char", boolean: "Boolean", void: "Unit", Void: "Unit", Object: "Any", "?": "*" };
const FINAL = new Set("Byte Short Int Long Float Double Boolean Char String Unit".split(" "));
const LIBRARY = "\u0001library", FROM_LIBRARY = /^(?:java|javax|kotlin|kotlinx)\./;
const EMPTY: Found[] = [];
const isType = (d: Named): d is KtClass | KtAlias => d.k === "class" || d.k === "alias";
const isParam = (d: Named): d is KtParam => d.k === undefined;

/** Java classes, seen as Kotlin does. */
const views = new WeakMap<ClassFacts, KtFacts>();
function javaType(t: JavaType | undefined, less = 0): KtType | undefined {
  if (!t) return undefined;
  let out: KtType = { n: JAVA[t.n] ?? t.n.replace(/^java\.(?:lang|util)\./, ""), ...(t.a ? { a: t.a.map(item => javaType(item)!) } : {}) };
  for (let at = (t.d ?? 0) - less; at > 0; at -= 1) out = at === (t.d ?? 0) - less && /^[a-z]/.test(t.n) && JAVA[t.n] ? { n: `${JAVA[t.n]}Array` } : { n: "Array", a: [out] };
  return out;
}
function fromJava(facts: ClassFacts): KtFacts {
  let view = views.get(facts);
  if (view) return view;
  view = { language: "kotlin", package: facts.package, imports: facts.imports.map(({ path, star }) => ({ path, ...(star ? { star } : {}) })), decls: [], marks: [], chains: new Map(), shape: facts.shape };
  const made = new Map<string, KtClass>();
  for (const [path, type] of facts.types) {
    const cut = path.lastIndexOf("."), d: KtDecl[] = [], one: KtClass = { k: "class", n: path.slice(cut + 1), form: type.face ? "interface" : "class", java: true, up: type.supers.map(t => ({ t: javaType(t)! })), d, ...(type.params.length ? { g: type.params.map(({ n, t }) => ({ n, ...(t ? { c: [javaType(t)!] } : {}) })) } : {}) };
    for (const [n, list] of type.members) for (const item of list) {
      const t = javaType(item.t);
      if (item.c === -1) { d.push({ k: "prop", n, ...(t ? { t } : {}), var: true, ...(item.hidden ? { w: ["private"] } : {}) }); continue; }
      const p: KtParam[] = Array.from({ length: item.c }, (_, at) => { const many = item.many && at === item.c - 1, own = javaType(item.p?.[at], many ? 1 : 0); return { n: `p${at}`, ...(own ? { t: own } : {}), ...(many ? { many: true } : {}) }; });
      if (n === "new") d.push({ k: "new", n: "constructor", p }); else d.push({ k: "fun", n, p, r: t ?? { n: "*" }, ...(item.bare ? {} : { b: [] }) });
    }
    made.set(path, one);
    if (cut < 0) view.decls.push(one); else made.get(path.slice(0, cut))?.d.push(one);
  }
  views.set(facts, view); return view;
}

/** Kotlin, seen as Java does: `getName`, `Cart.Companion`, `ToolsKt.open`. */
const shown = new WeakMap<KtFacts, ClassFacts>();
const TO_JAVA: Record<string, string> = { Any: "Object", Int: "int", Long: "long", Boolean: "boolean", MutableList: "List", MutableSet: "Set", MutableMap: "Map", MutableCollection: "Collection", "*": "?" };
const toType = (t: KtType | undefined): JavaType | undefined => { if (!t) return undefined; if ("r" in t) return { n: t.on || t.p.length ? "Function" : "Function0", a: [...(t.on ? [t.on] : []), ...t.p, t.r].map(item => toType(item)!) }; if (t.n === "Array") return { ...toType(t.a?.[0]) ?? { n: "Object" }, d: 1 }; return { n: TO_JAVA[t.n] ?? t.n, ...(t.a ? { a: t.a.map(item => toType(item)!) } : {}) }; };
const marked = (d: { m?: KtMark[] }, name: string): KtMark | undefined => d.m?.find(({ t }) => "n" in t && (t.n === name || t.n.endsWith(`.${name}`)));
/** The type of a value that is written without one, where it can be read off: `One()` and `"text"`. */
const seen = (x: KtExpr | undefined): KtType | undefined => x?.k === "lit" && /^[A-Z]/.test(x.n) ? { n: x.n } : x?.k === "post" && x.x.k === "id" && /^\p{Lu}/u.test(x.x.n) && x.s.length === 1 && x.s[0].k === "call" ? { n: x.x.n, ...(x.s[0].g ? { a: x.s[0].g } : {}) } : undefined;
export function toJava(file: string, facts: KtFacts): ClassFacts {
  let view = shown.get(facts);
  if (view) return view;
  view = { package: facts.package, imports: facts.imports.map(({ path, star }) => ({ path, star: Boolean(star), fixed: false })), types: new Map(), chains: new Map(), shape: facts.shape }; shown.set(facts, view);
  const { types } = view, blank = (path: string, own?: string): ClassType => ({ path, params: [], supers: [], members: new Map(), nested: new Set(), ids: { ...(own ? { own } : {}), of: new Map() } });
  const put = (type: ClassType, n: string, part: string, value: Member) => { const list = type.members.get(n); if (list) list.push(value); else type.members.set(n, [value]); type.ids!.of.set(n, part); };
  const add = (type: ClassType, d: KtFun | KtProp | KtParam, part: string) => {
    const w = (d as KtFun).w ?? [], on = (d as KtFun).on ? 1 : 0; if (w.includes("private")) return;
    const other = marked(d, "JvmName")?.a?.[0]?.x, name = other?.k === "lit" && other.v || d.n;
    if (d.k === "fun") { const most = d.p.length + on, least = marked(d, "JvmOverloads") ? on + d.p.filter(one => !one.d).length : most, t = toType(d.r ?? seen(d.x)); for (let c = most; c >= least; c -= 1) put(type, name, part, { c, ...(d.p.at(-1)?.many ? { many: true } : {}), ...(t ? { t } : {}) }); return; }
    const t = toType(d.t ?? (d.k === "prop" ? seen(d.x ?? d.get?.x) : undefined)), value = t ? { t } : {}, big = d.n[0].toUpperCase() + d.n.slice(1), is = /^is\P{Ll}/u.test(d.n);
    if (w.includes("const") || w.includes("lateinit") || marked(d, "JvmField")) put(type, d.n, part, { c: -1, ...value });
    put(type, is ? d.n : `get${big}`, part, { c: on, ...value });
    if (d.k === undefined ? d.own === "var" : d.var) put(type, is ? `set${d.n.slice(2)}` : `set${big}`, part, { c: 1 + on });
  };
  const walk = (d: KtClass, path: string, top: string, second?: string) => {
    const own = second ? `${top}.${second}` : top, type = blank(path, own), part = (n: string) => second ? own : `${top}.${n}`, self: JavaType = { n: d.n }; types.set(path, type);
    type.params = (d.g ?? []).map(({ n, c }) => { const t = toType(c?.[0]); return { n, ...(t ? { t } : {}) }; }); type.supers = d.up.map(({ t }) => toType(t)!); if (d.form === "interface") type.face = true;
    if (d.p) { const most = d.p.length, least = marked(d, "JvmOverloads") ? d.p.filter(one => !one.d).length : most; for (let c = most; c >= least; c -= 1) put(type, "new", own, { c }); type.ids!.of.set("constructor", own); }
    for (const one of d.p ?? []) if (one.own) add(type, one, part(one.n));
    if (d.form === "object") put(type, "INSTANCE", own, { c: -1, t: self });
    if (d.form === "enum") { put(type, "values", own, { c: 0, t: { ...self, d: 1 } }); put(type, "valueOf", own, { c: 1, t: self }); }
    for (const one of d.d) {
      if (one.k === "fun" || one.k === "prop") add(type, one, part(one.n)); else if (one.k === "entry") put(type, one.n, part(one.n), { c: -1, t: self }); else if (one.k === "new") { put(type, "new", own, { c: one.p.length }); type.ids!.of.set("constructor", part("constructor")); }
      else if (one.k === "class") {
        type.nested.add(one.n);
        if (!one.w?.includes("companion")) { walk(one, `${path}.${one.n}`, top, second ?? one.n); continue; }
        walk(one, `${path}.${one.n}`, top, second);
        put(type, one.n, own, { c: -1, t: { n: `${d.n}.${one.n}` } });
        for (const item of one.d) if ((item.k === "fun" || item.k === "prop") && (marked(item, "JvmStatic") || marked(item, "JvmField") || item.w?.includes("const"))) add(type, item, part(item.n));
      }
    }
  };
  const named = facts.marks.find(({ t }) => "n" in t && /(?:^|\.)JvmName$/.test(t.n))?.a?.[0]?.x, base = file.slice(file.lastIndexOf("/") + 1).replace(/\.kt$/, "");
  const whole = blank((named?.k === "lit" ? named.v : undefined) ?? `${base[0]?.toUpperCase()}${base.slice(1)}Kt`);
  for (const d of facts.decls) if (d.k === "class") walk(d, d.n, d.n); else if (d.k === "fun" || d.k === "prop") add(whole, d, d.n);
  if (whole.members.size) types.set(whole.path, whole);
  return view;
}
let library: KtFacts | undefined;

export class KtIndex {
  private readonly files = new Map<string, KtFacts>();
  private readonly spaces = new Map<string, Space>();
  private readonly roots = new Map<string, Frame>();
  private readonly scopes = new Map<string, Map<string, Found[][]>>();
  private readonly classes = new WeakMap<KtClass, Cls>();
  /** What a definition gives back, for as long as this reading of the project lasts. */
  private readonly results = new WeakMap<object, { r?: Type }>();
  private readonly project: string = "";
  private depth = 0;

  constructor(files: Array<[string, KtFacts]>, java: Array<[string, ClassFacts]>) {
    if (!files.length) return;
    const all = [...files, ...java.map(([file, facts]) => [file, fromJava(facts)] as [string, KtFacts])];
    this.project = digest(all.map(([file, { shape }]) => `${file}\0${shape}`).join("\n"));
    library ??= readKtFile(KOTLIN_LIBRARY)!.facts;
    for (const [file, facts] of [[LIBRARY, library] as [string, KtFacts], ...all]) {
      this.files.set(file, facts);
      const root: Frame = { file }, name = file === LIBRARY ? LIBRARY : facts.package, outside = file === LIBRARY; this.roots.set(file, root);
      let space = this.spaces.get(name); if (!space) this.spaces.set(name, space = { names: new Map() });
      for (const d of facts.decls) {
        if (d.k === "init" || d.k === "new") continue;
        const id = `${file}\0${d.n}`; if (d.k === "class") this.make(d, file, root, name, undefined, outside ? undefined : id, `${id}.`);
        const one: Found = { d, s: root, ...(outside ? {} : { id }) }, list = space.names.get(d.n); if (list) list.push(one); else space.names.set(d.n, [one]);
      }
    }
  }
  private make(d: KtClass, file: string, up: Frame, space: string, outer?: Cls, id?: string, top?: string): Cls { let c = this.classes.get(d); if (!c) this.classes.set(d, c = { d, file, space, path: outer ? `${outer.path}.${d.n}` : d.n, up, ...(outer ? { outer } : {}), ...(id === undefined ? {} : { id, ...(top === undefined ? {} : { top }) }) }); return c; }
  private guard<T>(run: () => T): T | undefined { if (this.depth >= MAX_DEPTH) return undefined; this.depth += 1; try { return run(); } finally { this.depth -= 1; } }

  // Scopes

  /** Inside a class, with its `this`. */
  private frame(c: Cls): Frame { return c.frame ??= { up: c.up, file: c.file, cls: c, recv: this.self(c), label: c.d.n, ...(c.d.g ? { g: c.d.g } : {}) }; }
  /** Inside a class, without its `this`: what nested classes see. */
  private still(c: Cls): Frame { return c.still ??= { up: c.outer ? this.still(c.outer) : c.up, file: c.file, cls: c }; }
  /** Where properties get their first value: the parameters of the class are there too. */
  private first(c: Cls): Frame {
    if (c.first) return c.first;
    const names = new Map<string, Local>(), up = this.frame(c), frame: Frame = c.first = { up, file: c.file, names };
    for (const one of c.d.p ?? []) { const r = this.paramType(one, up); names.set(one.n, { ...(r ? { r } : {}), ...(one.own && c.id ? { id: this.memberId(c, one.n)! } : {}) }); }
    return frame;
  }
  private self(c: Cls): Type { const s: Frame = { up: c.up, file: c.file, ...(c.d.g ? { g: c.d.g } : {}) }; return { k: "cls", c, a: (c.d.g ?? []).map(g => ({ k: "par", g, s })) }; }
  private memberId(c: Cls, name: string): string | undefined { return c.id && (c.top ? c.top + name : c.id); }
  private paramType(one: KtParam, s: Frame): Maybe { const r = one.t && this.type(one.t, s); return one.many ? this.lib("Array", [r]) : r; }

  private nested(c: Cls, name: string): Cls | KtAlias | undefined {
    if (!c.inner) {
      c.inner = new Map();
      for (const d of c.d.d) if (d.k === "alias") c.inner.set(d.n, d); else if (d.k === "class") {
        const companion = d.w?.includes("companion"), top = c.top;
        const id = companion ? c.id : top ? top + d.n : c.id;
        c.inner.set(d.n, this.make(d, c.file, d.w?.includes("inner") ? this.frame(c) : this.still(c), c.space, c, id, companion ? top : undefined));
      }
    }
    return c.inner.get(name);
  }
  private companion(c: Cls): Cls | undefined { const d = c.d.d.find(item => item.k === "class" && item.w?.includes("companion")); return d && this.nested(c, d.n) as Cls; }

  /** Everything a class extends, nearest first, with what stands for its type parameters. */
  private line(c: Cls): Line {
    if (c.line) return c.line;
    const line: Line = c.line = { all: [{ c, a: (this.self(c) as Type & { k: "cls" }).a }], open: false }, seen = new Set([c]), s = this.frame(c);
    for (const { t } of c.d.up) {
      const r = this.type(t, { up: c.outer ? this.still(c.outer) : c.up, file: c.file, ...(c.d.g ? { g: c.d.g } : {}) }) ?? this.type(t, s);
      if (r?.k !== "cls") { line.open = true; continue; }
      const above = this.line(r.c), env = this.envOf(r.c.d.g, r.a); if (above.open) line.open = true;
      for (const one of above.all) if (!seen.has(one.c) && line.all.length < MAX_LINE) { seen.add(one.c); line.all.push({ c: one.c, a: one.a.map(item => this.swap(item, env)) }); }
    }
    if (c.d.form === "enum") { const base = this.lib("Enum", [this.self(c)]); if (base?.k === "cls") line.all.push({ c: base.c, a: base.a }); }
    return line;
  }
  private envOf(g: KtGeneric[] | undefined, a: Maybe[]): Env { return new Map((g ?? []).map((one, at) => [one, a[at]])); }
  private swap(r: Maybe, env: Env | undefined): Maybe {
    if (!r || !env?.size) return r;
    switch (r.k) {
      case "par": return env.has(r.g) ? env.get(r.g) : r;
      case "cls": return r.a.length ? { k: "cls", c: r.c, a: r.a.map(item => this.guard(() => this.swap(item, env))) } : r;
      case "fn": { const back = this.guard(() => this.swap(r.r, env)), on = this.guard(() => this.swap(r.on, env)); return { k: "fn", p: r.p.map(item => this.guard(() => this.swap(item, env))), ...(back ? { r: back } : {}), ...(on ? { on } : {}) }; }
      case "both": return this.join2(r.l.flatMap(item => this.swap(item, env) ?? []));
      default: return r;
    }
  }
  private join2(l: Type[]): Maybe { return l.length > 1 ? { k: "both", l } : l[0]; }

  private lib(name: string, a: Maybe[] = []): Maybe { const d = this.spaces.get(LIBRARY)?.names.get(name)?.find(item => item.d.k === "class")?.d as KtClass | undefined, c = d && this.classes.get(d); return c && { k: "cls", c, a }; }
  private near(list: Found[], file: string): Found[] {
    if (list.length < 2) return list;
    const own = list.filter(item => item.s.file === file || !item.d || isParam(item.d) || !(item.d as KtFun).w?.includes("private"));
    const near = (other: string) => { if (other === file) return Infinity; let same = 0; while (same < file.length && file[same] === other[same]) same += 1; return file.lastIndexOf("/", same - 1); };
    return own.length < 2 ? own : own.map(item => ({ item, at: near(item.s.file) })).sort((a, b) => b.at - a.at).map(({ item }) => item);
  }
  /** What a path such as `shop.Cart.of` means. */
  private path(path: string, file: string): Found[] | undefined {
    for (let cut = path.lastIndexOf("."); ; cut = path.lastIndexOf(".", cut - 1)) {
      const space = this.spaces.get(cut < 0 ? "" : path.slice(0, cut)), names = path.slice(cut + 1).split("."), list = space?.names.get(names[0]);
      if (list) {
        if (names.length === 1) return this.near(list, file);
        let c = this.classOf(this.near(list, file).find(item => item.d.k === "class"));
        for (const name of names.slice(1, -1)) { const inner = c && this.nested(c, name); c = inner && "d" in inner ? inner : undefined; }
        const found = c && this.fixed(c, names.at(-1)!); if (found?.length) return found;
      }
      if (cut < 0) return undefined;
    }
  }
  private classOf(found: Found | undefined): Cls | undefined { return found?.d.k === "class" ? this.classes.get(found.d) : undefined; }
  /** What a file sees under a name, the nearest scope first. */
  private outer(file: string, name: string): Found[][] {
    let known = this.scopes.get(file); if (!known) this.scopes.set(file, known = new Map());
    const before = known.get(name); if (before) return before;
    const facts = this.files.get(file)!, levels: Found[][] = [], own = this.spaces.get(LIBRARY)!.names; known.set(name, levels);
    const named: Found[] = []; let outside = false;
    for (const one of facts.imports) if (!one.star && (one.as ?? one.path.slice(one.path.lastIndexOf(".") + 1)) === name) { const found = this.path(one.path, file) ?? (FROM_LIBRARY.test(one.path) ? own.get(one.path.slice(one.path.lastIndexOf(".") + 1)) : undefined); if (found) named.push(...found); else outside = true; }
    if (named.length) levels.push(named);
    if (outside) return levels; // Something from outside with this name comes before everything below.
    if (file !== LIBRARY) { const list = this.spaces.get(facts.package)?.names.get(name); if (list) levels.push(this.near(list, file)); }
    const stars = facts.imports.flatMap(one => { if (!one.star) return []; const list = this.spaces.get(one.path)?.names.get(name); if (list) return this.near(list, file); const c = this.classOf(this.path(one.path, file)?.find(item => item.d.k === "class")); return c ? this.fixed(c, name) : []; });
    if (stars.length) levels.push(stars);
    const last = own.get(name); if (last) levels.push(last);
    return levels;
  }

  // Types

  private classifier(name: string, s: Frame): Cls | Found | (Type & { k: "par" }) | undefined {
    for (let at: Frame | undefined = s; at; at = at.up) {
      const g = at.g?.find(item => item.n === name); if (g) return { k: "par", g, s: at };
      const own = at.types?.get(name) ?? (at.cls && this.within(at.cls, name));
      if (own) return "d" in own ? own : { d: own, s: at };
      if (!at.up) for (const level of this.outer(at.file, name)) { const found = level.find(item => isType(item.d)); if (found) return this.classOf(found) ?? found; }
    }
    return undefined;
  }
  /** A class inside a class, or inside one that it extends. */
  private within(c: Cls, name: string): Cls | KtAlias | undefined {
    const companion = this.companion(c), own = this.nested(c, name) ?? (companion && this.nested(companion, name)); if (own || !c.d.up.length || !c.line) return own;
    for (const { c: above } of c.line.all) { const found = this.nested(above, name); if (found) return found; }
    return undefined;
  }
  private type(t: KtType, s: Frame): Maybe {
    return this.guard((): Maybe => {
      if ("r" in t) { const r = this.type(t.r, s), on = t.on && this.type(t.on, s); return { k: "fn", p: t.p.map(item => this.type(item, s)), ...(r ? { r } : {}), ...(on ? { on } : {}) }; }
      if (t.n === "*") return undefined;
      const names = t.n.split("."), a = (t.a ?? []).map(item => "n" in item && item.n === "*" ? ANY : this.type(item, s));
      let found = this.classifier(names[0], s), at = 1;
      if (!found && names.length > 1) for (at = 2; at <= names.length && !found; at += 1) { const one = this.path(names.slice(0, at).join("."), s.file)?.find(item => isType(item.d)); found = this.classOf(one) ?? one; if (found) break; }
      if (!found) return FROM_LIBRARY.test(t.n) && this.lib(names.at(-1)!, a) || { k: "out", n: this.outside(t.n, s.file) };
      if ("g" in found && "k" in found) return found;
      for (at; at < names.length; at += 1) { if (!("path" in found)) return undefined; const next = this.within(found, names[at]); if (!next) return undefined; found = "d" in next ? next : { d: next, s: this.still(found) }; }
      if ("path" in found) return this.instance(found, a);
      const d = (found as Found).d as KtAlias, own = (found as Found).s;
      return this.swap(this.type(d.t, { up: own, file: own.file, ...(d.g ? { g: d.g } : {}) }), this.envOf(d.g, a));
    });
  }
  /** The full name of something from outside, as the file imports it. */
  private outside(name: string, file: string): string { const [first] = name.split("."), one = this.files.get(file)!.imports.find(item => !item.star && (item.as ?? item.path.slice(item.path.lastIndexOf(".") + 1)) === first); return one ? one.path + name.slice(first.length) : name; }
  private instance(c: Cls, a: Maybe[] = []): Type { const own = c.space === LIBRARY && c.d.n === "Nothing"; return own ? NONE : { k: "cls", c, a: (c.d.g ?? []).map((g, at) => a[at] === ANY ? g.c ? { k: "par", g, s: this.frame(c) } : undefined : a[at]) }; }
  private bounds(r: Type & { k: "par" }): Type[] { return (r.g.c ?? []).flatMap(t => this.type(t, r.s) ?? []); }
  private same(a: Cls, b: Cls): boolean { return a === b || a.path === b.path && a.space === b.space && a.path !== "" && a.id !== undefined && b.id !== undefined; }
  /** A type seen as one that it extends. */
  private as(r: Maybe, c: Cls): (Type & { k: "cls" }) | undefined {
    if (!r) return undefined;
    if (r.k === "both") { for (const one of r.l) { const found = this.as(one, c); if (found) return found; } return undefined; }
    if (r.k === "par") return this.guard(() => { for (const one of this.bounds(r)) { const found = this.as(one, c); if (found) return found; } return undefined; });
    if (r.k !== "cls") return undefined;
    if (this.same(r.c, c)) return r;
    const above = this.line(r.c).all.find(item => this.same(item.c, c));
    if (!above) return undefined;
    const env = this.envOf(r.c.d.g, r.a);
    return { k: "cls", c: above.c, a: above.a.map(item => this.swap(item, env)) };
  }
  /** Whether a value can stand where a type is asked for. Undefined when that is not known. */
  private fits(r: Maybe, wanted: Maybe): boolean | undefined {
    return this.guard((): boolean | undefined => {
      if (!r || !wanted) return undefined;
      if (r.k === "none") return true;
      if (wanted.k === "none") return false;
      if (wanted.k === "par") { let all: boolean | undefined = true; for (const one of this.bounds(wanted)) { const fits = this.fits(r, one); if (fits === false) return false; if (!fits) all = undefined; } return all; }
      if (wanted.k === "both") return wanted.l.some(one => this.fits(r, one) !== false);
      if (wanted.k === "cls" && wanted.c.space === LIBRARY && wanted.c.d.n === "Any") return true;
      if (r.k === "out" || wanted.k === "out") {
        if (r.k === "out" && wanted.k === "out") return r.n !== "" && (r.n === wanted.n || r.n.endsWith(`.${wanted.n}`) || wanted.n.endsWith(`.${r.n}`)) || undefined;
        if (r.k === "out" && r.n) return wanted.k === "cls" && (wanted.c.space !== LIBRARY || FINAL.has(wanted.c.d.n)) || wanted.k === "fn" ? false : undefined;
        if (r.k === "out") return undefined;
        return r.k === "cls" && !this.line(r.c).open && (r.c.space !== LIBRARY || FINAL.has(r.c.d.n)) ? false : undefined;
      }
      if (r.k === "both") { const all = r.l.map(one => this.fits(one, wanted)); return all.includes(true) ? true : all.includes(undefined) ? undefined : false; }
      if (r.k === "par") { const all = this.bounds(r).map(one => this.fits(one, wanted)); return all.includes(true) ? true : all.includes(undefined) || (r.g.c?.length ?? 0) > all.length ? undefined : false; }
      if (wanted.k === "fn") return r.k === "fn" ? r.p.length + (r.on ? 1 : 0) === wanted.p.length + (wanted.on ? 1 : 0) || undefined : this.line(r.c).open || r.c.d.up.some(item => "r" in item.t) ? undefined : false;
      if (r.k === "fn") return this.single(wanted) ? true : wanted.c.space === LIBRARY || wanted.c.d.form !== "interface" ? false : undefined;
      if (this.as(r, wanted.c)) return true;
      if (r.c.space === LIBRARY && wanted.c.space === LIBRARY && NUMBERS.has(r.c.d.n) && NUMBERS.has(wanted.c.d.n)) return r.c.d.n === "Int" || undefined;
      return this.line(r.c).open ? undefined : false;
    });
  }
  /** The one function of an interface, for a function that is handed over in its place. */
  private single(r: Maybe): (Type & { k: "fn" }) | undefined {
    if (r?.k === "fn") return r;
    if (r?.k !== "cls" || r.c.d.form !== "interface") return undefined;
    let one: KtFun | undefined, from: { c: Cls; a: Maybe[] } | undefined;
    for (const item of this.line(r.c).all) for (const d of item.c.d.d) if (d.k === "fun" && !d.x && !d.b) { if (one && one.n !== d.n) return undefined; if (!one) { one = d; from = item; } }
    if (!one || !from) return undefined;
    const s = this.typing(one, this.frame(from.c)), env = this.envOf(r.c.d.g, r.a), own = this.envOf(from.c.d.g, from.a.map(item => this.swap(item, env)));
    const back = one.r && this.swap(this.type(one.r, s), own);
    return { k: "fn", p: one.p.map(item => this.swap(item.t && this.type(item.t, s), own)), ...(back ? { r: back } : {}) };
  }
  private common(list: Maybe[]): Maybe {
    const known = list.filter((r): r is Type => Boolean(r) && r!.k !== "none");
    if (!known.length) return list.length && list.every(r => r?.k === "none") ? NONE : undefined;
    return known.reduce<Maybe>((a, b) => {
      if (!a || a === b) return a;
      if (this.fits(b, a) === true) return a; if (this.fits(a, b) === true) return b;
      if (a.k !== "cls" || b.k !== "cls") return a;
      const env = this.envOf(a.c.d.g, a.a), above = this.line(a.c).all.find(item => item.c.d.n !== "Comparable" && item.c.d.n !== "Enum" && this.as(b, item.c));
      return above ? { k: "cls", c: above.c, a: above.a.map(item => this.swap(item, env)) } : undefined;
    }, known[0]);
  }

  // Members

  private own(c: Cls): Map<string, Found[]> {
    if (c.own) return c.own;
    const own = c.own = new Map<string, Found[]>(), s = this.frame(c);
    const put = (n: string, d: Named, part = n, set?: string) => { const id = this.memberId(c, part), after = set && this.memberId(c, set), one: Found = { d, s, c, ...(id ? { id } : {}), ...(after ? { set: after } : {}) }, list = own.get(n); if (list) list.push(one); else own.set(n, [one]); };
    for (const d of c.d.p ?? []) if (d.own) put(d.n, d);
    for (const d of c.d.d) if (d.k === "fun" || d.k === "prop") put(d.n, d);
    // `item.name` in Kotlin stands for `getName` in Java.
    if (c.d.java) for (const d of c.d.d) if (d.k === "fun" && !d.p.length) {
      const [, form, rest] = /^(get|is)(\p{Lu}.*)$/u.exec(d.n) ?? []; if (!rest) continue;
      const n = form === "is" ? d.n : /^\p{Lu}+$/u.test(rest) ? rest.toLowerCase() : rest.replace(/^\p{Lu}+(?=\p{Lu}\p{Ll})|^\p{Lu}/u, found => found.toLowerCase());
      const set = c.d.d.some(item => item.k === "fun" && item.n === `set${rest}` && item.p.length === 1) ? `set${rest}` : undefined;
      const field = own.get(n); if (!field?.some(item => item.d.k === "prop" && !item.d.w?.includes("private"))) { if (field) own.set(n, field.filter(item => item.d.k !== "prop")); put(n, { k: "prop", n, ...(d.r ? { t: d.r } : {}) } as KtProp, d.n, set); }
    }
    return own;
  }
  /** What a name means on a value: its class first, then what that extends. */
  private members(r: Maybe, name: string): Found[] {
    if (!r) return EMPTY;
    if (r.k === "both") return r.l.flatMap(one => this.members(one, name));
    if (r.k === "par") { const l = this.bounds(r); return this.guard(() => l.length ? l.flatMap(one => this.members(one, name)) : this.members(this.lib("Any"), name)) ?? EMPTY; }
    if (r.k !== "cls") return EMPTY;
    const out: Found[] = [], env = this.envOf(r.c.d.g, r.a);
    for (const { c, a } of this.line(r.c).all) { const list = this.own(c).get(name); if (list) { const own = c.d.g ? this.envOf(c.d.g, a.map(item => this.swap(item, env))) : undefined; for (const one of list) out.push(own ? { ...one, env: own } : one); } }
    if (!out.length) { const any = this.spaces.get(LIBRARY)!.names.get("Any")![0], list = this.own(this.classOf(any)!).get(name); if (list) return list; }
    return out;
  }
  /** What a name means on the class itself: `Kind.SMALL`, `Cart.of`, `Cart.Row`. */
  private fixed(c: Cls, name: string): Found[] {
    const out: Found[] = [];
    for (const { c: one } of this.line(c).all) {
      if (one.d.form === "enum") {
        for (const d of one.d.d) if (d.k === "entry" && d.n === name) { const id = this.memberId(one, name); out.push({ d, s: this.still(one), c: one, ...(id ? { id } : {}) }); }
        const self = { n: one.d.n } as KtType, id = one.id ? { id: one.id } : {}, s = one.up;
        if (name === "entries") out.push({ d: { k: "prop", n: name, t: { n: "List", a: [self] } }, s, ...id }); else if (name === "values") out.push({ d: { k: "fun", n: name, p: [], r: { n: "Array", a: [self] } }, s, ...id }); else if (name === "valueOf") out.push({ d: { k: "fun", n: name, p: [{ n: "value" }], r: self }, s, ...id });
      }
      const inner = this.nested(one, name); if (inner) out.push("d" in inner ? { d: inner.d, s: this.still(one), ...(inner.id ? { id: inner.id } : {}) } : { d: inner, s: this.still(one), ...(one.id ? { id: this.memberId(one, name)! } : {}) });
      if (one.d.java) { const list = this.own(one).get(name); if (list) out.push(...list); }
      else if (one === c && one.d.form === "object") out.push(...this.members(this.self(one), name).filter(item => item.d.k !== "class"));
      const companion = this.companion(one), held = !inner && companion && this.nested(companion, name); if (held && "d" in held) out.push({ d: held.d, s: this.still(companion), ...(held.id ? { id: held.id } : {}) }); if (companion) out.push(...this.members(this.self(companion), name).filter(item => item.c?.space !== LIBRARY));
    }
    return out;
  }
  /** The scope in which the types of a definition are written. */
  private typing(d: Named, s: Frame): Frame { const g = (d as KtFun).g; return g ? { up: s, file: s.file, g } : s; }

  /** What a definition is, or what it gives back when it is called. */
  private result(found: Found): Maybe {
    const { d, s } = found; let kept = this.results.get(d);
    if (!kept) {
      this.results.set(d, kept = {}); // One that is made from itself ends here.
      const { depth } = this, r = this.guard(() => this.made(d, s, found.c)); this.depth = depth;
      if (r) kept.r = r;
    }
    return this.swap(kept.r, found.env);
  }
  private made(d: Named, s: Frame, c?: Cls): Maybe {
    if (isParam(d)) return this.paramType(d, s);
    switch (d.k) {
      case "fun": return d.r ? this.type(d.r, this.typing(d, s)) : d.x ? this.eval(d.x, this.inside(d, s)).r : this.lib("Unit");
      case "prop": {
        const own = this.typing(d, s); if (d.t) return this.type(d.t, own);
        if (d.x) return this.eval(d.x, c ? this.first(c) : s).r;
        if (d.by) return this.delegate(d, this.eval(d.by, c ? this.first(c) : s).r, s);
        const on = d.on && this.type(d.on, own);
        return d.get?.x && this.eval(d.get.x, { up: own, file: s.file, ...(on ? { recv: on } : {}), label: d.n }).r;
      }
      case "entry": return c && this.self(c);
      case "class": { const own = this.classes.get(d); return own && this.object(own); }
      default: return undefined;
    }
  }
  private object(c: Cls): Maybe { if (c.d.form === "object") return this.self(c); const companion = this.companion(c); return companion && this.self(companion); }
  /** The scope of a function: its parameters, and what it extends as `this`. */
  private inside(d: KtFun | KtNew, s: Frame): Frame {
    const own = this.typing(d, s), names = new Map<string, Local>(), on = d.k === "fun" && d.on ? this.type(d.on, own) : undefined;
    for (const one of d.p) { const r = this.paramType(one, own); names.set(one.n, r ? { r } : {}); }
    const back = d.k === "fun" ? d.r ? this.type(d.r, own) : undefined : undefined;
    return { up: own, file: s.file, names, back: back ? { r: back } : {}, ...(on ? { recv: on } : {}), ...(d.k === "fun" && d.n ? { label: d.n } : {}) };
  }

  // What a name means

  private use(found: { id?: string } | undefined, into?: Set<string>): void { if (into && found?.id) into.add(found.id); }
  /** An extension, when it extends this value. */
  private extending(found: Found, r: Maybe, sure: boolean): Found | undefined {
    const d = found.d as KtFun; if (!d.on || !r || r === UNKNOWN && !found.id) return undefined;
    const on = this.swap(this.type(d.on, this.typing(d, found.s)), found.env), fits = this.fits(r, on);
    return fits || fits === undefined && !sure ? { ...found, self: r } : undefined;
  }
  /** Goes through everything a name can mean, the nearest first, until something is taken. */
  private find<T>(name: string, s: Frame, on: Maybe, sure: boolean, take: (list: Found[], local?: Local) => T | undefined): T | undefined {
    // Private is for the class itself and what is nested in it; a class sees into its companion too.
    const visible = (item: Found): boolean => {
      const c = item.c; if (!c || !(item.d as KtFun).w?.includes("private")) return true;
      for (let at: Frame | undefined = s; at; at = at.up) if (at.cls && (at.cls === c || this.companion(at.cls) === c)) return true;
      return false;
    };
    const receivers: Type[] = on ? [on] : [];
    if (on) { const taken = take(this.members(on, name).filter(item => !(item.d as KtFun).on && visible(item))); if (taken) return taken; }
    // What was checked about `this` belongs to the nearest one around the check.
    const checked: Type[] = [], known = new Map<Frame, Type>();
    for (let at: Frame | undefined = s; at; at = at.up) { const own = at.casts?.get("this"); if (own) checked.push(own); if (at.recv) { const r = checked.length ? this.join2([...checked, at.recv])! : at.recv; known.set(at, r); if (!on) receivers.push(r); checked.length = 0; } }
    const extended = (item: Found): Found[] => { if (!(item.d as KtFun).on) return on ? [] : [item]; for (const r of receivers) { const found = this.extending(item, r, sure); if (found) return [found]; } return []; };
    for (let at: Frame | undefined = s; at; at = at.up) {
      if (!on) { const local = at.names?.get(name); if (local) { const taken = take(EMPTY, local); if (taken) return taken; } }
      const funs = at.funs?.get(name); if (funs) { const here = at, taken = take(funs.flatMap(d => extended({ d, s: here }))); if (taken) return taken; }
      if (at.recv) { const list = this.members(known.get(at), name).filter(visible); if (list.length) { const taken = take(on ? list.flatMap(extended) : [...list.filter(item => !(item.d as KtFun).on), ...list.filter(item => (item.d as KtFun).on).flatMap(extended)]); if (taken) return taken; } }
      if (at.types) { const own = at.types.get(name); if (own && !on) { const taken = take([{ d: "d" in own ? own.d : own, s: at }]); if (taken) return taken; } }
      if (at.cls) { const list = this.fixed(at.cls, name); if (list.length) { const taken = take(list.flatMap(extended)); if (taken) return taken; } }
      if (!at.up) {
        const all = this.outer(at.file, name).map(level => this.actual(level, s.file).flatMap(extended));
        for (const list of on?.k === "out" && !sure ? [all.flat()] : all) if (list.length) { const taken = take(list); if (taken) return taken; }
      }
    }
    return undefined;
  }
  /** `name<A>()` can only mean something with one type parameter. */
  private asks(found: Found, g: KtType[] | undefined): boolean { return !g || ((found.d.k === "new" ? found.c?.d.g : (found.d as KtFun).g)?.length ?? 0) === g.length || found.c?.d.form === "interface"; }
  /** Of `expect` and its one `actual`, the one that has the code. */
  private actual(list: Found[], file: string): Found[] {
    if (list.length < 2 || !list.some(item => (item.d as KtFun).w?.includes("expect"))) return list;
    const has = (item: Found, word: string) => (item.d as KtFun).w?.includes(word), files = new Set(list.filter(item => has(item, "actual")).map(item => item.s.file));
    return files.size === 1 || files.has(file) ? list.filter(item => !has(item, "expect")) : list.filter(item => !has(item, "actual"));
  }
  private parameters(found: Found): KtParam[] { const { d } = found; return d.k === "class" ? d.p ?? [] : (d as KtFun).p; }
  /** Which argument goes to which parameter. Undefined when they do not go together. */
  private match(found: Found, args: Given[], last: boolean, sure: boolean): Array<KtParam> | undefined {
    const p = this.parameters(found), to: KtParam[] = []; let next = 0;
    if (!p) return undefined;
    const taken = new Set<KtParam>();
    for (const [at, arg] of args.entries()) {
      let one: KtParam | undefined;
      if (arg.n !== undefined) { one = p.find(item => item.n === arg.n); if (one) next = p.indexOf(one) + (one.many ? 0 : 1); }
      else if (last && at === args.length - 1) one = p.at(-1);
      else { one = p[next]; if (one && !one.many) next += 1; }
      if (!one || taken.has(one) && !one.many) return undefined;
      taken.add(one); to.push(one);
    }
    if (p.some(item => !taken.has(item) && !item.d && !item.many) && !(found.d as KtFun).w?.includes("override")) return undefined; // What is overridden can have the default values.
    const s = this.typing(found.d, found.s);
    if (sure || args.some(arg => arg.late)) for (const [at, arg] of args.entries()) {
      const one = to[at]; if (!one.t) continue;
      const wanted = this.swap(this.type(one.t, s), found.env);
      if (arg.late) {
        if (!wanted || wanted.k === "par" || wanted.k === "cls" && wanted.c.d.n === "Any") continue;
        const fn = this.single(wanted); if (!fn) { if (wanted.k === "cls" && (wanted.c.space !== LIBRARY && wanted.c.d.form === "interface" && this.line(wanted.c).open)) continue; return undefined; }
        const x = arg.x!; if (x.k === "lam" && (x.p ? x.p.length !== fn.p.length && x.p.length !== fn.p.length + (fn.on ? 1 : 0) : fn.p.length > 1)) return undefined;
        if (x.k === "fun" && x.f.p.length !== fn.p.length + (fn.on && !x.f.on ? 1 : 0)) return undefined;
      } else if (sure && this.fits(arg.r, wanted) === false && !(arg.many || one.many && arg.n !== undefined)) return undefined;
    }
    return to;
  }
  /** Of several that go, the one that asks for the most. */
  private best<T extends { found: Found; to: KtParam[] }>(list: T[]): T {
    const typeOf = ({ found, to }: T, at: number): Maybe => { const s = this.typing(found.d, found.s), t = at < 0 ? (found.d as KtFun).on : to[at].t; return t && this.swap(this.type(t, s), found.env); };
    return list.reduce((best, next) => {
      if (next.to.length !== best.to.length) return best;
      let more = false;
      for (let at = -1; at < best.to.length; at += 1) { const a = typeOf(next, at), b = typeOf(best, at); if (!a || !b) continue; const up = this.fits(a, b), down = this.fits(b, a); if (up === true && down !== true || b.k === "par" && a.k !== "par") more = true; else if (down === true && up !== true || a.k === "par" && b.k !== "par") return best; else if (up === false) return best; }
      return more ? next : best;
    });
  }
  /** The ways to make a class. */
  private makers(found: Found, s: Frame): Found[] {
    let c: Cls | undefined, env: Env | undefined, alias: Found | undefined;
    if (found.d.k === "alias") { alias = found; const r = this.type(found.d.t, { up: found.s, file: found.s.file, ...(found.d.g ? { g: found.d.g } : {}) }); if (r?.k !== "cls") return []; c = r.c; if (r.a.some(Boolean)) env = this.envOf(c.d.g, r.a); }
    else c = this.classOf(found);
    if (!c) return [];
    if (c.d.form === "interface") { const fn = this.single(this.self(c)); return fn ? [{ d: { k: "fun", n: c.d.n, p: [{ n: "function", t: { n: "*" } }] }, s: this.frame(c), c, ...(alias ? { id: alias.id! } : c.id ? { id: c.id } : {}) }] : []; }
    let within = false; for (let at: Frame | undefined = s; at; at = at.up) if (at.cls === c) within = true;
    const own = c, news = c.d.d.filter((item): item is KtNew => item.k === "new" && (within || !item.w?.includes("private"))), base = { s: this.frame(c), c, ...(env ? { env } : {}), ...(alias ? { id: alias.id! } : c.id ? { id: c.id } : {}) };
    return [...((c.d.p || !c.d.d.some(item => item.k === "new")) && (within || !c.d.shut) ? [{ ...base, d: own.d }] : []), ...news.map(d => ({ ...base, d }))];
  }
  /** Learns what the type parameters of a function stand for. */
  private learn(wanted: Maybe, r: Maybe, vars: Set<KtGeneric>, env: Env): void {
    this.guard(() => {
      if (!wanted || !r) return;
      if (wanted.k === "par") { if (!vars.has(wanted.g)) return; const before = env.get(wanted.g); if (!before || before.k === "none" || r.k !== "none" && this.fits(before, r) === true && this.fits(r, before) !== true) env.set(wanted.g, r); return; }
      if (wanted.k === "cls") { const seen = this.as(r, wanted.c); if (seen) wanted.a.forEach((item, at) => this.learn(item, seen.a[at], vars, env)); return; }
      if (wanted.k === "fn" && r.k === "fn") { const own = [...(wanted.on ? [wanted.on] : []), ...wanted.p], given = [...(r.on ? [r.on] : []), ...r.p]; own.forEach((item, at) => this.learn(item, given[at], vars, env)); this.learn(wanted.r, r.r, vars, env); }
    });
  }

  /** Calls something that was chosen, reads the functions handed to it, and gives back what comes out. */
  private apply(found: Found, to: KtParam[], args: Given[], g: KtType[] | undefined, s: Frame, want: Maybe, into?: Set<string>): Maybe {
    const { d } = found, own = this.typing(d, found.s), single = d.k === "fun" && found.c && d.n === found.c.d.n && d.p[0]?.n === "function" && d.p.length === 1, list = d.k === "class" ? d.g : d.k === "new" || single ? found.c?.d.g : (d as KtFun).g, env: Env = new Map(found.env), vars = new Set(list ?? []);
    this.use(found, into);
    if (d.k === "new" && into && found.c?.top && found.id === found.c.id) into.add(`${found.c.top}constructor`);
    for (const one of vars) if (!env.get(one)) env.delete(one);
    if (g) (list ?? []).forEach((one, at) => { if (g[at]) env.set(one, this.type(g[at], s)); });
    const wanted = (at: number): Maybe => single ? this.single(this.self(found.c!)) : to[at]?.t && this.type(to[at].t!, own);
    if ((d as KtFun).on && found.self) this.learn(this.type((d as KtFun).on!, own), found.self, vars, env);
    args.forEach((arg, at) => { if (arg.n !== undefined && into && to[at]?.own && found.c) this.use({ id: this.memberId(found.c, to[at].n) }, into); if (!arg.late) { const one = wanted(at); this.learn(arg.many ? this.lib("Array", [one]) : one, arg.r, vars, env); } });
    const back = d.k === "class" || d.k === "new" ? this.self(found.c!) : single ? this.self(found.c!) : this.result({ d, s: found.s, ...(found.c ? { c: found.c } : {}) });
    if (want && back) { const more: Env = new Map(); this.learn(back, want, vars, more); for (const [one, r] of more) if (!env.get(one) && r) env.set(one, r); }
    args.forEach((arg, at) => { if (!arg.late) return; const one = wanted(at), fn = this.single(one), r = this.handed(arg.x!, this.swap(fn, env) as Maybe, s, d.n || undefined, into); if (r && fn) this.learn(fn, r, vars, env); });
    for (const one of vars) if (!env.has(one)) env.set(one, undefined);
    return this.swap(back, env);
  }
  /** Reads a function that is handed over, knowing what will be given to it. */
  private handed(x: KtExpr, want: Maybe, s: Frame, label: string | undefined, into?: Set<string>): Maybe {
    if (x.k === "lam") return this.lambda(x, want, s, label, into);
    if (x.k === "fun") return this.unnamed(x.f, want, s, into);
    return this.eval(x, s, into, want).r;
  }
  private lambda(x: KtExpr & { k: "lam" }, want: Maybe, s: Frame, label: string | undefined, into?: Set<string>): Type {
    const fn = this.single(want), names = new Map<string, Local>(), frame: Frame = { up: s, file: s.file, names, casts: new Map(), ...(x.l ?? label ? { label: x.l ?? label! } : {}) };
    // With a parameter more than expected, the first one is what would be `this`.
    const shift = fn?.on && x.p && x.p.length === fn.p.length + 1, p = shift ? [fn!.on, ...fn!.p] : fn?.p ?? [];
    if (fn?.on && !shift) frame.recv = fn.on;
    if (x.p) x.p.forEach(({ b, apart }, at) => this.bind(b, apart, p[at], frame, into));
    else if (!fn || fn.p.length === 1) names.set("it", p[0] ? { r: p[0] } : {});
    const r = this.statements(x.b, frame, into, fn?.r);
    return { k: "fn", p: x.p ? x.p.map(({ b }, at) => shift && !at ? undefined : (b[0]?.n ? names.get(b[0].n)?.r : undefined) ?? p[at]).slice(shift ? 1 : 0) : p, ...(r ? { r } : {}), ...(fn?.on ? { on: fn.on } : {}) };
  }
  private unnamed(f: KtFun, want: Maybe, s: Frame, into?: Set<string>): Type {
    const fn = this.single(want), frame = this.inside(f, s), p = [...(fn?.on && !f.on ? [fn.on] : []), ...(fn?.p ?? [])];
    f.p.forEach((one, at) => { if (!one.t && p[at]) frame.names!.set(one.n, { r: p[at]! }); });
    this.signature(f, s, into);
    const r = f.x ? this.eval(f.x, frame, into, frame.back?.r).r : this.lib("Unit"); if (f.b) this.statements(f.b, frame, into);
    const back = frame.back?.r ?? r;
    return { k: "fn", p: f.p.map(one => frame.names!.get(one.n)?.r), ...(back ? { r: back } : {}), ...(frame.recv ? { on: frame.recv } : {}) };
  }
  private bind(b: KtBind[], apart: boolean | undefined, r: Maybe, frame: Frame, into?: Set<string>): void {
    b.forEach(({ n, t }, at) => {
      if (t && into) this.mention(t, frame, into);
      const own = t ? this.type(t, frame) : apart ? n === "_" ? undefined : this.component(r, at + 1, frame, into) : r;
      frame.casts?.delete(n); if (n !== "_") frame.names!.set(n, own ? { r: own } : {});
    });
  }
  private component(r: Maybe, n: number, s: Frame, into?: Set<string>): Maybe {
    for (const one of r?.k === "both" ? r.l : r ? [r] : []) if (one.k === "cls" && one.c.d.w?.includes("data")) { const p = one.c.d.p?.[n - 1]; if (!p) return undefined; if (into) this.use({ id: this.memberId(one.c, p.n) }, into); return this.swap(this.paramType(p, this.frame(one.c)), this.envOf(one.c.d.g, one.a)); }
    return r && this.call(`component${n}`, [], false, s, r, undefined, undefined, into)?.r;
  }
  private delegate(d: KtProp, r: Maybe, s: Frame, into?: Set<string>): Maybe {
    if (!r) return undefined;
    const any: Given = {}, held = this.call("provideDelegate", [any, any], false, s, r, undefined, undefined, into, true)?.r ?? r, found = this.call("getValue", [any, any], false, s, held, undefined, undefined, into)?.r;
    if (d.var) this.call("setValue", [any, any, any], false, s, held, undefined, undefined, into);
    return found;
  }

  private args(a: KtArg[], s: Frame, into?: Set<string>): Given[] { return a.map(({ n, x, many }) => { const late = x.k === "lam" || x.k === "fun" || x.k === "ref" || x.k === "post" && x.s.at(-1)!.k === "ref" && (x.s.at(-1) as { n: string }).n !== "class", r = late ? undefined : this.eval(x, s, into).r; return { ...(n === undefined ? {} : { n }), x, ...(r ? { r } : {}), ...(late ? { late: true } : {}), ...(many ? { many: true } : {}) }; }); }
  /** Calls a name. Undefined when nothing goes with it. */
  private call(name: string, args: Given[], last: boolean, s: Frame, on: Maybe, g: KtType[] | undefined, want: Maybe, into?: Set<string>, strict = false): { r?: Type } | undefined {
    for (const sure of strict ? [true] : [true, false]) {
      const found = this.find<{ r?: Type }>(name, s, on, sure, (list, local) => {
        if (local) return this.takes(local.r, args, sure) ? this.done(() => { this.use(local, into); return this.invoke(this.cast(name, local.r, s), args, last, s, into); }) : undefined;
        const fits = list.flatMap(item => item.d.k === "fun" ? [item] : isType(item.d) && !on ? this.makers(item, s) : []).flatMap(found => { const to = this.asks(found, g) && this.match(found, args, last, sure); return to ? [{ found, to }] : []; });
        if (this.unclear(fits.map(item => item.found), on, sure)) return undefined;
        if (fits.length) { const { found, to } = this.best(fits); return this.done(() => this.apply(found, to, args, g, s, want, into)); }
        const held = list.find(item => item.d.k === "prop" || isParam(item.d) || item.d.k === "entry" || item.d.k === "class" && (item.d.form === "object" || this.companion(this.classes.get(item.d)!)));
        if (held) { const r = this.result(held); if (this.takes(r, args, sure)) return this.done(() => { this.use(held, into); return this.invoke(r, args, last, s, into); }); }
        return undefined;
      });
      if (found) return found;
    }
    if (!on) { if (name === "copy") for (let at: Frame | undefined = s; at; at = at.up) if (at.recv) { const found = this.call(name, args, last, s, at.recv, g, want, into, strict); if (found) return found; } return undefined; }
    // `copy` of a data class, and a function with a receiver that is kept in a value.
    if (name === "copy") for (const one of on.k === "both" ? on.l : [on]) if (one.k === "cls" && one.c.d.w?.includes("data")) { this.use(one.c, into); for (const arg of args) if (arg.n !== undefined) this.use({ id: this.memberId(one.c, arg.n) }, into); this.rest(args, s, into); return { r: one }; }
    const held = this.value(name, s, undefined); if (held?.r?.k === "fn" && (held.r.on || held.r.p.length === args.length + 1)) { this.value(name, s, into); return this.done(() => this.invoke(held.r!.k === "fn" && !(held.r as { on?: Type }).on ? { ...held.r as Type & { k: "fn" }, p: (held.r as Type & { k: "fn" }).p.slice(1) } : held.r, args, last, s, into)); }
    return undefined;
  }
  /** Different extensions that could all be meant, because the type is not known. */
  private unclear(list: Found[], on: Maybe, sure: boolean): boolean { return !sure && on?.k === "out" && new Set(list.map(item => item.id)).size > 1; }
  private done(run: () => Maybe): { r?: Type } { const r = run(); return r ? { r } : {}; }
  private rest(args: Given[], s: Frame, into?: Set<string>): void { for (const arg of args) if (arg.late) this.handed(arg.x!, undefined, s, undefined, into); }
  /** Whether a value can be called with these arguments. One that is a function knows no names for them. */
  private takes(r: Maybe, args: Given[], sure: boolean): boolean {
    if (r?.k === "both") return r.l.some(one => this.takes(one, args, sure));
    // A class can still get `invoke` from an extension; that is looked at when nothing else fits.
    if (r?.k !== "fn") { const can = this.callable(r); return sure && r?.k === "cls" ? can === true : can !== false; }
    if (args.some(arg => arg.n !== undefined) || args.length !== r.p.length && !(r.on && args.length === r.p.length + 1)) return false;
    const p = args.length > r.p.length ? [r.on, ...r.p] : r.p;
    return args.every((arg, at) => arg.late ? !p[at] || p[at]!.k === "par" || p[at]!.k === "out" || Boolean(this.single(p[at])) : !sure || this.fits(arg.r, p[at]) !== false);
  }
  private callable(r: Maybe): boolean | undefined { if (!r) return undefined; if (r.k === "fn") return true; if (r.k === "both") return r.l.some(one => this.callable(one) !== false); if (r.k === "out") return undefined; if (r.k !== "cls") return false; return this.members(r, "invoke").length > 0 || r.c.d.up.some(item => "r" in item.t) || (r.c.space !== LIBRARY || r.c.d.form === "interface" ? undefined : false); }
  /** Calls a value. */
  private invoke(r: Maybe, args: Given[], last: boolean, s: Frame, into?: Set<string>): Maybe {
    if (r?.k === "both") r = r.l.find(one => this.callable(one)) ?? r.l[0];
    if (r?.k === "fn") { const p = r.on && args.length > r.p.length ? [r.on, ...r.p] : r.p; args.forEach((arg, at) => { if (arg.late) this.handed(arg.x!, p[last && at === args.length - 1 ? p.length - 1 : at], s, undefined, into); }); return r.r; }
    const found = r && this.call("invoke", args, last, s, r, undefined, undefined, into);
    if (!found) this.rest(args, s, into);
    return found?.r;
  }
  /** What a name is, when it is not called. */
  private value(name: string, s: Frame, into?: Set<string>, on?: Type, set?: boolean): Value | undefined {
    for (const sure of on ? [true, false] : [true]) {
      const found = this.find<Value>(name, s, on, sure, (list, local) => {
        if (local) { this.use(local, into); return local.r ? { r: local.r } : {}; }
        if (this.unclear(list.filter(item => item.d.k !== "fun"), on, sure)) return undefined;
        const one = list.length > 1 ? this.bestOn(list.filter(item => item.d.k !== "fun" && !(on && isType(item.d)))) : list.find(item => item.d.k !== "fun" && !(on && isType(item.d))); if (!one) return undefined;
        return this.meaning(one, into, set);
      });
      if (found) return found;
    }
    return undefined;
  }
  private bestOn(list: Found[]): Found | undefined { return list.length > 1 ? this.best(list.map(found => ({ found, to: [] }))).found : list[0]; }
  private meaning(one: Found, into?: Set<string>, set?: boolean): Value {
    this.use(set && one.set ? { id: one.set } : one, into);
    if (one.d.k === "alias") { const r = this.type(one.d.t, { up: one.s, file: one.s.file, ...(one.d.g ? { g: one.d.g } : {}) }); if (r?.k !== "cls") return {}; const own = this.object(r.c); return { cls: r.c, ...(own ? { r: own } : {}) }; }
    const c = this.classOf(one); if (c) { const own = this.object(c); return { cls: c, ...(own ? { r: own } : {}) }; }
    let r = this.result(one);
    if ((one.d as KtProp).on && one.self && (one.d as KtProp).g) { const env: Env = new Map(), d = one.d as KtProp; this.learn(this.type(d.on!, this.typing(d, one.s)), one.self, new Set(d.g), env); r = this.swap(r, env); }
    return r ? { r } : {};
  }

  // Checks that count from there on

  private key(x: KtExpr): string | undefined { if (x.k === "id") return x.n; if (x.k === "this" && !x.l) return "this"; if (x.k !== "post" || x.s.some(step => step.k !== "sel")) return undefined; const start = this.key(x.x); return start && [...(start === "this" ? [] : [start]), ...x.s.map(step => (step as { n: string }).n)].join("."); }
  private cast(key: string, r: Maybe, s: Frame): Maybe {
    const cut = key.indexOf("."), root = cut < 0 ? key : key.slice(0, cut), l: Type[] = [];
    for (let at: Frame | undefined = s; at; at = at.up) { const own = at.casts?.get(key); if (own) l.push(own); if (at.names?.has(root) || root === "this" && at.recv) break; }
    return l.length ? this.join2(r ? [...l, r] : l) : r;
  }
  /** What is known once a check turned out this way. */
  private narrow(x: KtExpr, yes: boolean, s: Frame, out: Map<string, Maybe> = new Map()): Map<string, Maybe> {
    if (x.k === "un" && x.o === "!") return this.narrow(x.x, !yes, s, out);
    if (x.k === "and" && yes || x.k === "or" && !yes) { for (const one of x.l) this.narrow(one, yes, s, out); return out; }
    if (x.k === "is" && Boolean(x.not) !== yes) { const key = this.key(x.x), r = key === undefined ? undefined : this.type(x.t, s); if (r) out.set(key!, r.k === "cls" && !r.a.some(Boolean) ? this.filled(r, x.x, s) : r); }
    return out;
  }
  /** `is List<*>` keeps what was known of the elements. */
  private filled(r: Type & { k: "cls" }, x: KtExpr, s: Frame): Type {
    if (!r.c.d.g?.length) return r;
    const before = this.eval(x, s).r; if (before?.k !== "cls") return r;
    const own = this.as(this.self(r.c), before.c); if (!own) return r;
    const env: Env = new Map(); own.a.forEach((item, at) => { if (item?.k === "par" && before.a[at]) env.set(item.g, before.a[at]); });
    return { ...r, a: r.c.d.g.map(g => env.get(g)) };
  }
  private with(s: Frame, casts: Map<string, Maybe>): Frame { return casts.size ? { up: s, file: s.file, casts } : s; }
  private keep(s: Frame, casts: Map<string, Maybe>): void { if (!casts.size) return; for (let at: Frame | undefined = s; at; at = at.up) if (at.casts && at.names) { for (const [key, r] of casts) at.casts.set(key, r); return; } }
  private leaves(x: KtStatement | undefined, r: Maybe): boolean { return Boolean(x) && (x!.k === "jump" || r?.k === "none" && x!.k !== "lit" || x!.k === "block" && this.leaves((x as KtExpr & { k: "block" }).b.at(-1), undefined)); }

  // Expressions

  private eval(x: KtExpr, s: Frame, into?: Set<string>, want?: Type): Value { return this.guard(() => this.read(x, s, into, want)) ?? {}; }
  private of(r: Maybe): Value { return r ? { r } : {}; }
  private read(x: KtExpr, s: Frame, into?: Set<string>, want?: Type): Value {
    const go = (one: KtExpr, at = s, wanted?: Type): Maybe => this.eval(one, at, into, wanted).r;
    switch (x.k) {
      case "lit": return this.of(x.n === "null" ? NONE : this.lib(x.n));
      case "str": for (const one of x.x) go(one); return this.of(this.lib("String"));
      case "id": { const found = this.value(x.n, s, into); if (found) return found.cls ? found : this.of(this.cast(x.n, found.r, s)); const r = this.cast(x.n, undefined, s); return r ? { r } : this.isSpace(x.n) ? { space: x.n } : {}; }
      case "this": { for (let at: Frame | undefined = s; at; at = at.up) if (at.recv && (!x.l || at.label === x.l)) return this.of(x.l ? at.recv : this.cast("this", at.recv, s)); return {}; }
      case "super": {
        if (x.t && into) this.mention(x.t, s, into);
        for (let at: Frame | undefined = s; at; at = at.up) if (at.cls && at.recv && (!x.l || at.label === x.l)) { const { c } = at.recv as Type & { k: "cls" }, l = x.t ? [this.type(x.t, s)] : c.d.up.map(({ t }) => this.type(t, at!)); return this.of(this.join2(l.flatMap(one => one ?? []))); }
        return {};
      }
      case "post": return this.steps(x, s, into, want);
      case "bin": {
        let left = go(x.x);
        for (const { o, x: right } of x.s) {
          const named = o[0] === "#", late = right.k === "lam" || right.k === "ref", r = late ? undefined : go(right), arg: Given = { x: right, ...(r ? { r } : {}), ...(late ? { late: true } : {}) };
          const name = named ? o.slice(1) : OPERATORS[o]; let found: { r?: Type } | undefined;
          if (o === "in") { if (r) this.call(name, [{ ...(left ? { r: left } : {}) }], false, s, r, undefined, undefined, into); }
          else if (left && name) found = this.call(name, [arg], false, s, left, undefined, undefined, into);
          if (!found && late) this.rest([arg], s, into);
          left = !named && name && /^(?:compareTo|equals|contains)$/.test(name) || o === "===" || o === "!==" ? this.lib("Boolean") : found?.r;
        }
        return this.of(left);
      }
      case "un": { const r = go(x.x); if (x.o === "!!") return this.of(r); const name = ({ "-": "unaryMinus", "+": "unaryPlus", "!": "not", "++": "inc", "--": "dec" } as Record<string, string>)[x.o]; return this.of(r && this.call(name, [], false, s, r, undefined, undefined, into)?.r); }
      case "is": go(x.x); if (into) this.mention(x.t, s, into); return this.of(this.lib("Boolean"));
      case "as": {
        go(x.x, s); if (into) this.mention(x.t, s, into);
        const r = this.type(x.t, s), key = this.key(x.x); if (r && key !== undefined && !x.safe) this.keep(s, new Map([[key, r]]));
        return this.of(r);
      }
      case "and": case "or": { let at = s; for (const one of x.l) { go(one, at); at = this.with(at, this.narrow(one, x.k === "and", at)); } return this.of(this.lib("Boolean")); }
      case "else": return this.of(this.common(x.l.map(one => go(one, s, want))));
      case "lam": return { r: this.lambda(x, want, s, undefined, into) };
      case "fun": return { r: this.unnamed(x.f, want, s, into) };
      case "obj": { const c = this.make(x.c, s.file, s, "\0"); if (into) this.whole(c, into); else this.line(c); return { r: this.self(c) }; }
      case "if": {
        go(x.c); const yes = go(x.t, this.with(s, this.narrow(x.c, true, s)), want), no = x.e && go(x.e, this.with(s, this.narrow(x.c, false, s)), want);
        if (this.leaves(x.t, yes)) this.keep(s, this.narrow(x.c, false, s)); else if (x.e && this.leaves(x.e, no)) this.keep(s, this.narrow(x.c, true, s));
        return this.of(x.e ? this.common([yes, no]) : this.lib("Unit"));
      }
      case "when": {
        const subject = x.x && go(x.x); let frame: Frame = x.n ? { up: s, file: s.file, names: new Map([[x.n.n, subject ? { r: subject } : {}]]) } : s; const key = x.n?.n ?? (x.x && this.key(x.x)), results: Maybe[] = [];
        for (const { c, only, x: body } of x.b) {
          let casts = new Map<string, Maybe>(), after = new Map<string, Maybe>();
          for (const one of c) {
            if (one.k === "is") { if (into) this.mention(one.t, frame, into); const r = this.type(one.t, frame); if (r && key !== undefined) { if (one.not) after.set(key, r); else if (c.length === 1) casts.set(key, r.k === "cls" && subject?.k === "cls" && !r.a.some(Boolean) && x.x ? this.filled(r, x.x, s) : r); } }
            else { const r = go(one.x, frame); if (one.k === "in") { if (r && subject) this.call("contains", [{ r: subject }], false, s, r, undefined, undefined, into); } else if (!x.x) { if (c.length === 1) casts = this.narrow(one.x, true, frame); after = this.narrow(one.x, false, frame); } else if (subject) this.call("equals", [this.of(r)], false, s, subject, undefined, undefined, into); }
          }
          let at = this.with(frame, casts); if (only) { go(only, at); at = this.with(at, this.narrow(only, true, at)); }
          results.push(go(body, at, want)); if (!only) frame = this.with(frame, after);
        }
        return this.of(this.common(results));
      }
      case "try": { const all = [go(x.b, s, want)]; for (const { n, t, b } of x.c) { if (into) this.mention(t, s, into); const r = this.type(t, s); all.push(go(b, { up: s, file: s.file, names: new Map([[n, r ? { r } : {}]]) }, want)); } if (x.f) go(x.f); return this.of(this.common(all)); }
      case "block": return this.of(this.statements(x.b, { up: s, file: s.file, names: new Map(), casts: new Map() }, into, want));
      case "ref": return this.of(this.reference(x.n, undefined, s, want, into));
      case "jump": { let back: Maybe; if (x.back) for (let at: Frame | undefined = s; at; at = at.up) if (at.back) { back = at.back.r; break; } if (x.x) go(x.x, s, back); return { r: NONE }; }
      case "list": { const l = x.l.map(one => go(one)); return this.of(this.lib("Array", [this.common(l)])); }
    }
  }
  private isSpace(path: string): boolean { if (this.spaces.has(path)) return true; for (const name of this.spaces.keys()) if (name.startsWith(`${path}.`)) return true; return path === "kotlin" || path === "java"; }
  /** `X::name`, `x::name` and `::name`. */
  private reference(name: string, from: Value | undefined, s: Frame, want: Maybe, into?: Set<string>): Maybe {
    if (name === "class") return this.lib("KClass", [from?.cls ? this.instance(from.cls) : from?.r]);
    const type = from?.cls && this.instance(from.cls), on = type ?? from?.r, fn = this.single(want), count = fn ? fn.p.length + (fn.on ? 1 : 0) - (type && from!.cls!.d.form !== "object" ? 1 : 0) : undefined;
    if (from && !on) return undefined;
    const take = (list: Found[], local?: Local): { r?: Type } | undefined => {
      if (local) { this.use(local, into); return this.of(local.r); }
      const all = list.flatMap(item => isType(item.d) ? this.makers(item, s) : [item]), one = all.find(item => count !== undefined && (item.d.k === "fun" || item.d.k === "new" || item.d.k === "class") && this.parameters(item).length === count && this.parameters(item).every((p, at) => this.fits(fn!.p[at + (fn!.p.length - count)], p.t && this.type(p.t, this.typing(item.d, item.s))) !== false)) ?? all[0];
      if (!one) return undefined;
      this.use(one, into); if (one.d.k === "new" && one.c?.top && into) into.add(`${one.c.top}constructor`);
      const made = one.d.k === "class" || one.d.k === "new", prop = one.d.k === "prop" || isParam(one.d) || one.d.k === "entry", where = this.typing(one.d, one.s);
      let r = made ? this.self(one.c!) : this.result(one); const p = prop ? [] : this.parameters(one).map(item => this.swap(item.t && this.type(item.t, where), one.env)), first = type && !(one.c && one.c.d.form === "object") ? [type] : [];
      if (made && fn) { const env: Env = new Map(), vars = new Set(one.c!.d.g ?? []); p.forEach((item, at) => this.learn(item, fn.p[at], vars, env)); for (const g of vars) if (!env.has(g)) env.set(g, undefined); r = this.swap(r, env); }
      return { r: { k: "fn", p: [...first, ...p], ...(r ? { r } : {}) } };
    };
    if (from?.cls) { const list = this.fixed(from.cls, name).filter(item => item.d.k === "class" || item.c?.d.form === "object" || item.c?.d.java); const found = this.members(type, name).filter(item => !(item.d as KtFun).on); const taken = take(found.length ? found : list); if (taken) return taken.r; }
    return (this.find(name, s, on, true, take) ?? this.find(name, s, on, false, take))?.r;
  }
  private steps(x: KtExpr & { k: "post" }, s: Frame, into: Set<string> | undefined, want: Maybe): Value {
    const steps = x.s; let at = 0, value: Value;
    const call = (step: KtStep & { k: "call" }) => { if (into) for (const t of step.g ?? []) this.mention(t, s, into); return this.args(step.a, s, into); };
    const wanted = (index: number) => index === steps.length - 1 ? want : undefined;
    const [first] = steps; let path = this.key(x.x);
    if (first.k === "call" && x.x.k === "id") {
      const args = call(first), found = this.call(x.x.n, args, Boolean(first.last), s, undefined, first.g, wanted(0), into);
      if (!found) this.rest(args, s, into);
      this.contract(x.x.n, first, s); value = this.of(found?.r); at = 1; path = undefined;
    } else value = this.eval(x.x, s, into);
    for (; at < steps.length; at += 1) {
      const step = steps[at], next = steps[at + 1];
      if (step.k === "sel") {
        const calls = next?.k === "call" ? next : undefined, args = calls && call(calls), last = Boolean(calls?.last), more = wanted(at + 1);
        let found: Value | undefined;
        if (value.space !== undefined) {
          const full = `${value.space}.${step.n}`, list = this.spaces.get(value.space)?.names.get(step.n);
          if (list) found = this.taken(this.near(list, s.file), args, last, calls?.g, s, more, into);
          else if (/^(?:kotlin|java)\b/.test(full)) found = args ? this.call(step.n, args, last, this.roots.get(LIBRARY)!, undefined, calls!.g, more, into) : this.lib(step.n) ? { cls: (this.lib(step.n) as Type & { k: "cls" }).c } : { space: full };
          else if (this.isSpace(full)) found = { space: full };
        } else {
          // On a class itself: what belongs to it, then what its companion or object has.
          if (value.cls) found = this.taken(this.fixed(value.cls, step.n), args, last, calls?.g, s, more, into);
          const on = value.r ?? (value.cls ? undefined : UNKNOWN); if (!found && on) found = args ? this.call(step.n, args, last, s, on, calls!.g, more, into) : this.value(step.n, s, into, on);
        }
        if (!found && args) this.rest(args, s, into);
        path = !args && path !== undefined ? path === "this" ? step.n : `${path}.${step.n}` : undefined;
        value = found ?? {}; if (path !== undefined && !value.cls && value.space === undefined) value = this.of(this.cast(path, value.r, s));
        if (args) at += 1;
        continue;
      }
      path = undefined;
      if (step.k === "call") value = this.of(this.invoke(value.r, call(step), Boolean(step.last), s, into));
      else if (step.k === "idx") { const args = step.i.map(one => ({ x: one, ...this.of(this.eval(one, s, into).r) })); value = this.of(value.r && this.call("get", args, false, s, value.r, undefined, undefined, into)?.r); }
      else if (step.k === "inc") { if (value.r) this.call("inc", [], false, s, value.r, undefined, undefined, into); }
      else value = this.of(this.reference(step.n, value, s, wanted(at), into));
    }
    return value;
  }
  /** `require(x is Cart)` and the like: what they check holds afterwards. */
  private contract(name: string, step: KtStep & { k: "call" }, s: Frame): void { if (/^(?:require|check|assert)$/.test(name) && step.a[0]) this.keep(s, this.narrow(step.a[0].x, true, s)); }
  /** Takes one of these definitions, called or not. */
  private taken(list: Found[], args: Given[] | undefined, last: boolean, g: KtType[] | undefined, s: Frame, want: Maybe, into?: Set<string>): Value | undefined {
    if (!list.length) return undefined;
    if (!args) { const one = list.find(item => item.d.k !== "fun" && !(item.d as KtProp).on); return one && this.meaning(one, into); }
    for (const sure of [true, false]) {
      const fits = list.filter(item => !(item.d as KtFun).on).flatMap(item => item.d.k === "fun" ? [item] : isType(item.d) ? this.makers(item, s) : []).flatMap(found => { const to = this.asks(found, g) && this.match(found, args, last, sure); return to ? [{ found, to }] : []; });
      if (fits.length) { const { found, to } = this.best(fits); return this.of(this.apply(found, to, args, g, s, want, into)); }
    }
    const held = list.find(item => item.d.k !== "fun" && !(item.d as KtProp).on); if (!held) return undefined;
    const { r } = this.meaning(held, into); return this.of(this.invoke(r, args, last, s, into));
  }

  private statements(list: KtStatement[], s: Frame, into?: Set<string>, want?: Type): Maybe {
    let last: Maybe = list.length ? undefined : this.lib("Unit");
    for (const d of list) if (d.k === "own" && d.d.k !== "alias" && d.d.k === "class") (s.types ??= new Map()).set(d.d.n, this.make(d.d, s.file, s, "\0"));
    list.forEach((one, at) => { last = isExpr(one) ? this.eval(one, s, into, at === list.length - 1 ? want : undefined).r : this.guard(() => this.statement(one, s, into)); });
    return last;
  }
  private statement(one: Exclude<KtStatement, KtExpr>, s: Frame, into?: Set<string>): Maybe {
    switch (one.k) {
      case "val": {
        if (into) for (const mark of one.m ?? []) this.mark(mark, s, into);
        const [{ t }] = one.b, own = !one.apart && t ? this.type(t, s) : undefined; let r = one.x && this.eval(one.x, s, into, own).r;
        if (one.by) r = this.delegate({ k: "prop", n: "" }, this.eval(one.by, s, into).r, s, into);
        const held = s.names ? s : undefined; if (held) { this.bind(one.b, one.apart, r, held, into); if (own && r && r.k !== "none" && this.fits(own, r) === false) held.casts?.set(one.b[0].n, r); }
        return undefined;
      }
      case "own": {
        if (one.d.k === "fun") { const funs = s.funs ??= new Map<string, KtFun[]>(), list = funs.get(one.d.n); if (list) list.push(one.d); else funs.set(one.d.n, [one.d]); if (into) this.function(one.d, s, into); }
        else if (one.d.k === "class") { const c = this.make(one.d, s.file, s, "\0"); if (into) this.whole(c, into); }
        else (s.types ??= new Map()).set(one.d.n, one.d);
        return undefined;
      }
      case "set": {
        const { l, o } = one, last = l.k === "post" ? l.s.at(-1) : undefined, plain = o === "=";
        if (l.k === "post" && last?.k === "idx") {
          const from = this.eval(l.s.length > 1 ? { ...l, s: l.s.slice(0, -1) } : l.x, s, into).r, at = last.i.map(item => ({ x: item, ...this.of(this.eval(item, s, into).r) })), r = this.eval(one.x, s, into).r;
          if (!from) return undefined;
          const before = plain ? undefined : this.call("get", at, false, s, from, undefined, undefined, into)?.r;
          if (before) this.change(o, before, r, one.x, s, into);
          this.call("set", [...at, { x: one.x, ...this.of(r) }], false, s, from, undefined, undefined, into); return undefined;
        }
        let r: Maybe;
        if (l.k === "post" && last?.k === "sel") { const from = this.eval(l.s.length > 1 ? { ...l, s: l.s.slice(0, -1) } : l.x, s, into), fixed = from.cls && this.fixed(from.cls, last.n).find(item => item.d.k === "prop"); r = fixed ? this.meaning(fixed, into, true).r : from.r && (this.value(last.n, s, into, from.r, true)?.r); if (!plain && from.r) this.value(last.n, s, into, from.r); }
        else if (l.k === "id") { r = this.value(l.n, s, into, undefined, true)?.r; if (!plain) this.value(l.n, s, into); }
        else r = this.eval(l, s, into).r;
        const given = one.x.k === "lam" || one.x.k === "fun" ? this.handed(one.x, r, s, undefined, into) : this.eval(one.x, s, into, r).r, key = this.key(l);
        if (!plain) { if (r) this.change(o, r, given, one.x, s, into); return undefined; }
        if (key !== undefined) this.keep(s, new Map([[key, given && given.k === "cls" && r && this.fits(r, given) === false ? given : undefined]]));
        return undefined;
      }
      case "for": {
        const over = this.eval(one.x, s, into).r, frame: Frame = { up: s, file: s.file, names: new Map(), casts: new Map() }, by = over && this.call("iterator", [], false, s, over, undefined, undefined, into)?.r;
        if (by && into) this.call("hasNext", [], false, s, by, undefined, undefined, into);
        this.bind(one.b, one.apart, by && this.call("next", [], false, s, by, undefined, undefined, into)?.r, frame, into); this.eval(one.s, frame, into); return undefined;
      }
      case "while": { this.eval(one.c, s, into); this.eval(one.s, one.first ? s : this.with(s, this.narrow(one.c, true, s)), into); return undefined; }
    }
  }
  /** `a += b` */
  private change(o: string, r: Type, given: Maybe, x: KtExpr, s: Frame, into?: Set<string>): void { const args = [{ x, ...this.of(given) }], name = OPERATORS[o]; if (!this.call(`${name}Assign`, args, false, s, r, undefined, undefined, into, true)) this.call(name, args, false, s, r, undefined, undefined, into); }

  // Definitions

  private mention(t: KtType, s: Frame, into: Set<string>): void {
    this.guard(() => {
      if ("r" in t) { for (const one of t.p) this.mention(one, s, into); this.mention(t.r, s, into); if (t.on) this.mention(t.on, s, into); return; }
      for (const one of t.a ?? []) this.mention(one, s, into);
      if (t.n === "*") return;
      const names = t.n.split("."); let found = this.classifier(names[0], s), at = 1;
      if (!found) for (at = 2; at <= names.length; at += 1) { const one = this.path(names.slice(0, at).join("."), s.file)?.find(item => isType(item.d)); if (one) { found = this.classOf(one) ?? one; break; } }
      if (!found || "g" in found && "k" in found) return;
      this.use(found as { id?: string }, into);
      for (; at < names.length && "path" in found; at += 1) { const next = this.within(found, names[at]); if (!next) return; const own: Cls = found; found = "d" in next ? next : { d: next, s: this.still(own), ...(own.id ? { id: this.memberId(own, names[at])! } : {}) }; this.use(found as { id?: string }, into); }
    });
  }
  private mark({ t, a }: KtMark, s: Frame, into: Set<string>): void { this.mention(t, s, into); if (a) this.create(t, a, s, into); }
  /** Makes a class that is named as a type: behind `:` or `@`. */
  private create(t: KtType, a: KtArg[], s: Frame, into: Set<string>): void {
    const args = this.args(a, s, into), r = this.type(t, s), found = r?.k === "cls" ? this.taken([{ d: r.c.d, s: r.c.up, ...(r.c.id ? { id: r.c.id } : {}) }], args, false, "a" in t ? t.a : undefined, s, undefined, "n" in t && this.isAlias(t.n, s) ? new Set() : into) : undefined;
    if (!found) this.rest(args, s, into);
  }
  private isAlias(name: string, s: Frame): boolean { const found = this.classifier(name.split(".")[0], s); return Boolean(found && !("path" in found) && !("g" in found)); }
  private signature(d: KtFun | KtNew | KtProp, s: Frame, into?: Set<string>): Frame {
    const own = this.typing(d, s); if (!into) return own;
    for (const one of d.m ?? []) this.mark(one, s, into);
    if (d.k !== "new") { for (const one of d.g ?? []) for (const t of one.c ?? []) this.mention(t, own, into); if (d.on) this.mention(d.on, own, into); }
    if (d.k === "fun" && d.r) this.mention(d.r, own, into); if (d.k === "prop" && d.t) this.mention(d.t, own, into);
    if (d.k !== "prop") for (const one of d.p) { if (one.t) this.mention(one.t, own, into); for (const mark of one.m ?? []) this.mark(mark, s, into); }
    return own;
  }
  private function(d: KtFun | KtNew, s: Frame, into: Set<string>): Frame {
    this.signature(d, s, into); const frame = this.inside(d, s);
    for (const one of d.p) if (one.d) this.eval(one.d, frame, into, frame.names!.get(one.n)?.r);
    if ("x" in d && d.x) this.eval(d.x, frame, into, frame.back?.r); if (d.b) this.statements(d.b, { up: frame, file: s.file, names: new Map(), casts: new Map() }, into);
    return frame;
  }
  private head(c: Cls, into: Set<string>, whole: boolean): void {
    const { d } = c, s = this.frame(c), first = this.first(c);
    for (const one of d.m ?? []) this.mark(one, c.up, into);
    for (const one of d.g ?? []) for (const t of one.c ?? []) this.mention(t, s, into);
    // `this` is not there yet, only the parameters.
    const before: Frame = { up: d.form === "object" ? c.up : this.still(c), file: c.file, names: first.names!, ...(d.g ? { g: d.g } : {}) };
    for (const { t, a, by } of d.up) { this.mention(t, s, into); if (a) this.create(t, a, before, into); if (by) this.eval(by, before, into, this.type(t, s)); }
    for (const one of d.p ?? []) if (whole || !one.own) this.parameter(one, first, into);
  }
  private parameter(one: KtParam, s: Frame, into: Set<string>): void { if (one.t) this.mention(one.t, s, into); for (const mark of one.m ?? []) this.mark(mark, s, into); if (one.d) this.eval(one.d, s, into, one.t && this.type(one.t, s)); }
  /** Everything in a class that counts as one part. */
  private whole(c: Cls, into: Set<string>): void { this.head(c, into, true); for (const d of c.d.d) this.guard(() => this.define(d, c, c.up, into)); }
  private define(d: KtDecl | KtParam, c: Cls | undefined, root: Frame, into: Set<string>): void {
    const s = c ? this.frame(c) : root;
    if (d.k === undefined) { this.parameter(d, this.first(c!), into); return; }
    switch (d.k) {
      case "fun": this.function(d, s, into); return;
      case "prop": {
        const own = this.signature(d, s, into), first = c ? this.first(c) : s, t = d.t && this.type(d.t, own), on = d.on && this.type(d.on, own);
        if (d.x) this.eval(d.x, first, into, t); if (d.by) this.delegate(d, this.eval(d.by, first, into, t && this.lib("Lazy", [t])).r, s, into);
        for (const body of [d.get, d.set]) if (body) {
          const r = this.result({ d, s, ...(c ? { c } : {}) }), frame: Frame = { up: own, file: s.file, names: new Map([["field", r ? { r } : {}], ...("p" in body && body.p ? [[body.p, r ? { r } : {}] as [string, Local]] : [])]), back: body === d.get && r ? { r } : {}, ...(on ? { recv: on } : {}), label: d.n };
          if (body.x) this.eval(body.x, frame, into, r); if (body.b) this.statements(body.b, { up: frame, file: s.file, names: new Map(), casts: new Map() }, into);
        }
        return;
      }
      case "alias": for (const one of d.m ?? []) this.mark(one, s, into); this.mention(d.t, { up: s, file: s.file, ...(d.g ? { g: d.g } : {}) }, into); return;
      case "entry": {
        for (const one of d.m ?? []) this.mark(one, s, into);
        if (d.a && c) { const args = this.args(d.a, this.still(c), into); if (!this.taken([{ d: c.d, s: c.up, ...(c.id ? { id: c.id } : {}) }], args, false, undefined, s, undefined, into)) this.rest(args, s, into); }
        if (d.c && c) { d.c.up = [{ t: { n: c.d.n } }]; const own = this.make(d.c, s.file, this.still(c), "\0"); for (const one of d.c.d) this.define(one, own, own.up, into); }
        return;
      }
      case "class": { const own = c ? this.nested(c, d.n) as Cls : this.classes.get(d)!; this.whole(own, into); return; }
      case "init": this.statements(d.b, { up: c ? this.first(c) : s, file: s.file, names: new Map(), casts: new Map() }, into); return;
      case "new": {
        const frame = this.function(d, s, into); if (!d.to || !c) return;
        const args = this.args(d.a ?? [], frame, into), to = d.to === "this" ? c : c.d.up.map(({ t }) => this.type(t, s)).find((r): r is Type & { k: "cls" } => r?.k === "cls" && r.c.d.form !== "interface")?.c;
        if (!to || !this.taken([{ d: to.d, s: to.up, ...(to.id ? { id: to.id } : {}) }], args, false, undefined, s, undefined, into)) this.rest(args, s, into);
      }
    }
  }
  private work(file: string, work: KtWork, into: Set<string>): void {
    this.depth = 0; let c: Cls | undefined; const root = this.roots.get(file)!;
    for (const d of work.in) c = c ? this.nested(c, d.n) as Cls : this.classes.get(d);
    if (work.head) { const d = work.d as KtClass, own = c ? this.nested(c, d.n) as Cls : this.classes.get(d); if (own) this.head(own, into, false); return; }
    this.define(work.d, c, root, into);
  }

  /** The definitions that one definition uses, as `file\0name`. */
  uses(file: string, name: string): Set<string> {
    const facts = this.files.get(file)!, list = facts.chains.get(name);
    if (!list) return new Set();
    return answered(facts, this.project, name, into => { for (const work of list) this.work(file, work, into); });
  }
}
