// What the names in C# code mean: which class, which member, and what type a value has. Works on what `csflow.ts` read.
import { MAX_DEPTH, answered } from "./classes.js";
import { bare, type CsChain, type CsClass, type CsFacts, type CsMember, type CsStep, type CsType } from "./csflow.js";
import { digest } from "./facts.js";

/** A class with every file that declares a part of it. */
interface Known { key: string; space: string; path: string; all: Array<{ file: string; type: CsClass }>; /** Other classes with the same name, as in a repository with several projects. */ twins?: Known[] }
/** A type seen from a place: names in it mean what they mean there. */
interface Seen { t: CsType; file: string; space: string; in: string; env?: Map<string, Seen> }
/** A resolved value: a class of the project, or something from outside with its arguments. `d` counts `[]`. */
interface Real { d: number; known?: Known; name: string; args: Seen[]; m?: string[]; /** The class itself, as in `Tool.Run()`. */ fixed?: boolean }
type Value = Real | undefined;
interface Hit { file: string; type: CsClass; member: CsMember; env: Map<string, Seen>; extended?: boolean }
/** The last call of a chain: a member of the project, or a step on something from outside. */
interface Last { hit?: Hit; from?: Real; step?: CsStep }

const set = (words: string) => new Set(words.split(" "));
const SAME = set("Where OrderBy OrderByDescending ThenBy ThenByDescending Order OrderDescending Reverse Distinct DistinctBy Skip SkipLast Take TakeLast SkipWhile TakeWhile Concat Union Intersect Except UnionBy ExceptBy IntersectBy ToList ToArray AsEnumerable AsQueryable ToHashSet Append Prepend DefaultIfEmpty AsReadOnly GetRange FindAll AsParallel ToImmutableArray ToImmutableList ToImmutableHashSet AsSpan AsMemory Slice ToListAsync ToArrayAsync AsAsyncEnumerable Cast_");
const ELEMENT = set("First FirstOrDefault Last LastOrDefault Single SingleOrDefault ElementAt ElementAtOrDefault MinBy MaxBy Find FindLast Pop Peek Dequeue Current Aggregate item [] FirstAsync FirstOrDefaultAsync SingleAsync SingleOrDefaultAsync");
const LAST = set("Value GetValueOrDefault GetOrAdd AddOrUpdate Result GetResult Target GetValue CreateInstance");
const LINQ = set("Select SelectMany Any All Count Contains ToDictionary GroupBy Sum Max Min Average ForEach OfType Cast Zip Join ToLookup SequenceEqual Add Remove ToString Equals");
const TASK = /^(?:Value)?Task`1$/, MAPS = /Dictionary`2$|^SortedList`2$/, FUNCTION = /^(?:Func|Action|Predicate|Comparison|Converter|EventHandler|Expression)`\d+$/;
const LISTS = /^(?:I?Enumerable|I?Collection|I?List|IReadOnlyList|IReadOnlyCollection|IQueryable|IAsyncEnumerable|I?Set|ISet|IOrderedEnumerable|ReadOnlySpan|Span|I?ReadOnlySet)`1$/;
const last = (name: string) => name.slice(name.lastIndexOf(".") + 1), above = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("."))), joined = (space: string, name: string) => space ? `${space}.${name}` : name;

export class CsIndex {
  private readonly byName = new Map<string, Known>();
  private readonly files = new Map<string, CsFacts>();
  private readonly found = new Map<string, Known | null>();
  private readonly everywhere: CsFacts["usings"] = [];
  private readonly extensions = new Map<string, Array<{ owner: Known; file: string; type: CsClass; member: CsMember }>>();
  private readonly project: string;
  constructor(files: Array<[string, CsFacts]>) {
    this.project = files.length ? digest(files.map(([file, { shape }]) => `${file}\0${shape}`).join("\n")) : "";
    for (const [file, facts] of files) {
      this.files.set(file, facts); this.everywhere.push(...facts.usings.filter(item => item.everywhere));
      for (const type of facts.types.values()) { const key = joined(type.space, type.path); const first = this.byName.get(key), own = { key, space: type.space, path: type.path, all: [{ file, type }] };
        if (!first) this.byName.set(key, own); else if (type.partial && first.all[0].type.partial) first.all.push({ file, type }); else (first.twins ??= []).push(own); }
    }
    for (const first of this.byName.values()) for (const owner of [first, ...first.twins ?? []]) for (const { file, type } of owner.all) for (const [name, list] of type.members) for (const member of list) if (member.extends) { const all = this.extensions.get(name); if (all) all.push({ owner, file, type, member }); else this.extensions.set(name, [{ owner, file, type, member }]); }
  }

  /** The class with this full name. Of several, the one whose folder is nearest. */
  private named(key: string, file: string): Known | undefined {
    const first = this.byName.get(key);
    if (!first?.twins) return first;
    const near = (known: Known) => Math.max(...known.all.map(item => { let same = 0; while (same < file.length && file[same] === item.file[same]) same += 1; return same === file.length ? Infinity : file.lastIndexOf("/", same - 1); }));
    let best = first, most = near(first);
    for (const twin of first.twins) { const value = near(twin); if (value > most) { best = twin; most = value; } }
    return best;
  }
  private seenIn(file: string, type: CsClass, t: CsType, env?: Map<string, Seen>): Seen { return { t, file, space: type.space, in: type.path, ...(env ? { env } : {}) }; }
  private supers(known: Known): Seen[] { return known.all.flatMap(({ file, type }) => type.supers.map(t => ({ t, file, space: type.space, in: above(type.path) }))); }
  private inside(known: Known, name: string, seen = new Set<Known>()): Known | undefined {
    if (seen.has(known)) return undefined;
    seen.add(known);
    if (known.all.some(({ type }) => type.nested.has(name))) return this.named(`${known.key}.${name}`, known.all[0].file);
    for (const parent of this.supers(known)) { const up = this.find(parent.file, parent.space, parent.in, parent.t.n), result = up && this.inside(up, name, seen); if (result) return result; }
    return undefined;
  }
  /** The class that a name means at a place. */
  private find(file: string, space: string, where: string, name: string): Known | undefined {
    const key = `${file}\0${space}\0${where}\0${name}`, before = this.found.get(key);
    if (before !== undefined) return before ?? undefined;
    this.found.set(key, null); // Classes that extend each other in a circle end here.
    const result = this.search(file, space, where, name.split("."));
    this.found.set(key, result ?? null);
    return result;
  }
  private search(file: string, space: string, where: string, names: string[]): Known | undefined {
    const [first] = names, down = (start: Known | undefined, from: number): Known | undefined => { let at = start; for (let index = from; at && index < names.length; index += 1) at = this.inside(at, names[index]); return at; };
    for (let path = where; path; path = above(path)) { const here = this.named(joined(space, path), file); if (!here) continue; const inner = this.inside(here, first); if (inner) return down(inner, 1); if (last(path) === first) return down(here, 1); }
    const starting = (prefix: string): Known | undefined => { for (let length = 1; length <= names.length; length += 1) { const known = this.named(joined(prefix, names.slice(0, length).join(".")), file); if (known) return down(known, length); } return undefined; };
    for (let at = space; ; at = above(at)) { const known = starting(at); if (known) return known; if (!at) break; }
    const usings = [...this.files.get(file)?.usings ?? [], ...this.everywhere];
    for (const item of usings) if (item.alias === first && item.t) { const known = this.named(item.path, file) ?? this.find(file, space, "", item.path); if (known) return down(known, 1); for (let at = space; ; at = above(at)) { const inner = this.named(joined(joined(at, item.path), names.slice(1).join(".")), file); if (inner) return inner; if (!at) break; } }
    for (const item of usings) if (!item.alias) for (let at = space; ; at = above(at)) {
      const path = joined(at, item.path), known = item.fixed ? this.named(path, file) && this.inside(this.named(path, file)!, first) : this.named(`${path}.${first}`, file);
      if (known) return down(known, 1);
      if (!at) break;
    }
    return undefined;
  }

  private ids(known: Known): string[] { const [top, second] = bare(known.path).split("."); return known.all.map(({ file }) => `${file}\0${second ? `${top}.${second}` : top}`); }
  private id({ file, type }: { file: string; type: CsClass }, member: string): string { const [top, second] = bare(type.path).split("."); return `${file}\0${top}.${second ?? bare(member)}`; }
  private param(seen: Seen, name: string): { n: string; t?: CsType } | undefined { for (let path = seen.in; path; path = above(path)) for (const { type } of this.named(joined(seen.space, path), seen.file)?.all ?? []) { const param = type.params.find(item => item.n === name); if (param) return param; } return undefined; }
  private readonly held_ = new WeakMap<Map<string, Seen>, Real>();
  /** A resolved value as something that can stand between `<` and `>`. */
  private held(value: Real): Seen { const env = new Map<string, Seen>(); this.held_.set(env, value); return { t: { n: "\u0001" }, file: "", space: "", in: "", env }; }
  private value(seen: Seen | undefined, depth = 0): Value {
    if (!seen || depth > MAX_DEPTH) return undefined;
    const { t, env } = seen, d = t.d ?? 0, held = env && this.held_.get(env);
    if (held) return held;
    if (t.n === "?" || t.n === "var" || t.n === "dynamic") return undefined;
    const bound = env?.get(t.n);
    if (bound) { const inner = this.value(bound, depth + 1); return inner && { ...inner, d: inner.d + d }; }
    const param = this.param(seen, t.n);
    if (param) { if (!param.t) return undefined; const inner = this.value({ ...seen, t: param.t }, depth + 1); return inner && { ...inner, d: inner.d + d }; }
    const known = t.n === "(" ? undefined : this.find(seen.file, seen.space, seen.in, t.n), args = (t.a ?? []).map(item => ({ ...seen, t: item }));
    if (!known) { const alias = this.files.get(seen.file)?.usings.concat(this.everywhere).find(item => item.alias === t.n); if (alias?.t) { const inner = this.value({ ...seen, t: alias.t }, depth + 1); return inner && { ...inner, d: inner.d + d }; } }
    return { d, ...(known ? { known } : {}), name: last(t.n), args, ...(t.m ? { m: t.m } : {}) };
  }
  private envOf(known: Known, args: Seen[]): Map<string, Seen> { return new Map((known.all[0]?.type.params ?? []).flatMap(({ n }, index) => args[index] ? [[n, args[index]] as const] : [])); }

  /** The member that a name means in a class or in one that it extends. */
  private member(known: Known, args: Seen[], name: string, count: number, exact: boolean, outside: Real[], seen = new Set<Known>()): Hit | undefined {
    if (seen.has(known)) return undefined;
    seen.add(known);
    const env = this.envOf(known, args);
    let one: Hit | undefined;
    for (const { file, type } of known.all) for (const member of type.members.get(name) ?? []) {
      const fits = count < 0 ? member.c < 0 : member.c === count || member.c > count && member.min !== undefined && member.min <= count || member.many && count >= member.c - 1;
      if (fits) return { file, type, member, env };
      if (!exact) one ??= { file, type, member, env };
    }
    if (one || name === "new") return one;
    for (const parent of this.supers(known)) {
      const up = this.value({ ...parent, env });
      if (!up) continue;
      if (!up.known) { outside.push(up); continue; }
      const result = this.member(up.known, up.args, name, count, exact, outside, seen);
      if (result) return result;
    }
    return undefined;
  }
  private outsideOf(value: Real): Real[] { const list: Real[] = []; if (value.known) this.member(value.known, value.args, "\0", -1, true, list); return list; }
  /** Whether a value can stand where this type is asked for. */
  private suits(value: Real, wanted: Value): boolean {
    if (!wanted) return true;
    if (wanted.known) { if (!value.known || value.d !== wanted.d) return false; const seen = new Set<Known>(), up = (known: Known): boolean => { if (known === wanted.known) return true; if (seen.has(known)) return false; seen.add(known); return this.supers(known).some(parent => { const next = this.value(parent)?.known; return next ? up(next) : false; }); }; return up(value.known); }
    if (wanted.name === "object") return true;
    if (value.d !== wanted.d) return value.d > 0 && LISTS.test(wanted.name);
    if (value.known) return this.outsideOf(value).some(item => this.suits(item, wanted));
    return value.name === wanted.name || LISTS.test(wanted.name) && value.args.length > 0 || /^I[A-Z]/.test(wanted.name) && !/^(?:string|int|long|bool|double|char|byte)$/.test(value.name) && value.name.endsWith(wanted.name.slice(1));
  }
  private extension(chain: CsChain, file: string, space: string, value: Value, step: CsStep): Hit | undefined {
    const all = this.extensions.get(step.n);
    if (!all) return undefined;
    const usings = [...this.files.get(file)?.usings ?? [], ...this.everywhere], near = (owner: Known) => { if (!owner.space || space === owner.space || space.startsWith(`${owner.space}.`)) return true; for (let at = space; ; at = above(at)) { if (usings.some(item => joined(at, item.path) === (item.fixed ? owner.key : owner.space))) return true; if (!at) return false; } };
    const fits = all.filter(({ owner, member }) => near(owner) && (member.c - 1 === step.c || member.min !== undefined && member.min - 1 <= step.c && step.c < member.c || member.many && step.c >= member.c - 2));
    if (value) {
      let loose: Hit | undefined;
      for (const { file: at, type, member } of fits) {
        const first = member.p![0], own = member.g?.find(item => item.n === first.n), wanted = own ? own.t && this.value(this.seenIn(at, type, own.t)) : this.value(this.seenIn(at, type, first));
        if (!own && first.n !== "object" && !wanted || !this.suits(value, wanted)) continue;
        const hit: Hit = { file: at, type, member, env: this.infer(member, value), extended: true };
        if (!own && first.n !== "object") return hit;
        loose ??= hit;
      }
      return loose;
    }
    // The type before it is unknown. When only one class offers this name, it is still clear what is meant.
    return !SAME.has(step.n) && !ELEMENT.has(step.n) && !LAST.has(step.n) && !LINQ.has(step.n) && fits.length && fits.every(item => item.owner === fits[0].owner) ? { ...fits[0], env: new Map(), extended: true } : undefined;
  }
  /** What the type parameters of a method stand for, from the value it is called on. */
  private infer(member: CsMember, value: Real): Map<string, Seen> {
    const env = new Map<string, Seen>(), [first] = member.p ?? [];
    if (!first) return env;
    if (member.g?.some(item => item.n === first.n)) env.set(first.n, this.held({ ...value, d: value.d - (first.d ?? 0) }));
    else (first.a ?? []).forEach((item, index) => { if (!member.g?.some(own => own.n === item.n)) return; if (first.a!.length === 1 && LISTS.test(last(first.n))) { const element = this.element(value); if (element) env.set(item.n, this.held(element)); } else { const from = value.args[index]; if (from) env.set(item.n, from); } });
    return env;
  }

  private mention(seen: Seen, into: Set<string>, depth = 0): void {
    if (depth > MAX_DEPTH) return;
    const names = seen.t.n.split(".");
    if (names[0] !== "(" && !(names.length === 1 && this.param(seen, names[0]))) {
      const mark = seen.t.x && this.find(seen.file, seen.space, seen.in, `${bare(seen.t.n)}Attribute`);
      if (mark) for (const id of this.ids(mark)) into.add(id);
      // `Outer.Inner` names both.
      else for (let length = 1; length <= names.length; length += 1) { const known = this.find(seen.file, seen.space, seen.in, names.slice(0, length).join(".")); if (known) for (const id of this.ids(known)) into.add(id); }
    }
    for (const item of seen.t.a ?? []) this.mention({ ...seen, t: item }, into, depth + 1);
  }
  /** What a function gets as its parameter, or an `out` variable from a call. */
  private given(call: Last, [index, parameter]: [number, number], depth: number): Value {
    if (call.hit) {
      const { member, file, type, env } = call.hit, list = member.p ?? [], at = index + (call.hit.extended ? 1 : 0), many = member.many && at >= list.length - 1, wanted = list[many ? list.length - 1 : at];
      if (!wanted) return undefined;
      const seen = this.seenIn(file, type, many && wanted.d ? { ...wanted, d: wanted.d - 1 } : wanted, env);
      if (parameter < 0) return this.value(this.closed(seen, member));
      return this.argument(this.closed(seen, member), member, parameter, depth);
    }
    const { from, step } = call;
    if (!from || !step) return undefined;
    if (parameter < 0) return this.value(from.args[from.args.length - 1]);
    if (step.n === "ContinueWith") return from;
    if (MAPS.test(from.name) && (step.n === "GetOrAdd" || step.n === "AddOrUpdate")) return this.value(from.args[parameter && from.args.length - 1]);
    if (step.n === "new" || step.n === "Invoke") return undefined;
    return parameter === 0 || step.n === "Sort" || step.n === "Aggregate" ? this.element(from) : undefined;
  }
  /** Type parameters of a method that nothing is known about are not looked for outside. */
  private closed(seen: Seen, member: CsMember): Seen { if (!member.g?.length) return seen; const env = new Map(seen.env); for (const { n, t } of member.g) if (!env.has(n)) env.set(n, t ? { ...seen, t } : { ...seen, t: { n: "?" } }); return { ...seen, env }; }
  private argument(seen: Seen, member: CsMember, parameter: number, depth: number): Value {
    if (depth > MAX_DEPTH) return undefined;
    const wanted = this.value(seen);
    if (!wanted) return undefined;
    if (wanted.known) { const [made] = wanted.known.all, call = made?.type.form === "delegate" ? made.type.members.get("Invoke")?.[0] : undefined, one = call?.p?.[parameter]; return one && this.value(this.seenIn(made.file, made.type, one, this.envOf(wanted.known, wanted.args))); }
    if (!FUNCTION.test(wanted.name)) return undefined;
    if (wanted.name.startsWith("Expression")) return this.argument(wanted.args[0], member, parameter, depth + 1);
    if (wanted.name.startsWith("EventHandler")) return parameter === 1 ? this.value(wanted.args[0]) : undefined;
    if (wanted.name.startsWith("Func") && parameter >= wanted.args.length - 1) return undefined;
    return this.value(wanted.args[/^(?:Predicate|Comparison|Converter)/.test(wanted.name) ? 0 : parameter]);
  }

  /** Everything that a chain names, and what it is in the end. */
  private follow(file: string, chain: CsChain, into: Set<string>, depth: number, end: Last = {}): Value {
    if (depth > MAX_DEPTH) return undefined;
    const types = this.files.get(file)!.types, space = (types.get(chain.in) ?? types.values().next().value)?.space ?? "";
    const seen = (t: CsType): Seen => ({ t, file, space, in: chain.in });
    let value: Value, steps = chain.s;
    const own = (path: string): Value => { const known = this.named(joined(space, path), file); return known && { d: 0, known, name: last(path), args: (known.all[0].type.params ?? []).map(({ n }) => ({ t: { n }, file, space, in: path })) }; };
    const reach = (hit: Hit, step: CsStep): Value => {
      if (hit.type.form !== "delegate") into.add(this.id(hit, step.n === "new" ? "constructor" : step.n === "[]" ? "this[]" : step.n)); end.hit = hit; end.from = undefined;
      const { member } = hit, env = new Map(hit.env);
      member.g?.forEach(({ n }, index) => { const type = step.a?.[index]; if (type) env.set(n, seen(type)); });
      hit.env = env;
      if (!member.t) return undefined;
      const result = this.value(this.closed(this.seenIn(hit.file, hit.type, member.t, env), member));
      // A property that holds a function, and is called.
      return step.c >= 0 && member.c < 0 && step.n !== "[]" ? result && this.called(result) : result;
    };
    const ask = (from: Real, step: CsStep, exact = false): Value | null => {
      if (!from.known || from.d) return null;
      const outside: Real[] = [], name = step.n === "[]" ? "this[]" : bare(step.n), hit = this.member(from.known, from.args, name, step.c, true, outside) ?? (exact || step.c >= 0 && !from.fixed && this.extension(chain, file, space, from, step) ? undefined : this.member(from.known, from.args, name, step.c, false, []));
      if (hit) { const result = reach(hit, step); return step.n === "new" ? from : result; }
      if (exact) return null;
      for (const up of outside) { const inner = this.library(up, step); if (inner) return inner; }
      return null;
    };
    for (const step of [chain, ...steps]) for (const item of step.a ?? []) this.mention(seen(item), into);
    if (chain.k === "mention") { this.mention(seen(chain.t!), into); return undefined; }
    if (chain.k === "typed") value = this.value(seen(chain.t!.x ? { ...chain.t!, n: this.find(file, space, chain.in, `${bare(chain.t!.n)}Attribute`) ? `${bare(chain.t!.n)}Attribute` : chain.t!.n } : chain.t!));
    else if (chain.k === "new") { const t = chain.t!; value = this.value(seen(t.x && this.find(file, space, chain.in, `${bare(t.n)}Attribute`) ? { ...t, n: `${bare(t.n)}Attribute` } : t)); if (value) { end.from = value; end.step = { n: "new", c: chain.c! }; ask(value, end.step, true); } }
    else if (chain.k === "param") { const call: Last = {}; this.follow(file, chain.of!, new Set(), depth + 1, call); value = this.given(call, chain.p!, depth + 1); }
    else if (chain.k === "this") value = own(chain.in);
    else if (chain.k === "base") {
      const here = own(chain.in)?.known, [first] = steps;
      for (const parent of here ? this.supers(here) : []) { const up = this.value(parent); if (!up) continue; const result = first && ask(up, first, first.n === "new"); if (first && result !== null) { value = result; steps = steps.slice(1); break; } value ??= up; }
    } else {
      const step: CsStep = { n: chain.n!, c: chain.k === "call" ? chain.c! : -1, ...(chain.a ? { a: chain.a } : {}) };
      let done = false;
      for (let path = chain.in; !done && path; path = above(path)) {
        const here = own(path); if (!here) continue;
        const [next] = steps, hit = next && step.c < 0 ? this.member(here.known!, here.args, bare(step.n), -1, true, []) : undefined;
        // `Color.Red` in a class that has a property `Color` of the type `Color`: a part of the type itself means the type.
        if (hit && hit.member.t && bare(last(hit.member.t.n)) === step.n) { const type = this.value(this.seenIn(hit.file, hit.type, hit.member.t, hit.env)), part = type?.known && this.member(type.known, type.args, bare(next!.n), next!.c, true, []); if (part?.member.fixed) break; }
        const result = ask(here, step); if (result !== null) { value = result; done = true; }
      }
      if (!done) for (const item of [...this.files.get(file)!.usings, ...this.everywhere]) if (item.fixed) { const owner = this.named(item.path, file) ?? this.find(file, space, "", item.path), before = into.size, result = owner && ask({ d: 0, known: owner, name: "", args: [] }, step); if (owner && (into.size > before || result)) { value = result ?? undefined; done = true; break; } }
      if (!done && chain.k === "name") {
        // Not a value, so it is a type or the start of a namespace.
        const names = [chain.n!]; for (const next of steps) { if (next.c !== -1 || !/^[\p{L}_]/u.test(next.n)) break; names.push(next.n); }
        for (let length = 1; length <= names.length; length += 1) {
          const known = this.find(file, space, chain.in, names.slice(0, length).join("."));
          if (!known) continue;
          for (const id of this.ids(known)) into.add(id);
          value = { d: 0, known, name: last(known.path), args: (steps[length - 2]?.a ?? chain.a ?? []).map(seen), fixed: true }; steps = steps.slice(length - 1); break;
        }
        if (!value) return undefined;
      }
    }
    for (const step of steps) {
      if (value?.known && !value.d && step.c === -1) { const inner = this.inside(value.known, step.n); if (inner && !value.known.all.some(({ type }) => type.members.has(step.n))) { for (const id of this.ids(inner)) into.add(id); value = { d: 0, known: inner, name: step.n, args: (step.a ?? []).map(seen), fixed: true }; continue; } }
      const from = value; end.hit = undefined; end.from = from; end.step = step;
      let result: Value | null = from ? ask(from, step) : null;
      if (result === null && end.hit) result = undefined;
      if (result !== null && (result || end.hit)) { value = result ?? undefined; continue; }
      if (step.c >= 0 && step.n !== "[]" && !(from?.fixed)) { const hit = this.extension(chain, file, space, from, step); if (hit) { value = reach(hit, step); continue; } }
      const to = step.to ? this.follow(file, step.to, into, depth + 1) : undefined;
      end.from = from; end.step = step;
      value = from && this.library(from, step, to);
    }
    return value;
  }
  /** What a function gives back when it is called. */
  private called(value: Real): Value {
    if (value.known) { const [made] = value.known.all, call = made?.type.members.get("Invoke")?.[0]; return call?.t && this.value(this.seenIn(made.file, made.type, call.t, this.envOf(value.known, value.args))); }
    return /^Func`/.test(value.name) ? this.value(value.args[value.args.length - 1]) : undefined;
  }
  /** One item of a list, a map or another collection. */
  private element(value: Value): Value {
    if (!value) return undefined;
    if (value.d) return { ...value, d: value.d - 1 };
    if (value.known) { for (const up of this.outsideOf(value)) if (up.args.length) return this.element(up); return undefined; }
    if (MAPS.test(value.name)) return { d: 0, name: "KeyValuePair`2", args: value.args };
    if (TASK.test(value.name) || FUNCTION.test(value.name)) return undefined;
    return this.value(value.args[value.args.length - 1]);
  }
  private many(value: Value): Value { return value && { d: 0, name: "IEnumerable`1", args: [this.held(value)] }; }
  /** What the best-known types of the platform give back. Everything else from outside stays unknown. */
  private library(from: Real, step: CsStep, to?: Value): Value {
    const { args } = from, end = args[args.length - 1], part = /^#(\d)$/.exec(step.n);
    if (part) return from.name === "(" || from.name === "KeyValuePair`2" ? this.value(args[Number(part[1])]) : undefined;
    if (from.name === "(" && !from.d) { const at = /^Item(\d)$/.exec(step.n) ? Number(step.n.slice(4)) - 1 : from.m?.indexOf(step.n) ?? -1; return at >= 0 ? this.value(args[at]) : undefined; }
    if (step.n === "await") return TASK.test(from.name) ? this.value(end) : undefined;
    if (step.n === "ConfigureAwait" || step.n === "GetAwaiter") return from;
    if (step.n === "Value" && from.known) return from;
    if (step.n === "Clone" && from.d) return undefined;
    if (step.n === "Invoke") return this.called(from);
    if (step.n === "Select") return this.many(to);
    if (step.n === "SelectMany") return this.many(this.element(to));
    if (step.n === "OfType" || step.n === "Cast") return undefined;
    if (step.n === "[]") return from.d ? { ...from, d: from.d - 1 } : MAPS.test(from.name) ? this.value(end) : this.element(from);
    if (step.n === "GroupBy" || step.n === "ToLookup") return this.many(this.many(this.element(from)));
    if (step.n === "Chunk") return this.many(this.many(this.element(from)));
    if (SAME.has(step.n)) return from.d || MAPS.test(from.name) || from.known ? this.many(this.element(from)) : from;
    if (ELEMENT.has(step.n)) { const one = this.element(from); return step.n.endsWith("Async") ? one && { d: 0, name: "Task`1", args: [this.held(one)] } : one; }
    if (!end) return undefined;
    if (step.n === "Values") return this.many(this.value(end));
    if (step.n === "Keys") return this.many(this.value(args[0]));
    if (step.n === "Key") return this.value(args[0]);
    if (LAST.has(step.n)) return this.value(end);
    return undefined;
  }

  /** The definitions that one definition uses, as `file\0name`. */
  uses(file: string, name: string): Set<string> {
    const facts = this.files.get(file)!, chains = facts.chains.get(name);
    if (!chains) return new Set();
    return answered(facts, this.project, name, into => { for (const chain of chains) this.follow(file, chain, into, 0); });
  }
}
