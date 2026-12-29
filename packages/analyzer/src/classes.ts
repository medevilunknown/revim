// Which part of a class uses which other one, in Java. Reads its own tokens, declarations and scopes, and carries types along. Nothing is executed.
import { digest } from "./facts.js";
import type { Definition, Flow } from "./uses.js";

/** A type as written: name, arguments and how many `[]`. */
export interface Type { n: string; a?: Type[]; d?: number }
/** `.name`, with the number of arguments when it is called. `-1` reads a field, `-2` is `X::name`. `[]` takes an element, and `@0` what a loop or a lambda gets from a collection. */
interface Step { n: string; c: number; /** What a function that is handed over gives back, as in `map(x -> x.price)`. */ to?: Chain }
/** Where a value comes from, and what is asked of it. */
export interface Chain { /** The declared type around it, as `Outer.Inner`. */ in: string; k: "mention" | "typed" | "name" | "call" | "new" | "this" | "super"; t?: Type; n?: string; c?: number; s: Step[]; /** Types of the anonymous classes around it, innermost first. */ anon?: Type[]; /** What a `switch` looks at, for the name after `case`. */ of?: Chain }
export interface Member { c: number; many?: boolean; t?: Type; /** The types of its parameters, whether it has no body and whether it is private: what Kotlin needs to know. */ p?: Type[]; bare?: true; hidden?: true }
export interface ClassType { path: string; params: Array<{ n: string; t?: Type }>; supers: Type[]; members: Map<string, Member[]>; nested: Set<string>; /** An interface. */ face?: true; /** For a class written in Kotlin: which definition stands behind it, and behind the names that Java uses. */ ids?: { own?: string; of: Map<string, string> } }
export interface ClassFacts { package: string; imports: Array<{ path: string; star: boolean; fixed: boolean }>; types: Map<string, ClassType>; chains: Map<string, Chain[]>; /** A digest of everything here that other files can notice. */ shape: string }

type Kind = 0 | 1 | 2; // name, literal, operator
export interface Tokens { text: string[]; kind: Kind[]; line: number[]; jump: number[] }
const WORD = /[\p{ID_Start}_$][\p{ID_Continue}$]*/uy, NUMBER = /\.?\d(?:[\w.]|(?<=[eEpP])[+-])*/y, BLOCK = /"""[ \t\f]*\r?\n(?:[^"\\]|\\[^]|"(?!""))*"""/y, STRING = /"(?:[^"\\\n]|\\.)*"/y, CHAR = /'(?:[^'\\\n]|\\.[^'\n]*)'/y, OPERATOR = /->|::|\.\.\.|&&|\|\||[=!<+\-*/%&|^]=|\+\+|--|[^\s]/uy;
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Undefined when a bracket, a string or a comment does not close. */
export function javaTokens(content: string): Tokens | undefined {
  const text: string[] = [], kind: Kind[] = [], lines: number[] = [], jump: number[] = [], open: number[] = [];
  let at = 0, line = 1;
  const take = (rule: RegExp) => { rule.lastIndex = at; return rule.exec(content)?.[0]; };
  const put = (value: string, of: Kind) => {
    if (of === 2) { if ("([{".includes(value)) open.push(text.length); else if (value in PAIRS) { const from = open.pop(); if (from === undefined || text[from] !== PAIRS[value]) return false; jump[from] = text.length; jump[text.length] = from; } }
    text.push(value); kind.push(of); lines.push(line); at += value.length; return true;
  };
  while (at < content.length) {
    const char = content[at];
    if (char === "\n") { line += 1; at += 1; continue; }
    if (/\s|\ufeff/.test(char)) { at += 1; continue; }
    if (char === "/" && content[at + 1] === "/") { const end = content.indexOf("\n", at); at = end < 0 ? content.length : end; continue; }
    if (char === "/" && content[at + 1] === "*") { const end = content.indexOf("*/", at + 2); if (end < 0) return undefined; for (let next = at; (next = content.indexOf("\n", next)) >= 0 && next < end; next += 1) line += 1; at = end + 2; continue; }
    if (char === '"' || char === "'") {
      const found = char === "'" ? take(CHAR) : content.startsWith('"""', at) ? take(BLOCK) : take(STRING);
      if (!found || !put(found, 1)) return undefined;
      for (let next = 0; (next = found.indexOf("\n", next)) >= 0; next += 1) line += 1;
      continue;
    }
    const word = take(WORD);
    if (word) { put(word, 0); continue; }
    const number = /[\d.]/.test(char) ? take(NUMBER) : undefined;
    if (number && !put(number, 1) || !number && !put(take(OPERATOR)!, 2)) return undefined;
  }
  return open.length ? undefined : { text, kind, line: lines, jump };
}

const KEYWORDS = new Set("abstract assert break case catch class const continue default do else enum extends final finally for goto if implements import instanceof interface native new package private protected public return static strictfp super switch synchronized this throw throws transient try void volatile while true false null".split(" "));
const PRIMITIVE = new Set("boolean byte char double float int long short void".split(" "));
const MODIFIERS = new Set("public private protected static final abstract native synchronized transient volatile strictfp default sealed".split(" "));
/** Longest chain and deepest nesting that is followed. Real code stays far below. */
const MAX_STEPS = 40, MAX_DEFINITIONS = 5000;
export const MAX_DEPTH = 12;
type Local = Chain | null;
/** Steps of a chain with those handed over inside it, so that chains built from each other cannot grow without end. */
const WEIGHTS = new WeakMap<Chain, number>();
const weight = (chain: Chain): number => { let found = WEIGHTS.get(chain); if (found === undefined) WEIGHTS.set(chain, found = chain.s.reduce((sum, step) => sum + 1 + (step.to ? weight(step.to) : 0), 1)); return found; };
interface Scope { until: number; names: Map<string, Local>; anon?: Type }
export interface Part<C = Chain> { name: string; line: number; spans: Array<[number, number]>; chains: Map<string, C> }

