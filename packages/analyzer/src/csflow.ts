// Which part of a class uses which other one, in C#. Reads its own tokens, declarations and scopes. What the names mean is decided in `csindex.ts`. Nothing is executed.
import { MAX_DEPTH, flowFrom, type Part, type Tokens } from "./classes.js";
import { digest } from "./facts.js";
import type { Flow } from "./uses.js";

/** A type as written. Each part of the name ends in `` `2 `` when it takes two types. A tuple is called `(`, with the names of its parts in `m`. */
export interface CsType { n: string; a?: CsType[]; d?: number; m?: string[]; /** Written as an attribute, where `[Mark]` can mean `MarkAttribute`. */ x?: true }
/** `.name`, with the number of arguments when it is called, and `-1` when it is not. `[]` takes an element, `item` what a loop gets, `#0` the first part of a tuple, and `await` waits. */
export interface CsStep { n: string; c: number; a?: CsType[]; /** What a function that is handed over gives back. */ to?: CsChain }
export interface CsChain {
  /** The declared type around it. */ in: string;
  /** `param` is what a call hands to a function given to it, or puts in an `out` variable. */
  k: "mention" | "typed" | "name" | "call" | "new" | "this" | "base" | "param";
  t?: CsType; n?: string; c?: number; a?: CsType[]; of?: CsChain; /** Which argument of the call, and which parameter of the function, or -1. */ p?: [number, number]; s: CsStep[];
}
export interface CsMember { c: number; min?: number; many?: boolean; t?: CsType; p?: CsType[]; g?: Array<{ n: string; t?: CsType }>; fixed?: true; extends?: true }
export interface CsClass { path: string; space: string; form: string; params: Array<{ n: string; t?: CsType }>; supers: CsType[]; members: Map<string, CsMember[]>; nested: Set<string>; partial?: true }
export interface CsFacts { language: "csharp"; usings: Array<{ path: string; fixed?: true; everywhere?: true; alias?: string; t?: CsType }>; types: Map<string, CsClass>; chains: Map<string, CsChain[]>; shape: string }