export function readJavaFlow(content: string): Flow | undefined {
  const read = javaTokens(content);
  if (!read) return undefined;
  const { text, kind, line, jump } = read, size = text.length;
  const facts: ClassFacts = { package: "", imports: [], types: new Map(), chains: new Map(), shape: "" }, parts = new Map<string, Part>();
  const word = (at: number) => at < size && kind[at] === 0 && (!KEYWORDS.has(text[at]) || false), is = (at: number, value: string) => text[at] === value && kind[at] !== 1;

  /** Behind the annotations that stand here, as in `int @Nullable []`. */
  const afterMarks = (from: number): number => { let at = from; while (is(at, "@") && word(at + 1)) { at += 2; while (is(at, ".") && word(at + 1)) at += 2; if (is(at, "(")) at = jump[at] + 1; } return at; };
  /** A type that starts here, and where it ends. */
  const typeAt = (from: number, depth = 0): { t: Type; end: number } | undefined => {
    let at = from;
    at = afterMarks(at);
    if (depth > MAX_DEPTH) return undefined;
    if (is(at, "?")) { if (is(at + 1, "extends")) return typeAt(at + 2, depth + 1); if (is(at + 1, "super")) { const end = typeAt(at + 2, depth + 1)?.end; return end === undefined ? undefined : { t: { n: "?" }, end }; } return { t: { n: "?" }, end: at + 1 }; }
    if (kind[at] !== 0 || at >= size || !PRIMITIVE.has(text[at]) && !word(at)) return undefined;
    let name = text[at], args: Type[] | undefined, dims = 0; at += 1;
    for (;;) {
      if (is(at, "<")) {
        args = []; at += 1;
        while (!is(at, ">")) { const one = typeAt(at, depth + 1); if (!one) return undefined; args.push(one.t); at = one.end; while (is(at, "&")) { const more = typeAt(at + 1, depth + 1); if (!more) return undefined; at = more.end; } if (is(at, ",")) at += 1; else if (!is(at, ">")) return undefined; }
        at += 1;
      }
      const next = is(at, ".") ? afterMarks(at + 1) : 0;
      if (next && word(next)) { name += `.${text[next]}`; at = next + 1; } else break;
    }
    if (is(at, "@")) { const next = afterMarks(at); if (is(next, "[") || is(next, "...")) at = next; }
    while (is(at, "[") && is(at + 1, "]")) { dims += 1; at += 2; }
    if (is(at, "...")) { dims += 1; at += 1; }
    return { t: { n: name, ...(args?.length ? { a: args } : {}), ...(dims ? { d: dims } : {}) }, end: at };
  };
  const typesAt = (from: number): { list: Type[]; end: number } => { const list: Type[] = []; let at = from; for (;;) { const one = typeAt(at); if (!one) break; list.push(one.t); at = one.end; if (!is(at, ",") && !is(at, "&") && !is(at, "|")) break; at += 1; } return { list, end: at }; };
  /** `<A, B extends C & D>` */
  const paramsAt = (from: number): { list: ClassType["params"]; end: number; all: Type[] } => {
    const list: ClassType["params"] = [], all: Type[] = [];
    if (!is(from, "<")) return { list, end: from, all };
    let at = from + 1;
    while (at < size && !is(at, ">")) {
      while (is(at, "@")) { at += 2; if (is(at, "(")) at = jump[at] + 1; }
      if (!word(at)) return { list, end: at, all };
      const n = text[at]; at += 1;
      if (is(at, "extends")) { const bounds = typesAt(at + 1); all.push(...bounds.list); at = bounds.end; list.push({ n, t: bounds.list[0] }); } else list.push({ n });
      // A list of bounds ends at a comma that starts the next parameter.
      if (is(at, ",")) at += 1; else if (!is(at, ">")) return { list, end: at, all };
    }
    return { list, end: at + 1, all };
  };
  /** Commas between the brackets that open here, outside every inner one. */
  const argumentsAt = (open: number): number[] => { const starts: number[] = [], end = jump[open]; if (end === open + 1) return starts; starts.push(open + 1); for (let at = open + 1; at < end; at += 1) { if (jump[at] > at) at = jump[at]; else if (is(at, ",") && kind[at] === 2) starts.push(at + 1); else if (is(at, "<") && kind[at - 1] === 0) { const type = typeAt(at - 1); if (type && type.end > at && (is(type.end, "::") || is(type.end, "(") || word(type.end) || is(type.end, ")"))) at = type.end - 1; } } return starts; };

  const define = (name: string, from: number, at: number): Part => { let part = parts.get(name); if (!part) parts.set(name, part = { name, line: line[at] ?? 1, spans: [], chains: new Map() }); part.spans.push([from, from]); return part; };
  const add = (part: Part, chain: Chain) => { const key = JSON.stringify(chain); if (!part.chains.has(key)) part.chains.set(key, chain); };

  /** Reads code from one place to another, for one definition. */
  const scan = (from: number, to: number, part: Part, inside: string, given: Array<[string, Local]>, generic: Map<string, Type | undefined>): void => {
    const scopes: Scope[] = [{ until: Infinity, names: new Map(given) }], anonymous = new Map<number, Type>(), marks = new Map<number, Type>(), receivers = new Map<number, Chain>(), labels = new Set<number>(), choices: Array<{ until: number; of: Local }> = [], opened: number[] = [];
    const plain = (type: Type, depth = 0): Type => generic.has(type.n) && depth < MAX_DEPTH ? { ...generic.get(type.n) ?? { n: "?" }, ...(type.d ? { d: type.d } : {}) } : type.a ? { ...type, a: type.a.map(item => plain(item, depth + 1)) } : type;
    const anon = () => { const list = scopes.flatMap(scope => scope.anon ?? []).reverse(); return list.length ? { anon: list } : {}; };
    const local = (name: string): Local | undefined => { for (let at = scopes.length - 1; at >= 0; at -= 1) { const found = scopes[at].names.get(name); if (found !== undefined) return found; } return undefined; };
    const mention = (type: Type) => { const t = plain(type); if (t.n !== "?" && !(PRIMITIVE.has(t.n) && !t.a) || t.a) add(part, { in: inside, k: "mention", t, s: [] }); };
    const put = (name: string, value: Local) => { scopes[scopes.length - 1].names.set(name, value); };
    const typed = (type: Type): Chain => ({ in: inside, k: "typed", t: plain(type), s: [] });
    const grown = (chain: Chain, ...steps: Step[]): Local => { const next = { ...chain, s: [...chain.s, ...steps] }; return weight(next) > MAX_STEPS ? null : next; };

    /** The steps after a value: `.a.b(…)[0]::c`. */
    const stepsAt = (from: number, base: Local, depth: number): { chain: Local; end: number } => {
      let at = from, chain = base;
      const add = (step: Step) => { if (chain) chain = grown(chain, step); };
      for (;;) {
        if (is(at, "[")) { add({ n: "[]", c: -1 }); at = jump[at] + 1; continue; }
        if (is(at, "::") ) { if (kind[at + 1] === 0) add(text[at + 1] === "new" ? { n: "new", c: -2 } : { n: text[at + 1], c: -2 }); return { chain, end: at + 2 }; }
        if (!is(at, ".")) return { chain, end: at };
        at += 1;
        if (is(at, "<")) { let level = 0; for (; at < size; at += 1) { if (is(at, "<")) level += 1; else if (is(at, ">") && --level === 0) break; } at += 1; }
        if (is(at, "new")) return { chain: null, end: at };
        if (kind[at] !== 0) return { chain: null, end: at };
        const name = text[at]; at += 1;
        if (is(at, "(")) { const starts = argumentsAt(at); if (chain) receivers.set(at, chain); const to = chain && starts.length === 1 && depth < MAX_DEPTH ? handed(starts[0], jump[at], chain, depth + 1) : undefined; add({ n: name, c: starts.length, ...(to ? { to } : {}) }); at = jump[at] + 1; }
        else add({ n: name, c: -1 });
      }
    };
    /** What a function that is handed over gives back, when it is as simple as `x -> x.a()` or `X::a`. */
    const handed = (from: number, end: number, receiver: Chain, depth: number): Chain | undefined => {
      const arrow = is(from, "(") ? jump[from] + 1 : from + 1, name = is(from, "(") ? from + 1 : from;
      if (is(arrow, "->") && word(name) && (name === from || jump[from] === name + 1)) {
        scopes.push({ until: end, names: new Map([[text[name], grown(receiver, { n: "@0", c: -1 })]]) });
        const found = valueAt(arrow + 1, depth); scopes.pop();
        return found && found.end === end && found.chain || undefined;
      }
      const found = word(from) ? valueAt(from, depth) : undefined, last = found?.chain?.s.at(-1);
      return found?.chain && found.end === end && last?.c === -2 ? found.chain : undefined;
    };
    /** The value that starts here: a name, a call, `new`, a cast or something in brackets. */
    const valueAt = (from: number, depth = 0): { chain: Local; end: number } | undefined => {
      if (depth > MAX_DEPTH) return undefined;
      if (is(from, "(")) {
        const close = jump[from], cast = typeAt(from + 1);
        if (cast && (is(cast.end, ")") || is(cast.end, "&")) && (kind[close + 1] === 0 && !is(close + 1, "instanceof") || kind[close + 1] === 1 || is(close + 1, "("))) { const value = valueAt(close + 1, depth + 1); return { chain: typed(cast.t), end: value?.end ?? close + 2 }; }
        const inner = valueAt(from + 1, depth + 1);
        return stepsAt(close + 1, inner?.end === close ? inner.chain : null, depth);
      }
      if (is(from, "new")) {
        const type = typeAt(from + 1);
        if (!type) return undefined;
        let at = type.end, dims = type.t.d ?? 0;
        if (is(at, "[")) { while (is(at, "[")) { dims += 1; at = jump[at] + 1; } return { chain: typed({ ...type.t, d: dims }), end: at }; }
        if (is(at, "{")) return { chain: typed(type.t), end: jump[at] + 1 };
        if (!is(at, "(")) return undefined;
        const c = argumentsAt(at).length; at = jump[at] + 1;
        if (is(at, "{")) { anonymous.set(at, plain(type.t)); at = jump[at] + 1; }
        return stepsAt(at, { in: inside, k: "new", t: plain(type.t), c, s: [] }, depth);
      }
      if (is(from, "this") || is(from, "super")) {
        const k = text[from] as "this" | "super", base: Chain = { in: inside, k, s: [], ...anon() };
        if (is(from + 1, "(")) return { chain: { ...base, s: [{ n: "new", c: argumentsAt(from + 1).length }] }, end: jump[from + 1] + 1 };
        return stepsAt(from + 1, base, depth);
      }
      if (kind[from] === 1) return text[from][0] === '"' ? stepsAt(from + 1, typed({ n: "java.lang.String" }), depth) : { chain: null, end: from + 1 };
      if (!word(from)) return undefined;
      if (is(from + 1, "(")) { const starts = argumentsAt(from + 1); return stepsAt(jump[from + 1] + 1, { in: inside, k: "call", n: text[from], c: starts.length, s: [], ...anon() }, depth); }
      // `Map.Entry<A, B>::getKey` and `Item[]::new`
      if (is(from + 1, "<") || is(from + 1, "[") && is(from + 2, "]")) { const type = typeAt(from); if (type && is(type.end, "::")) { mention(type.t); return stepsAt(type.end, typed(type.t), depth); } }
      const known = local(text[from]);
      if (known === undefined && generic.has(text[from])) return stepsAt(from + 1, null, depth);
      return stepsAt(from + 1, known === undefined ? { in: inside, k: "name", n: text[from], s: [], ...anon() } : known, depth);
    };
    /** Where the statement after `for (…)`, `try (…)` or `catch (…)` ends. */
    const statementEnd = (from: number): number => { for (let at = from; at < to; at += 1) { if (is(at, "{")) return jump[at]; if (is(at, "(") || is(at, "[")) at = jump[at]; else if (is(at, ";")) return at; } return to; };
    const lambdaEnd = (from: number): number => { if (is(from, "{")) return jump[from]; for (let at = from; at < to; at += 1) { if (jump[at] > at) at = jump[at]; else if (kind[at] === 2 && (jump[at] < at || is(at, ",") || is(at, ";"))) return at; } return to; };
    const lambda = (names: Array<{ n: string; t?: Type }>, arrow: number, first: number) => {
      const open = is(first - 1, "(") ? first - 1 : -1, receiver = receivers.get(open);
      scopes.push({ until: lambdaEnd(arrow + 1), names: new Map(names.map(({ n, t }, index) => [n, t && t.n !== "var" ? typed(t) : receiver ? grown(receiver, { n: `@${index}`, c: -1 }) : null])) });
    };

    for (let at = from; at < to; at += 1) {
      while (scopes.length > 1 && scopes[scopes.length - 1].until < at) scopes.pop();
      while (opened.length && jump[opened[opened.length - 1]] < at) opened.pop();
      if (kind[at] === 1) { if (is(at + 1, ".")) { const value = valueAt(at); if (value?.chain?.s.length) add(part, value.chain); } continue; }
      const token = text[at];
      if (kind[at] === 2) {
        if (jump[at] > at) opened.push(at);
        if (token === "{") { const type = anonymous.get(at); scopes.push({ until: jump[at], names: new Map(), ...(type ? { anon: type } : {}) }); }
        else if (token === "(") {
          const close = jump[at];
          if (is(close + 1, "->") && !labels.has(close + 1)) {
            const names: Array<{ n: string; t?: Type }> = [];
            for (const start of argumentsAt(at)) { let spot = start; while (is(spot, "final")) spot += 1; if (word(spot) && (is(spot + 1, ",") || spot + 1 === close)) names.push({ n: text[spot] }); else { const type = typeAt(spot); if (type && word(type.end)) { if (type.t.n !== "var") mention(type.t); names.push({ n: text[type.end], t: type.t }); } } }
            lambda(names, close + 1, at); at = close; continue;
          }
          const cast = typeAt(at + 1);
          if (cast && (is(cast.end, ")") || is(cast.end, "&")) && !(kind[at - 1] === 0 && word(at - 1)) && (kind[close + 1] === 0 && !is(close + 1, "instanceof") || kind[close + 1] === 1 || is(close + 1, "("))) { for (const type of typesAt(at + 1).list) mention(type); at = close; continue; }
          if (is(close + 1, ".") || is(close + 1, "[") || is(close + 1, "::")) { if (!(kind[at - 1] === 0 && word(at - 1)) && !is(at - 1, ">")) { const value = valueAt(at); if (value?.chain?.s.length) add(part, value.chain); } }
        } else if (token === "@" && word(at + 1)) {
          const type = typeAt(at + 1);
          if (type) { mention({ n: type.t.n }); if (is(type.end, "(")) { marks.set(type.end, type.t); at = type.end - 1; } else at = type.end - 1; }
        }
        continue;
      }
      if (is(at - 1, ".") || is(at - 1, "::")) continue;
      if (token === "switch" && is(at + 1, "(")) { const close = jump[at + 1], value = valueAt(at + 2); if (is(close + 1, "{")) choices.push({ until: jump[close + 1], of: value?.end === close ? value.chain : null }); continue; }
      if (token === "case") {
        while (choices.length && choices[choices.length - 1].until < at) choices.pop();
        // Names behind `case` mean the constants of what the `switch` looks at.
        const of = choices.at(-1)?.of; let spot = at + 1;
        while (word(spot) && (is(spot + 1, ",") || is(spot + 1, ":") || is(spot + 1, "->"))) { if (local(text[spot]) === undefined) add(part, { in: inside, k: "name", n: text[spot], s: [], ...(of ? { of } : {}) }); if (!is(spot + 1, ",")) { labels.add(spot + 1); break; } spot += 2; }
        if (labels.has(spot + 1)) { at = spot; continue; }
      }
      if (token === "case") { for (let spot = at + 1; spot < to; spot += 1) { if (jump[spot] > spot) spot = jump[spot]; else if (is(spot, "->") || is(spot, ":")) { labels.add(spot); break; } } continue; }
      if (token === "for" || token === "try" || token === "catch") { if (is(at + 1, "(")) scopes.push({ until: statementEnd(jump[at + 1] + 1), names: new Map() }); if (token === "catch" && is(at + 1, "(")) { let spot = at + 2; while (is(spot, "final")) spot += 1; const types = typesAt(spot); types.list.forEach(mention); if (word(types.end)) put(text[types.end], types.list.length === 1 ? typed(types.list[0]) : null); at = types.end; } continue; }
      if (token === "class" || token === "interface" || token === "enum" || token === "record" && word(at + 1) && (is(at + 2, "(") || is(at + 2, "<"))) { if (word(at + 1)) { put(text[at + 1], null); at += 1; } continue; }
      if (token === "new") { const type = typeAt(at + 1), value = type && valueAt(at); if (type) mention(type.t); if (value?.chain && value.chain.k === "new") add(part, value.chain); if (type) at = type.end - 1; continue; }
      if (token === "this" || token === "super") { const value = valueAt(at); if (value?.chain?.s.length) add(part, value.chain); continue; }
      if (!word(at) && !PRIMITIVE.has(token)) continue;
      if (is(at + 1, "->") && !labels.has(at + 1)) { lambda([{ n: token }], at + 1, at); continue; }
      // `value = …` between the brackets of an annotation names a part of the annotation.
      const mark = opened.length ? marks.get(opened[opened.length - 1]) : undefined;
      if (mark && is(at + 1, "=")) { add(part, { in: inside, k: "typed", t: mark, s: [{ n: token, c: 0 }] }); continue; }
      const type = is(at - 1, "@") ? undefined : typeAt(at);
      if (type && word(type.end) && (is(at - 1, "instanceof") || is(at - 1, "final") && is(at - 2, "instanceof") || [";", "=", ",", ")", ":", "->", "(", "["].some(next => is(type.end + 1, next)) || is(type.end + 1, "&&"))) {
        const name = text[type.end], next = type.end + 1;
        if (token !== "var") mention(type.t);
        if (is(next, "(")) { // A method of an anonymous or local class.
          scopes.push({ until: statementEnd(jump[next] + 1), names: new Map() }); at = type.end; continue;
        }
        if (token === "var" && !type.t.a && type.t.n === "var") {
          const value = is(next, "=") || is(next, ":") ? valueAt(next + 1) : undefined, ends = value && (is(value.end, ";") || is(value.end, ")") || is(value.end, ","));
          put(name, value?.chain && ends ? is(next, ":") ? grown(value.chain, { n: "@0", c: -1 }) : value.chain : null);
        } else {
          put(name, typed(type.t));
          // `Item a = f(), b;`
          if (opened.length === 0 || text[opened[opened.length - 1]] === "{") for (let spot = next; spot < to && !is(spot, ";"); spot += 1) { if (jump[spot] > spot) spot = jump[spot]; else if (jump[spot] < spot) break; else if (is(spot, ",") && word(spot + 1) && [",", ";", "=", "["].some(end => is(spot + 2, end))) put(text[spot + 1], typed(type.t)); }
        }
        at = type.end; continue;
      }
      // `Map<String, Item>` in a place where only a type can stand, such as `throws` or `instanceof List<Item>`.
      if (type && (PRIMITIVE.has(token) || is(at - 1, "instanceof") || is(at - 1, "extends") || is(at - 1, "implements") || type.t.a && (is(type.end, "::") || is(type.end, "{") || is(type.end, "(")))) { if (!PRIMITIVE.has(token) || type.t.a) mention(type.t); if (is(type.end, "::")) { const value = stepsAt(type.end, typed(type.t), 0); if (value.chain) add(part, value.chain); } at = type.end - 1; continue; }
      const value = valueAt(at);
      if (value?.chain && !(value.chain.k === "typed" && !value.chain.s.length)) add(part, value.chain);
    }
  };

  const NONE = new Map<string, Type | undefined>();
  /** Annotations and modifiers in front of a declaration. */
  const skipModifiers = (from: number): number => { let at = from; for (;;) { if (is(at, "@") && word(at + 1) || is(at, "@") && kind[at + 1] === 0 && !is(at + 1, "interface")) { at += 2; while (is(at, ".")) at += 2; if (is(at, "(")) at = jump[at] + 1; } else if (kind[at] === 0 && MODIFIERS.has(text[at]) && !(text[at] === "sealed" && is(at + 1, "("))) at += 1; else if (is(at, "non") && is(at + 1, "-") && is(at + 2, "sealed")) at += 3; else return at; } };
  const opensType = (at: number) => is(at, "class") || is(at, "interface") || is(at, "enum") || is(at, "@") && is(at + 1, "interface") || is(at, "record") && word(at + 1) && (is(at + 2, "(") || is(at + 2, "<"));
  const parameters = (open: number, part: Part, inside: string, generic: Map<string, Type | undefined>): { names: Array<[string, Local]>; types: Array<{ n: string; t: Type }>; many: boolean } => {
    const names: Array<[string, Local]> = [], types: Array<{ n: string; t: Type }> = []; let many = false;
    const plain = (type: Type): Type => generic.has(type.n) ? { ...generic.get(type.n) ?? { n: "?" }, ...(type.d ? { d: type.d } : {}) } : type.a ? { ...type, a: type.a.map(plain) } : type;
    for (const start of argumentsAt(open)) { const first = skipModifiers(start), type = typeAt(first); if (!type) continue; scan(start, first, part, inside, [], generic); mentionIn(part, inside, plain(type.t)); if (is(type.end - 1, "...")) many = true; if (word(type.end)) { const t = plain(is(type.end + 1, "[") ? { ...type.t, d: (type.t.d ?? 0) + 1 } : type.t); names.push([text[type.end], { in: inside, k: "typed", t, s: [] }]); types.push({ n: text[type.end], t }); } }
    return { names, types, many };
  };
  const mentionIn = (part: Part, inside: string, t: Type) => { if (!PRIMITIVE.has(t.n) && t.n !== "?" || t.a) add(part, { in: inside, k: "mention", t, s: [] }); };

  /** A class, interface, enum, record or annotation. Gives back where it ends. */
  const typeDeclaration = (from: number, start: number, outer: string, depth: number): number => {
    const form = is(start, "@") ? "annotation" : text[start], named = start + (form === "annotation" ? 2 : 1), name = text[named];
    if (!word(named) || depth > MAX_DEPTH) return size;
    const path = outer ? `${outer}.${name}` : name, [top, second] = path.split("."), info: ClassType = { path, params: [], supers: [], members: new Map(), nested: new Set(), ...(form === "interface" ? { face: true } : {}) };
    if (facts.types.has(path)) return size;
    facts.types.set(path, info);
    // Everything in a type inside a type belongs to that type, as one part of the one at the top.
    const own = define(second ? `${top}.${second}` : top, from, named), span = own.spans[own.spans.length - 1];
    const part = (member: string, first: number, at: number) => second ? own : define(`${top}.${member}`, first, at), close = (one: Part, end: number) => { if (one !== own) one.spans[one.spans.length - 1][1] = end; };
    const member = (key: string, value: Member) => { const list = info.members.get(key); if (list) list.push(value); else info.members.set(key, [value]); };
    scan(from, start, own, outer || path, [], NONE);
    const params = paramsAt(named + 1); info.params = params.list; params.all.forEach(type => mentionIn(own, path, type));
    let at = params.end;
    const fields: Array<[string, Local]> = [];
    if (form === "record" && is(at, "(")) {
      for (const first of argumentsAt(at)) {
        const spot = skipModifiers(first), type = typeAt(spot);
        if (!type || !word(type.end)) continue;
        const n = text[type.end], one = part(n, first, type.end);
        scan(first, spot, one, path, [], NONE); mentionIn(one, path, type.t); close(one, type.end + 1);
        member(n, { c: -1, t: type.t }); member(n, { c: 0, t: type.t }); fields.push([n, { in: path, k: "typed", t: type.t, s: [] }]);
      }
      at = jump[at] + 1;
    }
    while (at < size && !is(at, "{")) { if (is(at, "extends") || is(at, "implements") || is(at, "permits")) { const types = typesAt(at + 1); types.list.forEach(type => mentionIn(own, path, type)); if (!is(at, "permits")) info.supers.push(...types.list); at = Math.max(types.end, at + 1); } else at += 1; }
    if (at >= size) return size;
    const end = jump[at]; at += 1;
    const self: Type = { n: path.slice(path.lastIndexOf(".") + 1), ...(info.params.length ? { a: info.params.map(({ n }) => ({ n })) } : {}) };
    if (form === "enum") {
      member("values", { c: 0, t: { ...self, d: 1 } }); member("valueOf", { c: 1, t: self });
      while (at < end && !is(at, ";")) {
        const first = at; at = skipModifiers(at);
        if (!word(at)) { at += 1; continue; }
        const one = part(text[at], first, at); member(text[at], { c: -1, t: self });
        scan(first, at, one, path, [], NONE); at += 1;
        let c = 0;
        if (is(at, "(")) { c = argumentsAt(at).length; scan(at + 1, jump[at], one, path, [], NONE); at = jump[at] + 1; }
        add(one, { in: path, k: "new", t: self, c, s: [] });
        if (is(at, "{")) { scan(at, jump[at] + 1, one, path, [], NONE); at = jump[at] + 1; }
        close(one, at); if (is(at, ",")) at += 1;
      }
    }
    while (at < end) {
      if (is(at, ";")) { at += 1; continue; }
      const first = at; at = skipModifiers(at);
      if (opensType(at)) { const inner = text[at + (is(at, "@") ? 2 : 1)]; info.nested.add(inner); const after = typeDeclaration(first, at, path, depth + 1); if (after >= size) return size; at = after; continue; }
      if (is(at, "{")) { scan(at, jump[at] + 1, own, path, [], NONE); at = jump[at] + 1; continue; }
      const own_ = paramsAt(at), generic = new Map(own_.list.map(({ n, t }) => [n, t] as const)); at = own_.end;
      const making = is(at, name) && (is(at + 1, "(") || form === "record" && is(at + 1, "{"));
      const type = making ? undefined : typeAt(at), spot = making ? at : type?.end ?? -1;
      if (spot < 0 || !word(spot)) { at = first; while (at < end && !is(at, ";") && !is(at, "{")) at = jump[at] > at ? jump[at] + 1 : at + 1; at = is(at, "{") ? jump[at] + 1 : at + 1; continue; }
      const n = making ? "constructor" : text[spot];
      if (making || is(spot + 1, "(")) {
        const one = part(n, first, spot); own_.all.forEach(item => mentionIn(one, path, item));
        scan(first, own_.end, one, path, [], generic);
        if (type) mentionIn(one, path, generic.has(type.t.n) ? generic.get(type.t.n) ?? { n: "?" } : type.t);
        const taken = is(spot + 1, "(") ? parameters(spot + 1, one, path, generic) : { names: fields, types: [], many: false };
        at = is(spot + 1, "(") ? jump[spot + 1] + 1 : spot + 1;
        const back = type && generic.has(type.t.n) ? { ...generic.get(type.t.n) ?? { n: "?" }, ...(type.t.d ? { d: type.t.d } : {}) } : type?.t;
        const kept: Member = { c: taken.names.length, ...(taken.many ? { many: true } : {}), ...(back ? { t: back } : {}), ...(taken.types.length ? { p: taken.types.map(item => item.t) } : {}) }; member(making ? "new" : n, kept);
        if (is(at, "throws")) { const types = typesAt(at + 1); types.list.forEach(item => mentionIn(one, path, item)); at = types.end; }
        const head = at; while (at < end && !is(at, "{") && !is(at, ";")) at = jump[at] > at ? jump[at] + 1 : at + 1;
        if (is(at, ";")) kept.bare = true;
        if (is(head, "default")) { const stop = statementStop(head, end); scan(head + 1, stop, one, path, [], generic); at = stop; }
        if (is(at, "{")) { if (making && !is(at + 1, "this") && !is(at + 1, "super")) add(one, { in: path, k: "super", s: [{ n: "new", c: 0 }] }); scan(at, jump[at] + 1, one, path, taken.names, generic); at = jump[at]; }
        at += 1; close(one, at); continue;
      }
      const stop = statementStop(spot, end), starts = [spot], hidden = text.slice(first, spot).includes("private"); let angle = 0;
      for (let next = spot; next < stop; next += 1) { if (jump[next] > next) next = jump[next]; else if (is(next, "<") && typeAt(next - 1)?.end! > next) angle = typeAt(next - 1)!.end; else if (is(next, ",") && next >= angle && word(next + 1) && [",", ";", "=", "["].some(after => is(next + 2, after))) starts.push(next + 1); }
      starts.forEach((begin, index) => {
        const one = part(text[begin], first, begin), t = is(begin + 1, "[") ? { ...type!.t, d: (type!.t.d ?? 0) + 1 } : type!.t;
        scan(first, own_.end, one, path, [], NONE); mentionIn(one, path, type!.t); member(text[begin], { c: -1, t, ...(hidden ? { hidden } : {}) });
        scan(begin + 1, starts[index + 1] ?? stop, one, path, [], NONE); close(one, starts[index + 1] ?? stop);
      });
      at = stop + 1;
    }
    if (form === "class" && !info.members.has("new")) add(own, { in: path, k: "super", s: [{ n: "new", c: 0 }] });
    span[1] = end + 1;
    return end + 1;
  };
  const statementStop = (from: number, end: number): number => { let at = from; while (at < end && !is(at, ";")) at = jump[at] > at ? jump[at] + 1 : at + 1; return at; };

  for (let at = 0; at < size;) {
    const first = at; at = skipModifiers(at);
    if (is(at, "package") || is(at, "import")) {
      const own = text[at] === "package"; at += 1; const fixed = is(at, "static"); if (fixed) at += 1;
      let path = ""; while (at < size && !is(at, ";")) { path += text[at]; at += 1; }
      if (own) facts.package = path; else facts.imports.push({ path: path.replace(/\.\*$/, ""), star: path.endsWith(".*"), fixed });
      at += 1; continue;
    }
    if (opensType(at)) { at = typeDeclaration(first, at, "", 0); continue; }
    at = Math.max(at, first) + 1;
  }

  facts.shape = digest(JSON.stringify([facts.package, facts.imports, [...facts.types.values()].map(type => [type.path, type.params, type.supers, [...type.members], [...type.nested], type.face])]));
  return flowFrom(parts, text, facts);
}

/** The definitions of a file, from what was found in each part. */
export function flowFrom<C>(parts: Map<string, Part<C>>, text: string[], facts: { chains: Map<string, C[]> } & NonNullable<Flow["classes"]>): Flow {
  const flow: Flow = { definitions: [], bindings: {}, exports: {}, stars: [], classes: facts };
  const inner = [...parts.keys()].filter(name => name.includes("."));
  for (const part of [...parts.values()].slice(0, MAX_DEFINITIONS)) {
    const chains = [...part.chains.values()], whole = !part.name.includes(".");
    if (chains.length) facts.chains.set(part.name, chains);
    const uses = whole ? inner.filter(name => name.startsWith(`${part.name}.`)) : [];
    // The text of a type leaves out its parts, which speak for themselves.
    const taken = whole ? inner.filter(name => name.startsWith(`${part.name}.`)).flatMap(name => parts.get(name)!.spans).sort((a, b) => a[0] - b[0]) : [];
    const print: string[] = [];
    for (const [from, to] of part.spans) { let at = from; for (const [skip, until] of taken) { if (skip < at || skip >= to) continue; print.push(text.slice(at, skip).join(" ")); at = Math.max(at, until); } print.push(text.slice(at, to).join(" ")); }
    flow.definitions.push({ name: part.name, line: part.line, fingerprint: digest(print.join("\n")), uses: chains.length ? ["", ...uses] : uses } satisfies Definition);
  }
  return flow;
}