const WORD = /@?[\p{ID_Start}_][\p{ID_Continue}]*/uy, NUMBER = /\.?\d(?:[\w]|\.(?=\d)|(?<=[eE])[+-](?=\d))*/y, CHAR = /'(?:[^'\\\n]|\\.[^'\n]*)'/y, TEXT = /"(?:[^"\\\n]|\\.)*"/y, VERBATIM = /@"(?:[^"]|"")*"/y, OPERATOR = /=>|\?\?=|\?\?|\.\.|&&|\|\||[=!<>+\-*/%&|^]=|\+\+|--|[^\s]/uy;
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
const KEYWORDS = new Set("abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while".split(" "));
const BUILTIN = new Set("bool byte char decimal double float int long object sbyte short string uint ulong ushort void".split(" "));
/** Words that are only keywords in some places. */
const CONTEXT = new Set("await yield when not and or nameof async with".split(" ")), QUERY = new Set("from where select orderby ascending descending group by into join on equals let".split(" "));
const MODIFIERS = new Set("public private protected internal static readonly sealed abstract virtual override async extern unsafe volatile new partial required ref const file fixed".split(" "));
const FORMS = new Set("class struct interface enum record delegate".split(" "));

/** What a condition such as `NET6_0_OR_GREATER && !DEBUG` says for a current .NET. Other names count as switched off. */
export function switchedOn(condition: string, defined = new Set<string>()): boolean {
  const words = condition.replace(/\/\/.*/, "").match(/\w+|&&|\|\||==|!=|[!()]/g) ?? []; let at = 0;
  const known = (name: string) => name === "true" || defined.has(name) || name === "NET" || name === "NETCOREAPP" || name === "NET8_0" || /^NET(?:[5-8]_0|COREAPP\d_\d)_OR_GREATER$/.test(name);
  const one = (depth: number): boolean => { const word = words[at++]; if (depth > 50) return false; if (word === "!") return !one(depth + 1); if (word === "(") { const value = either(depth + 1); at += 1; return value; } return known(word ?? ""); };
  const both = (depth: number): boolean => { let value = one(depth); while (words[at] === "&&" || words[at] === "==" || words[at] === "!=") { const sign = words[at++], next = one(depth); value = sign === "&&" ? value && next : (value === next) === (sign === "=="); } return value; };
  const either = (depth: number): boolean => { let value = both(depth); while (words[at] === "||") { at += 1; const next = both(depth); value = value || next; } return value; };
  return either(0);
}

/** Undefined when a bracket, a text or a comment does not close. The code inside `$"{…}"` follows its text in brackets. */
export function csharpTokens(content: string): Tokens | undefined {
  const text: string[] = [], kind: Tokens["kind"] = [], lines: number[] = [], jump: number[] = [], open: number[] = [], branches: boolean[] = [], defined = new Set<string>();
  let at = 0, line = 1, failed = false;
  const take = (rule: RegExp) => { rule.lastIndex = at; return rule.exec(content)?.[0]; };
  const go = (to: number) => { for (let next = at; (next = content.indexOf("\n", next)) >= 0 && next < to; next += 1) line += 1; at = to; };
  const put = (value: string, of: 0 | 1 | 2) => {
    if (of === 2) { if (value === "(" || value === "[" || value === "{") open.push(text.length); else if (value in PAIRS) { const from = open.pop(); if (from === undefined || text[from] !== PAIRS[value]) { failed = true; return; } jump[from] = text.length; jump[text.length] = from; } }
    text.push(value); kind.push(of); lines.push(line);
  };
  const lineEnd = (from: number) => { const end = content.indexOf("\n", from); return end < 0 ? content.length : end; };
  /** `#if` and its branches. `true` in the list means that a branch was already taken. */
  const directive = () => {
    let end = lineEnd(at), [, name = "", rest = ""] = /^#[ \t]*(\w*)(.*)/.exec(content.slice(at, end)) ?? [], skipping = false;
    if (name === "define") defined.add(rest.trim()); else if (name === "undef") defined.delete(rest.trim());
    else if (name === "if") { const on = switchedOn(rest, defined); branches.push(on); skipping = !on; }
    else if (name === "elif" || name === "else") { if (!branches.length) { failed = true; return; } skipping = true; }
    else if (name === "endif") { if (!branches.length) { failed = true; return; } branches.pop(); }
    go(end);
    for (let depth = 0; skipping;) {
      if (at >= content.length) { failed = true; return; }
      at += 1; line += 1; end = lineEnd(at);
      const found = /^\s*#[ \t]*(if|elif|else|endif)\b(.*)/.exec(content.slice(at, end));
      if (found) { [, name, rest] = found; if (name === "if") depth += 1; else if (name === "endif") { if (depth) depth -= 1; else { branches.pop(); skipping = false; } } else if (!depth && !branches[branches.length - 1] && (name === "else" || switchedOn(rest, defined))) { branches[branches.length - 1] = true; skipping = false; } }
      at = end;
    }
  };
  /** The code between the braces of a text. Stops at the closing brace, or at the `:` or `,` of a format. */
  const hole = (braces: number, depth: number): void => {
    const before = open.length;
    run(() => open.length === before && (content[at] === "}" || content[at] === ":" && content[at + 1] !== ":" || content[at] === "," && /^,\s*-?\w+\s*[:}]/.test(content.slice(at, at + 40))), depth + 1);
    while (!failed && at < content.length && content[at] !== "}") go(at + 1);
    if (content.slice(at, at + braces) !== "}".repeat(braces)) failed = true; else at += braces;
  };
  const interpolated = (depth: number): boolean => {
    const start = /^(?:\$+"{3,}|\$@?"|@\$")/.exec(content.slice(at, at + 40))?.[0];
    if (!start) return false;
    const quotes = start.length - start.indexOf('"'), raw = quotes > 2, braces = raw ? start.indexOf('"') : 1, exact = start.includes("@");
    put('""', 1); put("(", 2); at += start.length;
    for (let first = true; !failed;) {
      if (at >= content.length || !raw && !exact && content[at] === "\n") { failed = true; break; }
      if (content[at] === '"') { let run = 1; while (content[at + run] === '"') run += 1; if (raw ? run >= quotes : !(exact && run > 1)) { at += raw ? run : 1; break; } at += raw ? run : 2; continue; }
      if (!raw && !exact && content[at] === "\\") { at += 2; continue; }
      if (content[at] === "{") { let run = 1; while (content[at + run] === "{") run += 1; if (!raw && run > 1) { at += 2; continue; } if (run >= braces) { at += run; if (!first) put(",", 2); first = false; hole(braces, depth); continue; } at += run; continue; }
      go(at + 1);
    }
    put(")", 2); return true;
  };
  const run = (stop: () => boolean, depth: number): void => {
    if (depth > MAX_DEPTH) { failed = true; return; }
    while (!failed && at < content.length) {
      const char = content[at];
      if (/\s|\ufeff/.test(char)) { go(at + 1); continue; }
      if (stop()) return;
      if (char === "/" && content[at + 1] === "/") { at = lineEnd(at); continue; }
      if (char === "/" && content[at + 1] === "*") { const end = content.indexOf("*/", at + 2); if (end < 0) { failed = true; return; } go(end + 2); continue; }
      if (char === "#" && !/\S/.test(content.slice(content.lastIndexOf("\n", at - 1) + 1, at))) { directive(); continue; }
      if ((char === "$" || char === "@") && interpolated(depth)) continue;
      if (char === '"' || char === "'" || char === "@" && content[at + 1] === '"') {
        let found: string | undefined;
        if (content.startsWith('"""', at)) { const quotes = /^"+/.exec(content.slice(at, at + 200))![0], end = content.indexOf(quotes, at + quotes.length); if (end >= 0) { let stop_ = end + quotes.length; while (content[stop_] === '"') stop_ += 1; found = content.slice(at, stop_); } } else found = take(char === "'" ? CHAR : char === "@" ? VERBATIM : TEXT);
        if (!found) { failed = true; return; }
        put(char === "'" ? "'" : '"', 1); go(at + found.length); if (content.startsWith("u8", at)) at += 2; continue;
      }
      const word = take(WORD);
      if (word) { at += word.length; if (word === "global" && content.startsWith("::", at)) { at += 2; continue; } put(word[0] === "@" && !KEYWORDS.has(word.slice(1)) ? word.slice(1) : word, 0); continue; }
      const number = /[\d.]/.test(char) ? take(NUMBER) : undefined;
      if (number) { put("0", 1); at += number.length; continue; }
      const last = text.length - 1, ends = last >= 0 && (kind[last] === 1 || kind[last] === 0 && !KEYWORDS.has(text[last]) || text[last] === ")" || text[last] === "]" || text[last] === ">" || text[last] === "this" || text[last] === "}");
      // `a?.b`, `a?[0]`, `a::b` and `a->b` ask for a part as `a.b` does. `a!` only quietens a warning.
      if (char === "?" && content[at + 1] === "." && !/\d/.test(content[at + 2] ?? "")) { at += 1; continue; }
      if (char === "?" && content[at + 1] === "[" && ends) { at += 1; continue; }
      if (char === ":" && content[at + 1] === ":" || char === "-" && content[at + 1] === ">") { put(".", 2); at += 2; continue; }
      if (char === "!" && content[at + 1] !== "=" && ends && !/\s/.test(content[at - 1])) { at += 1; continue; }
      const sign = take(OPERATOR)!; put(sign, 2); at += sign.length;
    }
  };
  run(() => false, 0);
  return failed || open.length || branches.length ? undefined : { text, kind, line: lines, jump };
}

const MAX_STEPS = 40;
type Local = CsChain | null;
interface Scope { until: number; names: Map<string, Local>; /** The body of a function that is handed over. */ lambda?: true }
const WEIGHTS = new WeakMap<CsChain, number>();
const weight = (chain: CsChain): number => { let found = WEIGHTS.get(chain); if (found === undefined) WEIGHTS.set(chain, found = chain.s.reduce((sum, step) => sum + 1 + (step.to ? weight(step.to) : 0), 1 + (chain.of ? weight(chain.of) : 0))); return found; };
export const bare = (name: string) => name.replace(/`\d+/g, "");

export function readCsharpFlow(content: string): Flow | undefined {
  const read = csharpTokens(content);
  if (!read) return undefined;
  const { text, kind, line, jump } = read, size = text.length;
  const facts: CsFacts = { language: "csharp", usings: [], types: new Map(), chains: new Map(), shape: "" }, parts = new Map<string, Part<CsChain>>();
  const word = (at: number) => at < size && kind[at] === 0 && !KEYWORDS.has(text[at]), is = (at: number, value: string) => text[at] === value && kind[at] !== 1, any = (at: number, values: string[]) => kind[at] !== 1 && values.includes(text[at]);

  /** Whether `?` after a type belongs to it, as in `Item? x`, and does not start `a ? b : c`. */
  const nullable = (at: number) => any(at + 1, [">", ",", ")", "[", "]", ";", "?", "{", "=>"]) || is(at + 1, "this") || kind[at + 1] === 0 && word(at + 1) && (any(at + 2, ["=", ";", ",", ")", "{", "=>", "in", "."]) || is(at + 2, "(") && any(jump[at + 2] + 1, ["{", "=>", ";", "where"]) || is(at + 2, "<"));
  const typeAt = (from: number, depth = 0): { t: CsType; end: number } | undefined => {
    let at = from, name = "", args: CsType[] | undefined, names: string[] | undefined;
    if (depth > MAX_DEPTH) return undefined;
    while (is(at, "ref") || is(at, "readonly") || is(at, "scoped") && word(at + 1)) at += 1;
    if (is(at, "(")) {
      const close = jump[at]; args = []; names = []; name = "("; at += 1;
      while (at < close) { const one = typeAt(at, depth + 1); if (!one) return undefined; args.push(one.t); at = one.end; names.push(word(at) ? text[at++] : ""); if (is(at, ",")) at += 1; else if (at !== close) return undefined; }
      if (args.length < 2) return undefined; at = close + 1;
    } else {
      if (kind[at] !== 0 || at >= size || !BUILTIN.has(text[at]) && !word(at)) return undefined;
      const builtin = BUILTIN.has(text[at]); name = text[at]; at += 1;
      if (!builtin) for (;;) {
        if (is(at, "<")) {
          args = []; at += 1; let count = 1;
          if (any(at, [",", ">"])) { while (is(at, ",")) { count += 1; at += 1; } if (!is(at, ">")) return undefined; }
          else for (;;) { while (is(at, "in") || is(at, "out")) at += 1; if (is(at, "[")) at = jump[at] + 1; const one = typeAt(at, depth + 1); if (!one) return undefined; args.push(one.t); at = one.end; if (is(at, ",")) { at += 1; continue; } if (!is(at, ">")) return undefined; count = args.length; break; }
          name += `\`${count}`; at += 1;
        }
        if (is(at, ".") && word(at + 1)) { name += `.${text[at + 1]}`; args = undefined; at += 2; } else break;
      }
    }
    let dims = 0;
    for (;;) {
      if (is(at, "?") && nullable(at)) { at += 1; continue; }
      if (is(at, "*") && any(at + 1, [">", ")", "*", ","])) { at += 1; continue; }
      if (is(at, "[")) { let end = at + 1; while (is(end, ",")) end += 1; if (is(end, "]")) { dims += 1; at = end + 1; continue; } }
      break;
    }
    return { t: { n: name, ...(args?.length ? { a: args } : {}), ...(names ? { m: names } : {}), ...(dims ? { d: dims } : {}) }, end: at };
  };
  /** `<A, B>` behind a name in an expression, by the rule of the language: what follows decides. */
  const typeArguments = (at: number): { list: CsType[]; end: number } | undefined => {
    if (!is(at, "<")) return undefined;
    const list: CsType[] = []; let spot = at + 1;
    for (;;) { const one = typeAt(spot); if (!one) return undefined; list.push(one.t); spot = one.end; if (is(spot, ",")) { spot += 1; continue; } break; }
    return is(spot, ">") && any(spot + 1, ["(", ")", "]", "}", ":", ";", ",", ".", "?", "==", "!=", "|", "^", "&&", "||", "&", "[", "{"]) ? { list, end: spot + 1 } : undefined;
  };
  const generics = (from: number): { list: CsClass["params"]; end: number } => { const list: CsClass["params"] = []; if (!is(from, "<")) return { list, end: from }; let at = from + 1; while (at < size && !is(at, ">")) { if (is(at, "[")) { at = jump[at] + 1; continue; } if (word(at)) list.push({ n: text[at] }); at += 1; } return { list, end: at + 1 }; };
  /** `where T : Item, new()`, as often as it stands there. */
  const constraints = (from: number, list: CsClass["params"], each: (type: CsType) => void): number => {
    let at = from;
    while (is(at, "where") && word(at + 1) && is(at + 2, ":")) {
      const param = list.find(item => item.n === text[at + 1]); at += 3;
      for (;;) { if (is(at, "new")) at = jump[at + 1] + 1; else if (is(at, "class") || is(at, "struct") || is(at, "default")) at += is(at + 1, "?") ? 2 : 1; else { const type = typeAt(at); if (!type) break; each(type.t); if (param && !param.t && !["notnull", "unmanaged"].includes(type.t.n)) param.t = type.t; at = type.end; if (is(at, "?")) at += 1; } if (is(at, ",")) at += 1; else break; }
    }
    return at;
  };
  const argumentsAt = (open: number): number[] => { const starts: number[] = [], end = jump[open]; if (end === open + 1) return starts; starts.push(open + 1); for (let at = open + 1; at < end; at += 1) { if (jump[at] > at) at = jump[at]; else if (is(at, ",")) starts.push(at + 1); else if (is(at, "<") && kind[at - 1] === 0) { const type = typeAt(at - 1); if (type && type.end > at && (any(type.end, ["(", ")", ".", ",", "[", "{"]) || word(type.end))) at = type.end - 1; } } return starts.filter(start => start < end); };

  const define = (name: string, from: number, at: number): Part<CsChain> => { let part = parts.get(name); if (!part) parts.set(name, part = { name, line: line[at] ?? 1, spans: [], chains: new Map() }); part.spans.push([from, from]); return part; };
  const add = (part: Part<CsChain>, chain: CsChain) => { if (chain.k === "param" && !chain.s.length || chain.k === "typed" && !chain.s.length) return; const key = JSON.stringify(chain); if (!part.chains.has(key)) part.chains.set(key, chain); };
  type Generic = Map<string, CsType | undefined>;
  const plainIn = (type: CsType, generic: Generic, depth = 0): CsType => !generic.size ? type : generic.has(type.n) && depth < MAX_DEPTH ? { ...generic.get(type.n) ?? { n: "?" }, ...(type.d ? { d: type.d } : {}) } : type.a ? { ...type, a: type.a.map(item => plainIn(item, generic, depth + 1)) } : type;
  const mentionIn = (part: Part<CsChain>, inside: string, type: CsType, generic: Generic) => { const t = plainIn(type, generic); if (t.a || !BUILTIN.has(t.n) && t.n !== "?" && t.n !== "var") add(part, { in: inside, k: "mention", t, s: [] }); };

  /** Reads code from one place to another, for one definition. `back` is what the function gives back. */
  const scan = (from: number, to: number, part: Part<CsChain>, inside: string, given: Iterable<[string, Local]>, generic: Generic, back?: CsType): void => {
    const scopes: Scope[] = [{ until: Infinity, names: new Map(given) }], opened: number[] = [], arms = new Set<number>(), inits = new Map<number, CsChain>(), expected = new Map<number, CsType>(), handedTo = new Map<number, { of: CsChain; index: number }>(); let query = 0;
    const local = (name: string): Local | undefined => { for (let at = scopes.length - 1; at >= 0; at -= 1) { const found = scopes[at].names.get(name); if (found !== undefined) return found; } return undefined; };
    const mention = (type: CsType) => mentionIn(part, inside, type, generic), put = (name: string, value: Local) => { if (name !== "_") scopes[scopes.length - 1].names.set(name, value); };
    const typed = (type: CsType): CsChain => ({ in: inside, k: "typed", t: plainIn(type, generic), s: [] });
    const grown = (chain: Local, step: CsStep): Local => { if (!chain) return null; const next = { ...chain, s: [...chain.s, step] }; return weight(next) > MAX_STEPS ? null : next; };
    const plainArgs = (list: CsType[] | undefined) => list?.length ? { a: list.map(item => plainIn(item, generic)) } : {};
    const waited = (type: CsType) => /^(?:System\.Threading\.Tasks\.)?(?:Value)?Task`1$/.test(type.n) && type.a ? type.a[0] : type;
    const expect = (at: number, type: CsType | undefined) => { if (type && is(at, "new") && (is(at + 1, "(") || is(at + 1, "{"))) expected.set(at, type); };
    /** Remembers for every argument which call it belongs to. */
    const hand = (open: number, of: Local, depth: number): CsStep["to"] => {
      if (!of || weight(of) > MAX_STEPS / 2) return undefined;
      const starts = argumentsAt(open); starts.forEach((start, index) => { let at = start; if (word(at) && is(at + 1, ":")) at += 2; handedTo.set(at, { of, index }); });
      if (!starts.length || depth >= MAX_DEPTH) return undefined;
      let first = starts[0]; while (is(first, "async") || is(first, "static")) first += 1;
      const arrow = is(first, "(") ? jump[first] + 1 : first + 1, name = is(first, "(") ? first + 1 : first, end = (starts[1] ?? jump[open] + 1) - 1;
      if (!is(arrow, "=>") || !word(name)) return undefined;
      scopes.push({ until: end, names: new Map([[text[name], { in: inside, k: "param", of, p: [0, 0] as [number, number], s: [] }]]) });
      const found = whole(arrow + 1, depth + 1); scopes.pop();
      return found ?? undefined;
    };
    const stepsAt = (from: number, base: Local, depth: number): { chain: Local; end: number } => {
      let at = from, chain = base;
      for (;;) {
        if (is(at, "[")) { chain = grown(chain, { n: "[]", c: argumentsAt(at).length }); at = jump[at] + 1; continue; }
        if (is(at, "(") && at > from) { chain = grown(chain, { n: "Invoke", c: argumentsAt(at).length }); at = jump[at] + 1; continue; }
        if (is(at, "++") || is(at, "--")) { return { chain: null, end: at + 1 }; }
        if (!is(at, ".") || kind[at + 1] !== 0) return { chain, end: at };
        const n = text[at + 1], types = typeArguments(at + 2); at = types?.end ?? at + 2;
        if (is(at, "(")) { const step: CsStep = { n, c: argumentsAt(at).length, ...plainArgs(types?.list) }, to = hand(at, grown(chain, step), depth); chain = grown(chain, to ? { ...step, to } : step); at = jump[at] + 1; }
        else chain = grown(chain, { n: types ? `${n}\`${types.list.length}` : n, c: -1, ...plainArgs(types?.list) });
      }
    };
    const isCast = (at: number): { t: CsType; end: number } | undefined => {
      const type = typeAt(at + 1), next = jump[at] + 1;
      if (!type || type.end !== jump[at]) return undefined;
      return kind[next] === 1 || is(next, "(") || is(next, "!") || is(next, "~") || BUILTIN.has(type.t.n) || kind[next] === 0 && next < size && !["is", "as", "in", "switch", "when", "with", "and", "or"].includes(text[next]) && !(query && QUERY.has(text[next])) ? type : undefined;
    };
    const initAfter = (at: number, chain: Local): number => { if (!is(at, "{")) return at; if (chain) inits.set(at, chain); return jump[at] + 1; };
    const valueAt = (from: number, depth = 0): { chain: Local; end: number } | undefined => {
      if (depth > MAX_DEPTH || from >= size) return undefined;
      if (is(from, "await")) { const value = valueAt(from + 1, depth + 1); return value && { chain: grown(value.chain, { n: "await", c: -1 }), end: value.end }; }
      if (is(from, "ref") || is(from, "out") || is(from, "in")) return valueAt(from + 1, depth + 1);
      if (is(from, "(")) {
        const cast = isCast(from), close = jump[from];
        if (is(close + 1, "=>")) return undefined;
        if (cast) return { chain: typed(cast.t), end: valueAt(close + 1, depth + 1)?.end ?? close + 2 };
        return stepsAt(close + 1, argumentsAt(from).length === 1 ? whole(from + 1, depth + 1) : null, depth);
      }
      if (is(from, "new")) {
        if (is(from + 1, "[")) { const end = jump[from + 1] + 1; return { chain: null, end: is(end, "{") ? jump[end] + 1 : end }; }
        const wanted = expected.get(from), type = any(from + 1, ["(", "{"]) ? wanted && { t: wanted, end: from + 1 } : typeAt(from + 1);
        if (!type) { let end = from + 1; if (is(end, "(")) end = jump[end] + 1; if (is(end, "{")) end = jump[end] + 1; return stepsAt(end, null, depth); }
        let at = type.end;
        if (is(at, "[")) { const t = { ...type.t, d: (type.t.d ?? 0) + 1 }; at = jump[at] + 1; while (is(at, "[")) at = jump[at] + 1; if (is(at, "{")) at = jump[at] + 1; return stepsAt(at, typed(t), depth); }
        if (type.t.d) return { chain: typed(type.t), end: is(at, "{") ? jump[at] + 1 : at };
        const base: CsChain = { in: inside, k: "new", t: plainIn(type.t, generic), c: is(at, "(") ? argumentsAt(at).length : 0, s: [] };
        if (is(at, "(")) { hand(at, base, depth); at = jump[at] + 1; }
        return stepsAt(initAfter(at, typed(type.t)), base, depth);
      }
      if (is(from, "this") || is(from, "base")) return stepsAt(from + 1, { in: inside, k: text[from] as "this" | "base", s: [] }, depth);
      if (is(from, "default") && is(from + 1, "(")) { const type = typeAt(from + 2); return stepsAt(jump[from + 1] + 1, type ? typed(type.t) : null, depth); }
      if ((is(from, "typeof") || is(from, "nameof") || is(from, "sizeof") || is(from, "checked") || is(from, "unchecked")) && is(from + 1, "(")) return stepsAt(jump[from + 1] + 1, null, depth);
      if (kind[from] === 1) { const end = is(from + 1, "(") ? jump[from + 1] + 1 : from + 1; return stepsAt(end, text[from][0] === '"' ? typed({ n: "string" }) : null, depth); }
      if (BUILTIN.has(text[from]) && is(from + 1, ".")) return stepsAt(from + 1, null, depth);
      if (!word(from) || is(from + 1, "=>")) return undefined;
      const name = text[from], known = local(name), types = typeArguments(from + 1), at = types?.end ?? from + 1;
      if (is(at, "(")) {
        const end = jump[at] + 1, c = argumentsAt(at).length;
        if (known !== undefined) return stepsAt(end, grown(known, { n: "Invoke", c }), depth);
        const base: CsChain = { in: inside, k: "call", n: name, c, ...plainArgs(types?.list), s: [] }; hand(at, base, depth);
        return stepsAt(end, base, depth);
      }
      if (known === undefined && generic.has(name)) return stepsAt(at, null, depth);
      return stepsAt(at, known !== undefined ? known : { in: inside, k: "name", n: types ? `${name}\`${types.list.length}` : name, ...plainArgs(types?.list), s: [] }, depth);
    };
    /** A value up to where it ends, also `a ?? b`, `a as Item` and `x ? a : b`. Nothing for sums and comparisons. */
    const whole = (from: number, depth = 0): Local => {
      if (is(from, "throw")) return null;
      const value = valueAt(from, depth); if (!value) return null;
      const at = value.end;
      if (any(at, [";", ")", ",", "]", "}", ":"]) || at >= size || query && QUERY.has(text[at]) || is(at, "with")) return value.chain;
      if (is(at, "??") || is(at, "??=")) return value.chain ?? whole(at + 1, depth + 1);
      if (is(at, "as")) { const type = typeAt(at + 1); return type ? typed(type.t) : null; }
      if (is(at, "?") ) return whole(at + 1, depth + 1);
      if (is(at, "switch") && is(at + 1, "{")) { let spot = at + 2; while (spot < jump[at + 1] && !is(spot, "=>")) spot = jump[spot] > spot ? jump[spot] + 1 : spot + 1; return whole(spot + 1, depth + 1); }
      if (is(at, "=")) return value.chain;
      return null;
    };
    const statementEnd = (from: number): number => { for (let at = from; at < to; at += 1) { if (is(at, "{")) return jump[at]; if (jump[at] > at) at = jump[at]; else if (is(at, ";")) return at; } return to; };
    const lambdaEnd = (from: number): number => { if (is(from, "{")) return jump[from]; for (let at = from; at < to; at += 1) { if (jump[at] > at) at = jump[at]; else if (jump[at] < at || is(at, ",") || is(at, ";")) return at; } return to; };
    const lambda = (names: Array<{ n: string; t?: CsType }>, first: number, arrow: number) => {
      while (is(first - 1, "async") || is(first - 1, "static")) first -= 1;
      const call = handedTo.get(first);
      scopes.push({ until: lambdaEnd(arrow + 1), lambda: true, names: new Map(names.map(({ n, t }, index) => [n, t && t.n !== "var" ? typed(t) : call ? { in: inside, k: "param", of: call.of, p: [call.index, index], s: [] } satisfies CsChain : null])) });
    };
    /** Names of a tuple that is taken apart: `var (a, b) = …`. */
    const apart = (open: number, value: Local) => argumentsAt(open).forEach((start, index) => { if (word(start) && (is(start + 1, ",") || is(start + 1, ")"))) put(text[start], grown(value, { n: `#${index}`, c: -1 })); });
    const add_ = (value: { chain: Local; end: number } | undefined) => {
      if (!value) return;
      if (value.chain) add(part, value.chain);
      if ((is(value.end, "with") || is(value.end, "is")) && is(value.end + 1, "{") && value.chain) inits.set(value.end + 1, value.chain);
    };
    // Functions inside a function can be called before the line that declares them.
    for (let at = from; at < to; at += 1) if (word(at) && (word(at - 1) || BUILTIN.has(text[at - 1]) || any(at - 1, [">", "]", "?", ")"])) && !CONTEXT.has(text[at - 1])) { const open = is(at + 1, "<") ? generics(at + 1).end : at + 1; if (is(open, "(") && any(jump[open] + 1, ["{", "=>", "where"]) && !is(at - 1, ".")) put(text[at], null); }

    for (let at = from; at < to; at += 1) {
      while (scopes.length > 1 && scopes[scopes.length - 1].until < at) scopes.pop();
      while (opened.length && jump[opened[opened.length - 1]] < at) opened.pop();
      if (kind[at] === 1) { const end = is(at + 1, "(") ? jump[at + 1] + 1 : at + 1; if (is(end, ".")) add_(valueAt(at)); if (end > at + 1) opened.push(at + 1), at += 1; continue; }
      const token = text[at], top = opened.length ? opened[opened.length - 1] : -1;
      if (kind[at] === 2) {
        if (token === "{") { opened.push(at); scopes.push({ until: jump[at], names: new Map() }); }
        else if (token === "[") opened.push(at);
        else if (token === "(") {
          opened.push(at); const close = jump[at], called = kind[at - 1] === 0 && word(at - 1) && !CONTEXT.has(text[at - 1]) && !(query && QUERY.has(text[at - 1])) || any(at - 1, [">", "]", ")"]) && at - 1 >= from;
          if (is(close + 1, "=>") && !called) {
            const names: Array<{ n: string; t?: CsType }> = [];
            for (const start of argumentsAt(at)) { let spot = start; while (any(spot, ["ref", "out", "in", "params"]) || is(spot, "[")) spot = is(spot, "[") ? jump[spot] + 1 : spot + 1; if (word(spot) && any(spot + 1, [",", ")"])) names.push({ n: text[spot] }); else { const type = typeAt(spot); if (type && word(type.end)) { mention(type.t); names.push({ n: text[type.end], t: type.t }); } } }
            if (!(top >= 0 && arms.has(top))) { lambda(names, at, close + 1); at = close; }
            continue;
          }
          const cast = called ? undefined : isCast(at);
          if (cast) { mention(cast.t); at = close; continue; }
          if (!called && any(close + 1, [".", "["])) add_(valueAt(at));
          // `(var a, Item b) = f();`
          if (!called && is(close + 1, "=") && argumentsAt(at).length > 1) { const value = whole(close + 2); argumentsAt(at).forEach((start, index) => { if (is(start, "var") && word(start + 1)) put(text[start + 1], grown(value, { n: `#${index}`, c: -1 })); }); }
        }
        continue;
      }
      if (is(at - 1, ".") && at > from) { const types = typeArguments(at + 1); if (types) at = types.end - 1; continue; }
      if (token === "foreach" || token === "for" || token === "using" || token === "catch" || token === "fixed") {
        if (!is(at + 1, "(")) continue;
        const open = at + 1; scopes.push({ until: statementEnd(jump[open] + 1), names: new Map() });
        if (token === "catch") { const type = typeAt(open + 1); if (type) { mention(type.t); if (word(type.end)) put(text[type.end], typed(type.t)); at = type.end - 1; } }
        if (token !== "foreach") continue;
        let spot = open + 1, inAt = open + 1; while (inAt < jump[open] && !is(inAt, "in")) inAt = jump[inAt] > inAt ? jump[inAt] + 1 : inAt + 1;
        const items = grown(whole(inAt + 1), { n: "item", c: -1 });
        if (is(spot, "var") && is(spot + 1, "(")) apart(spot + 1, items); else if (is(spot, "(")) argumentsAt(spot).forEach((start, index) => { const type = typeAt(start); if (type && word(type.end)) { if (type.t.n !== "var") mention(type.t); put(text[type.end], type.t.n === "var" ? grown(items, { n: `#${index}`, c: -1 }) : typed(type.t)); } });
        else { const type = typeAt(spot); if (type && word(type.end)) { if (type.t.n !== "var") mention(type.t); put(text[type.end], type.t.n === "var" ? items : typed(type.t)); } }
        opened.push(open); at = inAt; continue;
      }
      if (token === "return" || token === "=>") { if (!scopes.some(scope => scope.lambda)) expect(at + 1, back && waited(back)); continue; }
      if (token === "typeof" || token === "default" || token === "sizeof") { if (is(at + 1, "(")) { const type = typeAt(at + 2); if (type) mention(type.t); at = jump[at + 1]; } continue; }
      if (token === "as" || token === "stackalloc") { const type = typeAt(at + 1); if (type) { mention(type.t); at = type.end - 1; } continue; }
      if (token === "switch" && is(at + 1, "{")) { arms.add(at + 1); continue; }
      if (token === "new") {
        const wanted = expected.get(at), type = any(at + 1, ["(", "{"]) ? wanted && { t: wanted, end: at + 1 } : is(at + 1, "[") ? undefined : typeAt(at + 1);
        const value = valueAt(at); if (type) mention(type.t); if (value?.chain) add(part, value.chain); else if (type && !type.t.d && !is(type.end, "[")) add(part, { in: inside, k: "new", t: plainIn(type.t, generic), c: is(type.end, "(") ? argumentsAt(type.end).length : 0, s: [] });
        if (type) at = type.end - 1; continue;
      }
      if (token === "this" || token === "base") { const value = valueAt(at); if (value?.chain?.s.length) add_(value); continue; }
      if (token === "await") { continue; }
      if (token === "where" && word(at + 1) && is(at + 2, ":")) { at = constraints(at, [], mention) - 1; continue; }
      if (KEYWORDS.has(token) && !BUILTIN.has(token)) continue;
      // `from item in items`, `join other in others on …` and `let name = …`
      if ((token === "from" || token === "join" && query) && kind[at + 1] === 0) { const type = is(at + 2, "in") ? undefined : typeAt(at + 1), name = type ? type.end : at + 1; if (word(name) && is(name + 1, "in")) { query += 1; if (type) mention(type.t); put(text[name], type ? typed(type.t) : grown(whole(name + 2), { n: "item", c: -1 })); at = name + 1; continue; } }
      if (query && QUERY.has(token) && !is(at + 1, ".")) { if (token === "let" && word(at + 1) && is(at + 2, "=")) { put(text[at + 1], whole(at + 3)); at += 2; } else if (token === "into" && word(at + 1)) { put(text[at + 1], null); at += 1; } continue; }
      if (CONTEXT.has(token) && !any(at + 1, [".", "=", ";", ",", ")"])) continue;
      const init = top >= 0 ? inits.get(top) : undefined, starts = at - 1 === top || is(at - 1, ",");
      if (word(at) && starts && (is(at + 1, "=") || is(at + 1, ":"))) {
        if (init) { const chain = grown(init, { n: token, c: -1 }); if (chain) { add(part, chain); if (is(at + 2, "{")) inits.set(at + 2, chain); } at += 1; continue; }
        if (is(at + 1, ":")) { at += 1; continue; }
      }
      if (word(at) && is(at + 1, ":") && any(at - 1, [";", "{", "}"])) { at += 1; continue; }
      if (word(at) && is(at + 1, "=>") && !(top >= 0 && arms.has(top) && starts)) { lambda([{ n: token }], at, at + 1); at += 1; continue; }
      const type = typeAt(at);
      if (type && !CONTEXT.has(token)) {
        const name = type.end, next = name + 1;
        // `Item Make(int x) { … }` inside a function.
        const open = word(name) && is(next, "<") ? generics(next).end : next;
        if (word(name) && !CONTEXT.has(text[name]) && is(open, "(") && any(jump[open] + 1, ["{", "=>", "where"]) && token !== "var") {
          mention(type.t); let body = jump[open] + 1; const own = generics(next), inner: Generic = new Map([...generic, ...own.list.map(({ n, t }) => [n, t] as const)]); body = constraints(body, own.list, mention);
          const taken = parameters(open, part, inside, inner); scopes.push({ until: lambdaEnd(is(body, "=>") ? body + 1 : body), lambda: true, names: new Map([...own.list.map(({ n }) => [n, null] as [string, Local]), ...taken.names]) }); at = body - 1; continue;
        }
        if (token === "var" && is(at + 1, "(") && any(jump[at + 1] + 1, ["=", "in"])) { apart(at + 1, whole(jump[at + 1] + 2)); at = jump[at + 1]; continue; }
        if (word(name) && !(CONTEXT.has(text[name]) || query && QUERY.has(text[name])) && (any(next, [";", "=", ",", ")", ":", "=>", "&&", "||", "?", "}", "]", "in", "when", "and", "or", "[", "|", "&"]))) {
          const call = is(at - 1, "out") ? handedTo.get(at - 1) : undefined;
          if (type.t.n === "var") put(text[name], is(next, "=") ? whole(next + 1) : call ? { in: inside, k: "param", of: call.of, p: [call.index, -1], s: [] } : null);
          else {
            mention(type.t); put(text[name], typed(type.t)); expect(next + 1, type.t);
            if (is(next, "=") || is(next, ",")) if (top < 0 || is(top, "{")) for (let spot = next; spot < to && !is(spot, ";"); spot += 1) { if (jump[spot] > spot) spot = jump[spot]; else if (jump[spot] < spot) break; else if (is(spot, ",") && word(spot + 1) && any(spot + 2, [",", ";", "="])) { put(text[spot + 1], typed(type.t)); expect(spot + 3, type.t); } }
          }
          at = name; continue;
        }
        // `is Item { Count: 2 } x`, `case Item { … }` and the same in the arms of a `switch`.
        const asks = any(at - 1, ["is", "case", "not", "or", "and"]) || top >= 0 && arms.has(top) && starts;
        if (asks && is(type.end, "{")) { mention(type.t); inits.set(type.end, typed(type.t)); if (word(jump[type.end] + 1) && !CONTEXT.has(text[jump[type.end] + 1])) put(text[jump[type.end] + 1], typed(type.t)); at = type.end - 1; continue; }
        if (asks && (type.t.a || type.t.d)) { mention(type.t); at = type.end - 1; continue; }
      }
      if (BUILTIN.has(token) || token === "_" || token === "var") { if (type && type.end > at + 1) at = type.end - 1; continue; }
      const value = valueAt(at); add_(value);
      const types = typeArguments(at + 1); if (types) at = types.end - 1;
    }
  };

  const NONE: Generic = new Map();
  /** `[Mark(Level = 2)]` in front of a declaration. */
  const attributes = (from: number, part: () => Part<CsChain>, inside: string): number => {
    let at = from;
    while (is(at, "[")) {
      const end = jump[at]; let spot = at + 1; if (kind[spot] === 0 && is(spot + 1, ":")) spot += 2;
      while (spot < end) {
        const type = typeAt(spot); if (!type) break;
        const t: CsType = { ...type.t, x: true }; add(part(), { in: inside, k: "mention", t, s: [] }); spot = type.end;
        if (is(spot, "(")) {
          add(part(), { in: inside, k: "new", t, c: argumentsAt(spot).filter(start => !is(start + 1, "=")).length, s: [] });
          for (const start of argumentsAt(spot)) { const stop = Math.min(...argumentsAt(spot).filter(next => next > start).map(next => next - 1), jump[spot]); const named = word(start) && is(start + 1, "="); if (named) add(part(), { in: inside, k: "typed", t, s: [{ n: text[start], c: -1 }] }); scan(named || word(start) && is(start + 1, ":") ? start + 2 : start, stop, part(), inside, [], NONE); }
          spot = jump[spot] + 1;
        }
        if (is(spot, ",")) spot += 1; else break;
      }
      at = end + 1;
    }
    return at;
  };
  const modifiers = (from: number): { end: number; list: Set<string> } => { let at = from; const list = new Set<string>(); while (kind[at] === 0 && MODIFIERS.has(text[at]) && !(["file", "required", "partial", "async"].includes(text[at]) && kind[at + 1] !== 0 && !is(at + 1, "("))) { list.add(text[at]); at += 1; } return { end: at, list }; };
  const opensType = (at: number) => FORMS.has(text[at]) && kind[at] === 0 && (text[at] !== "record" || word(at + 1) && any(at + 2, ["(", "<", "{", ":", ";"]) || is(at + 1, "class") || is(at + 1, "struct"));
  const parameters = (open: number, part: Part<CsChain>, inside: string, generic: Generic) => {
    const names: Array<[string, Local]> = [], p: CsType[] = []; let many = false, extension = false, min = 0; const starts = argumentsAt(open);
    starts.forEach((start, index) => {
      let at = attributes(start, () => part, inside);
      while (any(at, ["this", "ref", "out", "in", "params", "readonly"]) || is(at, "scoped") && word(at + 1) && word(at + 2)) { if (is(at, "this")) extension = true; if (is(at, "params")) many = true; at += 1; }
      const type = typeAt(at); if (!type) return;
      mentionIn(part, inside, type.t, generic); p.push(type.t);
      if (word(type.end)) names.push([text[type.end], { in: inside, k: "typed", t: plainIn(type.t, generic), s: [] }]);
      if (is(type.end + 1, "=")) scan(type.end + 2, (starts[index + 1] ?? jump[open] + 1) - 1, part, inside, [], generic); else if (!many) min += 1;
    });
    return { names, p, many, extension, min };
  };
  const statementStop = (from: number, end: number): number => { let at = from; while (at < end && !is(at, ";")) at = jump[at] > at ? jump[at] + 1 : at + 1; return at; };

  const typeDeclaration = (from: number, start: number, outer: string, space: string, depth: number): number => {
    const form = text[start]; let at = start + 1;
    if (form === "record" && any(at, ["class", "struct"])) at += 1;
    const made = form === "delegate" ? typeAt(at) : undefined; if (form === "delegate") { if (!made) return size; at = made.end; }
    const name = text[at], named = at;
    if (!word(at) || depth > MAX_DEPTH) return size;
    const own_ = generics(at + 1), own = own_.list; at = own_.end;
    const key = own.length ? `${name}\`${own.length}` : name, path = outer ? `${outer}.${key}` : key, [top, second] = bare(path).split(".");
    const info: CsClass = facts.types.get(path) ?? { path, space, form, params: own, supers: [], members: new Map(), nested: new Set() }; facts.types.set(path, info); if (from < start && text.slice(Math.max(from, start - 8), start).includes("partial")) info.partial = true;
    if (outer) facts.types.get(outer)?.nested.add(key);
    const self = define(second ? `${top}.${second}` : top, from, named), span = self.spans[self.spans.length - 1];
    const partOf = (member: string, first: number, spot: number) => second ? self : define(`${top}.${member}`, first, spot), close = (one: Part<CsChain>, end: number) => { if (one !== self) one.spans[one.spans.length - 1][1] = end; };
    const member = (key_: string, value: CsMember) => { const list = info.members.get(key_); if (list) list.push(value); else info.members.set(key_, [value]); };
    attributes(from, () => self, path);
    let fields: Array<[string, Local]> = [];
    if (is(at, "(")) {
      const open = at, taken = parameters(open, self, path, NONE); at = jump[open] + 1;
      if (form === "delegate") { mentionIn(self, path, made!.t, NONE); constraints(at, own, type => mentionIn(self, path, type, NONE)); member("Invoke", { c: taken.p.length, t: made!.t, p: taken.p }); const stop = statementStop(at, size); span[1] = stop + 1; return stop + 1; }
      if (form === "record") argumentsAt(open).forEach((first, index) => { const spot = attributes(first, () => self, path), type = typeAt(spot); if (type && word(type.end)) { const one = partOf(text[type.end], first, type.end); mentionIn(one, path, type.t, NONE); close(one, type.end + 1); member(text[type.end], { c: -1, t: taken.p[index] }); } });
      else fields = taken.names;
      if (is(at, ":")) { const type = typeAt(at + 1); if (type && is(type.end, "(")) scan(type.end + 1, jump[type.end], self, path, taken.names, NONE); }
    }
    if (is(at, ":")) { at += 1; for (;;) { const type = typeAt(at); if (!type) break; mentionIn(self, path, type.t, NONE); if (form !== "enum") info.supers.push(type.t); at = type.end; if (is(at, "(")) { add(self, { in: path, k: "new", t: type.t, c: argumentsAt(at).length, s: [] }); at = jump[at] + 1; } if (is(at, ",")) at += 1; else break; } }
    at = constraints(at, own, type => mentionIn(self, path, type, NONE));
    while (at < size && !is(at, "{") && !is(at, ";")) at += 1;
    if (!is(at, "{")) { span[1] = at + 1; return at + 1; }
    const end = jump[at]; at += 1;
    if (form === "enum") while (at < end) {
      const first = at; let one: Part<CsChain> | undefined; let spot = at; while (is(spot, "[")) spot = jump[spot] + 1;
      if (!word(spot)) { at = spot + 1; continue; }
      const made_ = () => one ??= partOf(text[spot], first, spot); attributes(at, made_, path); made_(); member(text[spot], { c: -1, t: { n: key }, fixed: true });
      let stop = spot + 1; while (stop < end && !is(stop, ",")) stop = jump[stop] > stop ? jump[stop] + 1 : stop + 1;
      scan(spot + 1, stop, one!, path, [], NONE); close(one!, stop); at = stop + 1;
    }
    while (at < end) {
      if (is(at, ";")) { at += 1; continue; }
      const first = at; let start_ = at; while (is(start_, "[")) start_ = jump[start_] + 1;
      const { end: after, list } = modifiers(start_); at = after;
      if (opensType(at)) { const next = typeDeclaration(first, at, path, space, depth + 1); if (next >= size) return size; at = next; if (is(at, ";")) at += 1; continue; }
      const lost = () => { at = Math.max(after, first); while (at < end && !is(at, ";") && !is(at, "{")) at = jump[at] > at ? jump[at] + 1 : at + 1; at = is(at, "{") ? jump[at] + 1 : at + 1; };
      const event = is(at, "event"); if (event) at += 1;
      const ending = is(at, "~"); if (ending) at += 1;
      const converting = is(at, "implicit") || is(at, "explicit"); if (converting) at += 1;
      const making = !ending && is(at, name) && is(at + 1, "(");
      let type = making || ending || converting ? undefined : typeAt(at), spot = type ? type.end : at, n = "", explicit: CsType | undefined;
      if (is(spot, "operator") || type && !converting && any(spot, ["operator"])) { spot += 1; while (is(spot, "checked")) spot += 1; if (converting) { type = typeAt(spot); spot = (type?.end ?? spot) - 1; } else while (spot < end && !is(spot + 1, "(")) spot += 1; n = "operator"; }
      else if (making) n = "constructor"; else if (ending) n = "~"; else {
        // `IShop.Open` says which interface asks for it.
        let dots = spot; for (let next = spot; word(next) || is(next, "this");) { const types = is(next + 1, "<") ? generics(next + 1).end : next + 1; if (is(types, ".")) { dots = types + 1; next = dots; } else break; }
        if (dots > spot) { const whole = typeAt(spot); if (whole) explicit = { n: whole.t.n.slice(0, whole.t.n.lastIndexOf(".")) }; const inner = typeAt(spot); if (is(dots, "this")) explicit = inner?.t; if (is(dots - 2, ">")) { let level = 0, back_ = dots - 2; for (; back_ > spot; back_ -= 1) { if (is(back_, ">")) level += 1; else if (is(back_, "<") && --level === 0) break; } const args = typeArguments(back_)?.list ?? []; if (explicit && args.length) explicit.a = args; } spot = dots; }
        n = is(spot, "this") ? "this[]" : word(spot) ? text[spot] : "";
      }
      if (!n || !type && !making && !ending && !converting) { lost(); continue; }
      const one = partOf(n, first, spot), fixed = list.has("static") || list.has("const") ? { fixed: true as const } : {};
      attributes(first, () => one, path); if (type) { /* written after the generics are known */ } if (explicit) mentionIn(one, path, explicit, NONE);
      const own2 = is(spot + 1, "<") && n !== "operator" ? generics(spot + 1) : { list: [], end: spot + 1 }, open = own2.end;
      if (is(open, "(") || n === "this[]" && is(open, "[")) {
        const close_ = jump[open]; let body = constraints(close_ + 1, own2.list, item => mentionIn(one, path, item, NONE)); const generic: Generic = new Map(own2.list.map(({ n: name_, t }) => [name_, t] as const));
        const taken = parameters(open, one, path, generic); if (type) mentionIn(one, path, type.t, generic);
        const value: CsMember = { c: taken.p.length, ...(taken.min < taken.p.length ? { min: taken.min } : {}), ...(taken.many ? { many: true } : {}), ...(type ? { t: type.t } : {}), p: taken.p, ...(own2.list.length ? { g: own2.list } : {}), ...fixed, ...(taken.extension ? { extends: true } : {}) };
        if (!explicit && n !== "operator" && n !== "~") member(making ? "new" : n, value);
        const names: Array<[string, Local]> = [...fields, ...taken.names, ...(n === "this[]" && type ? [["value", { in: path, k: "typed", t: type.t, s: [] }] as [string, Local]] : [])];
        if (making && is(body, ":")) { const k = is(body + 1, "this") ? "this" : "base", args = body + 2; add(one, { in: path, k, s: [{ n: "new", c: argumentsAt(args).length }] }); scan(args + 1, jump[args], one, path, names, generic); body = jump[args] + 1; }
        if (is(body, "{")) { scan(body, jump[body] + 1, one, path, names, generic, type?.t); at = jump[body] + 1; }
        else if (is(body, "=>")) { const stop = statementStop(body, end); scan(body, stop, one, path, names, generic, type?.t); at = stop + 1; }
        else at = statementStop(body, end) + 1;
        close(one, at); continue;
      }
      mentionIn(one, path, type!.t, NONE); const given: Array<[string, Local]> = [...fields, ["value", { in: path, k: "typed", t: type!.t, s: [] }]];
      if (is(open, "{") || is(open, "=>")) {
        if (!explicit) member(n, { c: -1, t: type!.t, ...fixed });
        if (is(open, "{")) { scan(open, jump[open] + 1, one, path, given, NONE, type!.t); at = jump[open] + 1; if (is(at, "=")) { const stop = statementStop(at, end); initial(at + 1, stop, one, path, fields, type!.t); at = stop + 1; } }
        else { const stop = statementStop(open, end); scan(open, stop, one, path, fields, NONE, type!.t); at = stop + 1; }
        close(one, at); continue;
      }
      const stop = statementStop(spot, end), starts = [spot];
      for (let next = spot; next < stop; next += 1) { if (jump[next] > next) next = jump[next]; else if (is(next, "<") && kind[next - 1] === 0) { const inner = typeAt(next - 1); if (inner && inner.end > next) next = inner.end - 1; } else if (is(next, ",") && word(next + 1) && any(next + 2, [",", ";", "="])) starts.push(next + 1); }
      starts.forEach((begin, index) => {
        const field = index ? partOf(text[begin], first, begin) : one, until = index + 1 < starts.length ? starts[index + 1] - 1 : stop; if (index) { mentionIn(field, path, type!.t, NONE); attributes(first, () => field, path); }
        member(text[begin], { c: -1, t: type!.t, ...fixed }); if (is(begin + 1, "=")) initial(begin + 2, until, field, path, fields, type!.t); close(field, until);
      });
      at = stop + 1;
    }
    span[1] = end + 1; return end + 1;
  };
  /** The value a field starts with. Reading starts one step earlier, so that `= new()` knows its type. */
  const initial = (from: number, to: number, part: Part<CsChain>, inside: string, given: Array<[string, Local]>, type: CsType) => { text[from - 1] = "=>"; scan(from - 1, to, part, inside, given, NONE, type); text[from - 1] = "="; };

  const using = (from: number, everywhere: boolean): number => {
    let at = from + 1; const fixed = is(at, "static"); if (fixed) at += 1; if (is(at, "unsafe")) at += 1;
    const alias = word(at) && is(at + 1, "=") ? text[at] : undefined; if (alias) at += 2;
    const type = typeAt(at), stop = statementStop(at, size);
    if (type) facts.usings.push({ path: type.t.n, ...(fixed ? { fixed: true } : {}), ...(everywhere ? { everywhere: true } : {}), ...(alias ? { alias, t: type.t } : {}) });
    return stop + 1;
  };
  const loose: Array<[number, number]> = [];
  const members = (from: number, to: number, space: string, depth: number): void => {
    for (let at = from; at < to;) {
      const first = at; let start = at; while (is(start, "[")) start = jump[start] + 1;
      const { end } = modifiers(start); at = end;
      if (is(at, "using") && !is(at + 1, "(") && !(word(at + 1) && word(at + 2))) { at = using(at, false); continue; }
      if (is(at, "global") && is(at + 1, "using")) { at = using(at + 1, true); continue; }
      if (is(at, "extern")) { at = statementStop(at, to) + 1; continue; }
      if (is(at, "namespace")) { let path = ""; at += 1; while (at < to && !is(at, "{") && !is(at, ";")) { path += text[at]; at += 1; } const inner = space ? `${space}.${path}` : path; if (depth > MAX_DEPTH) return; if (is(at, "{")) { members(at + 1, jump[at], inner, depth + 1); at = jump[at] + 1; } else { members(at + 1, to, inner, depth + 1); return; } continue; }
      if (opensType(at)) { at = Math.max(at + 1, typeDeclaration(first, at, "", space, 0)); continue; }
      if (is(at, ";")) { at += 1; continue; }
      // Statements outside every type: the start of the program.
      let stop = at; while (stop < to && !is(stop, ";")) { if (is(stop, "{") && !any(jump[stop] + 1, [";", ")", ".", ","])) { stop = jump[stop]; break; } stop = jump[stop] > stop ? jump[stop] + 1 : stop + 1; }
      loose.push([Math.min(first, at), Math.min(stop + 1, to)]); at = stop + 1;
    }
  };
  members(0, size, "", 0);
  if (loose.length) { const part = define("", loose[0][0], loose[0][0]), until = loose[loose.length - 1][1]; part.spans = loose; scan(loose[0][0], until, part, "", [], NONE); }
  facts.shape = digest(JSON.stringify([facts.usings, [...facts.types.values()].map(type => [type.path, type.space, type.form, type.partial, type.params, type.supers, [...type.members], [...type.nested]])]));
  return flowFrom(parts, text, facts);
}