/** A type seen from a place: names in it mean what they mean there. */
interface Seen { t: Type; file: string; in: string; env?: Map<string, Seen> }
interface Known { file: string; package: string; type: ClassType; /** Other classes with the same name, as in a repository with several projects. */ twins?: Known[] }
/** A resolved value: a class of the project, or something from outside with its arguments. */
type Value = { d: number; known?: Known; name: string; args: Seen[] } | undefined;
const WRAPPED: Seen = { t: { n: "?" }, file: "", in: "" };
const SAME = new Set("stream parallelStream filter sorted distinct limit skip iterator listIterator descendingIterator toList subList reversed findFirst findAny min max spliterator unmodifiable sequential parallel onClose dropWhile takeWhile headSet tailSet subSet or whenComplete exceptionally".split(" "));
const ELEMENT = new Set("get next previous remove first last getFirst getLast removeFirst removeLast peek peekFirst peekLast poll pollFirst pollLast pop element orElse orElseThrow orElseGet orElseNull take join call getOrDefault put putIfAbsent computeIfAbsent compute merge replace nextElement elementAt getNow set reduce ceiling floor higher lower".split(" "));
const FUNCTIONS = new Set(["map", "flatMap", "mapToObj", "thenApply", "thenCompose"]);

/** What each file was found to use, and for which shape of the whole project. Editing the inside of a method changes no shape, so all other files keep their answer. */
const answers = new WeakMap<object, { project: string; uses: Map<string, Set<string>> }>();
export function answered(facts: object, project: string, name: string, find: (into: Set<string>) => void): Set<string> {
  let kept = answers.get(facts);
  if (kept?.project !== project) answers.set(facts, kept = { project, uses: new Map() });
  let into = kept.uses.get(name);
  if (!into) { find(into = new Set()); kept.uses.set(name, into); }
  return into;
}
/** Follows chains through every class of the project. */
export class ClassIndex {
  private readonly byName = new Map<string, Known>();
  private readonly packages = new Set<string>();
  private readonly files = new Map<string, ClassFacts>();
  private readonly found = new Map<string, Known | null>();
  private readonly project: string;
  constructor(files: Array<[string, ClassFacts]>) {
    this.project = files.length ? digest(files.map(([file, { shape }]) => `${file}\0${shape}`).join("\n")) : "";
    for (const [file, facts] of files) { this.files.set(file, facts); this.packages.add(facts.package); for (const type of facts.types.values()) { const name = facts.package ? `${facts.package}.${type.path}` : type.path; const first = this.byName.get(name), own = { file, package: facts.package, type }; if (first) (first.twins ??= []).push(own); else this.byName.set(name, own); } }
  }
  /** The class with this full name. Of several, the one whose folder is nearest. */
  private named(name: string, file: string): Known | undefined {
    const first = this.byName.get(name);
    if (!first?.twins) return first;
    const near = (known: Known) => { let same = 0; while (same < file.length && file[same] === known.file[same]) same += 1; return same === file.length ? Infinity : file.lastIndexOf("/", same - 1); };
    let best = first, most = near(first);
    for (const twin of first.twins) { const value = near(twin); if (value > most) { best = twin; most = value; } }
    return best;
  }
  private at(file: string, path: string): Known | undefined { const facts = this.files.get(file), type = facts?.types.get(path); return type && { file, package: facts!.package, type }; }
  private inside(known: Known, name: string, seen = new Set<ClassType>()): Known | undefined {
    if (seen.has(known.type)) return undefined;
    seen.add(known.type);
    if (known.type.nested.has(name)) return this.at(known.file, `${known.type.path}.${name}`);
    for (const parent of known.type.supers) { const above = this.find(known.file, this.around(known.type.path), parent.n), result = above && this.inside(above, name, seen); if (result) return result; }
    return undefined;
  }
  private around(path: string) { const cut = path.lastIndexOf("."); return cut < 0 ? "" : path.slice(0, cut); }
  /** The class that a name means at a place. */
  find(file: string, where: string, name: string): Known | undefined {
    const key = `${file}\0${where}\0${name}`, before = this.found.get(key);
    if (before !== undefined) return before ?? undefined;
    this.found.set(key, null); // Classes that extend each other in a circle end here.
    const result = this.search(file, where, name.split("."));
    this.found.set(key, result ?? null);
    return result;
  }
  private search(file: string, where: string, names: string[]): Known | undefined {
    const facts = this.files.get(file);
    if (!facts) return undefined;
    const [first] = names, down = (start: Known | undefined, from: number): Known | undefined => { let at = start; for (let index = from; at && index < names.length; index += 1) at = this.inside(at, names[index]); return at; };
    for (let path = where; path; path = this.around(path)) { const here = this.at(file, path); if (!here) continue; if (path.slice(path.lastIndexOf(".") + 1) === first) return down(here, 1); const inner = this.inside(here, first); if (inner) return down(inner, 1); }
    const local = this.at(file, first); if (local) return down(local, 1);
    const single = facts.imports.find(item => !item.star && item.path.endsWith(`.${first}`) && (!item.fixed || this.qualified(item.path, file)));
    if (single) return down(this.qualified(single.path, file), 1);
    const near = this.named(facts.package ? `${facts.package}.${first}` : first, file); if (near) return down(near, 1);
    for (const item of facts.imports) if (item.star) { const outer = item.fixed ? this.qualified(item.path, file) : undefined, one = outer ? this.inside(outer, first) : this.named(`${item.path}.${first}`, file) ?? (this.byName.has(item.path) ? this.inside(this.named(item.path, file)!, first) : undefined); if (one) return down(one, 1); }
    for (let length = 2; length <= names.length; length += 1) { const whole = this.named(names.slice(0, length).join("."), file); if (whole) return down(whole, length); }
    return undefined;
  }
  private qualified(path: string, file: string): Known | undefined { const whole = this.named(path, file); if (whole) return whole; const cut = path.lastIndexOf("."), outer = cut > 0 ? this.qualified(path.slice(0, cut), file) : undefined; return outer && this.inside(outer, path.slice(cut + 1)); }

  private put(into: Set<string>, id: string | undefined): void { if (id) into.add(id); }
  private id(known: Known, member?: string): string | undefined { const { ids } = known.type; if (ids) { const name = member === undefined ? ids.own : ids.of.get(member) ?? ids.own; return name && `${known.file}\0${name}`; } const [top, second] = known.type.path.split("."); return `${known.file}\0${second ? `${top}.${second}` : member ? `${top}.${member}` : top}`; }
  private value(seen: Seen | undefined, depth = 0): Value {
    if (!seen || depth > MAX_DEPTH) return undefined;
    const { t, file, in: where, env } = seen, d = t.d ?? 0, held = env && this.values.get(env);
    if (held) return held;
    if (t.n === "?" || PRIMITIVE.has(t.n)) return undefined;
    const bound = env?.get(t.n);
    if (bound) { const inner = this.value(bound, depth + 1); return inner && { ...inner, d: inner.d + d }; }
    for (let path = where; path; path = this.around(path)) { const param = this.files.get(file)?.types.get(path)?.params.find(item => item.n === t.n); if (param) { if (!param.t) return undefined; const inner = this.value({ t: param.t, file, in: where }, depth + 1); return inner && { ...inner, d: inner.d + d }; } }
    const known = this.find(file, where, t.n), args = (t.a ?? []).map(item => ({ t: item, file, in: where, ...(env ? { env } : {}) }));
    return { d, ...(known ? { known } : {}), name: t.n, args };
  }
  private envOf(known: Known, args: Seen[]): Map<string, Seen> { return new Map(known.type.params.flatMap(({ n }, index) => args[index] ? [[n, args[index]] as const] : [])); }
  /** The member that a name means in a class or in one that it extends, and the type it has there. */
  private member(known: Known, args: Seen[], name: string, count: number, seen: Set<ClassType>, outside: Array<NonNullable<Value>>): { owner: Known; type?: Seen } | undefined {
    if (seen.has(known.type)) return undefined;
    seen.add(known.type);
    const list = known.type.members.get(name), env = this.envOf(known, args);
    if (list) {
      const kind = list.filter(item => count === -1 ? item.c === -1 : item.c >= 0), fits = count < 0 ? kind : kind.filter(item => item.c === count || item.many && count >= item.c - 1), one = fits[0] ?? (count === -2 ? list[0] : undefined);
      if (one) return { owner: known, ...(one.t ? { type: { t: one.t, file: known.file, in: known.type.path, env } } : {}) };
    }
    if (name === "new") return undefined;
    for (const parent of known.type.supers) {
      const above = this.value({ t: parent, file: known.file, in: this.around(known.type.path) || known.type.path, env });
      if (!above) continue;
      if (!above.known) { outside.push(above); continue; }
      const result = this.member(above.known, above.args, name, count, seen, outside);
      if (result) return result;
    }
    return undefined;
  }
  private mention(seen: Seen, into: Set<string>, depth = 0): void {
    if (depth > MAX_DEPTH) return;
    const names = seen.t.n.split(".");
    // `Outer.Inner` names both.
    for (let length = 1; length <= names.length; length += 1) { const known = this.find(seen.file, seen.in, names.slice(0, length).join(".")); if (known && !this.isParam(seen, names[0])) this.put(into, this.id(known)); }
    for (const item of seen.t.a ?? []) this.mention({ ...seen, t: item }, into, depth + 1);
  }
  private isParam(seen: Seen, name: string): boolean { for (let path = seen.in; path; path = this.around(path)) if (this.files.get(seen.file)?.types.get(path)?.params.some(item => item.n === name)) return true; return false; }

  /** Everything that a chain names, and what it is in the end. */
  private follow(file: string, chain: Chain, into: Set<string>, depth: number): Value {
    if (depth > MAX_DEPTH) return undefined;
    const seen = (t: Type): Seen => ({ t, file, in: chain.in });
    let value: Value, steps = chain.s;
    const self = (): Value => { const known = this.at(file, chain.in); return known && { d: 0, known, name: chain.in, args: known.type.params.map(({ n }) => seen({ n })) }; };
    const ask = (from: NonNullable<Value>, step: { n: string; c: number }): Value | null => {
      if (!from.known) return null;
      const outside: Array<NonNullable<Value>> = [], result = this.member(from.known, from.args, step.n, step.c, new Set(), outside);
      if (result) { this.put(into, this.id(result.owner, step.n === "new" ? "constructor" : step.n)); return step.n === "new" ? from : this.value(result.type); }
      for (const above of outside) { const inner = this.library(above, step); if (inner) return inner; }
      return null;
    };
    if (chain.k === "mention") { this.mention(seen(chain.t!), into); return undefined; }
    if (chain.k === "typed") value = this.value(seen(chain.t!));
    else if (chain.k === "new") { value = this.value(seen(chain.t!)); if (value) ask(value, { n: "new", c: chain.c! }); }
    else if (chain.k === "this") value = chain.anon ? this.value(seen(chain.anon[0])) : self();
    else if (chain.k === "super") {
      const here = chain.anon ? undefined : this.at(file, chain.in);
      if (chain.anon) value = this.value(seen(chain.anon[0]));
      else for (const parent of here?.type.supers ?? []) { const above = this.value({ t: parent, file, in: this.around(chain.in) || chain.in }); if (!above) continue; const [first] = steps, result = first && ask(above, first); if (first && result !== null) { value = result; steps = steps.slice(1); break; } value ??= above; }
    } else {
      const step = { n: chain.n!, c: chain.k === "call" ? chain.c! : -1 };
      let done = false;
      if (chain.of) { const from = this.follow(file, chain.of, new Set(), depth + 1); if (from?.known && !from.d) { ask(from, step); return undefined; } }
      for (const type of chain.anon ?? []) { const from = this.value(seen(type)), result = from && ask(from, step); if (result !== null && result !== undefined) { value = result; done = true; break; } if (result === undefined && from?.known && into.size && [...into].at(-1)!.endsWith(`.${step.n}`)) { done = true; break; } }
      for (let path = chain.in; !done && path; path = this.around(path)) { const known = this.at(file, path); if (!known) continue; const result = ask({ d: 0, known, name: path, args: known.type.params.map(({ n }) => ({ t: { n }, file, in: path })) }, step); if (result !== null) { value = result; done = true; } }
      if (!done) for (const item of this.files.get(file)!.imports) {
        if (!item.fixed || !item.star && !item.path.endsWith(`.${step.n}`)) continue;
        const owner = this.qualified(item.star ? item.path : this.around(item.path), file), result = owner && ask({ d: 0, known: owner, name: "", args: [] }, step);
        if (result !== null && result !== undefined || owner && result === undefined) { value = result ?? undefined; done = true; break; }
      }
      if (!done && chain.k === "name") {
        // Not a value, so it is a type or the start of a package.
        const names = [chain.n!]; for (const next of steps) { if (next.c !== -1 || !/^[\p{L}_$]/u.test(next.n)) break; names.push(next.n); }
        for (let length = 1; length <= names.length; length += 1) {
          const known = this.find(file, chain.in, names.slice(0, length).join("."));
          if (!known) continue;
          this.put(into, this.id(known)); value = { d: 0, known, name: names[length - 1], args: [] }; steps = steps.slice(length - 1); break;
        }
        if (!value) return undefined;
      }
    }
    for (const step of steps) {
      if (!value) { if (step.to) this.follow(file, step.to, into, depth + 1); return undefined; }
      if (step.n === "[]" || /^@\d$/.test(step.n) && value.d) { value = value.d ? { ...value, d: value.d - 1 } : undefined; continue; }
      if (value.d) { value = step.n === "clone" ? value : undefined; continue; }
      if (step.n === "this") continue;
      if (step.n === "super") { const from: NonNullable<Value> = value; value = from; continue; }
      if (step.n === "class") { value = undefined; continue; }
      if (value.known && step.c === -1) { const inner = this.inside(value.known, step.n); if (inner && !value.known.type.members.has(step.n)) { this.put(into, this.id(inner)); value = { d: 0, known: inner, name: step.n, args: [] }; continue; } }
      const result: Value | null = ask(value, step);
      if (result !== null) { value = result; continue; }
      const to = step.to ? this.follow(file, step.to, into, depth + 1) : undefined;
      value = this.library(value, step, to);
    }
    return value;
  }
  /** What the best-known collections of the platform give back. Everything else from outside stays unknown. */
  private library(from: NonNullable<Value>, step: { n: string; c: number }, to?: Value): Value {
    const { args } = from, last = args[args.length - 1];
    if (FUNCTIONS.has(step.n)) return to ? step.n === "flatMap" || step.n === "thenCompose" ? to : { d: 0, name: "Stream", args: [this.held(to)] } : undefined;
    if (!last) return undefined;
    const lambda = /^@(\d)$/.exec(step.n);
    if (lambda) return this.value(args[Math.min(Number(lambda[1]), args.length - 1)]);
    if (SAME.has(step.n)) return { ...from, d: 0 };
    if (step.n === "entrySet") return { d: 0, name: "Set", args: [this.held({ d: 0, name: "Entry", args })] };
    if (step.n === "values") return { d: 0, name: "Collection", args: [last] };
    if (step.n === "keySet" || step.n === "keys") return { d: 0, name: "Set", args: [args[0]] };
    if (["firstEntry", "lastEntry", "pollFirstEntry", "floorEntry", "ceilingEntry"].includes(step.n)) return { d: 0, name: "Entry", args };
    if (step.n === "getKey" || step.n === "firstKey" || step.n === "lastKey") return this.value(args[0]);
    if (step.n === "getValue" || ELEMENT.has(step.n)) return this.value(last);
    return undefined;
  }
  /** A resolved value as something that can stand between `<` and `>`. */
  private held(value: NonNullable<Value>): Seen { const key = "\u0001"; const env = new Map<string, Seen>(); const seen: Seen = { ...WRAPPED, t: { n: key }, env }; this.values.set(env, value); return seen; }
  private readonly values = new WeakMap<Map<string, Seen>, NonNullable<Value>>();

  /** The definitions that one definition uses, as `file\0name`. */
  uses(file: string, name: string): Set<string> {
    const facts = this.files.get(file)!, chains = facts.chains.get(name);
    if (!chains) return new Set();
    return answered(facts, this.project, name, into => { for (const chain of chains) this.follow(file, chain, into, 0); });
  }
}
